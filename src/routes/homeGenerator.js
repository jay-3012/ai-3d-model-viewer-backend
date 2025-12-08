import express from 'express';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger.js';
import { huggingFaceService } from '../services/huggingFaceService.js';
import { floorPlan2DService } from '../services/floorPlan2DService.js';
import { planTo3DService } from '../services/planTo3DService.js';
import { furnitureLoaderService } from '../services/furnitureLoaderService.js';
import { furniturePlacementService } from '../services/furniturePlacementService.js';
import { furnishedModelBuilder } from '../services/furnishedModelBuilder.js';

const router = express.Router();

// Initialize furniture loader on startup
let furnitureInitialized = false;

const initializeFurniture = async () => {
    if (!furnitureInitialized) {
        try {
            await furnitureLoaderService.initialize();
            furnitureInitialized = true;
            logger.info('Furniture loader initialized');
        } catch (error) {
            logger.error('Failed to initialize furniture loader:', error);
        }
    }
};

/**
 * POST /api/generate/home
 * Generate complete home design from natural language prompt
 */
router.post('/home', async (req, res) => {
    try {
        const { prompt } = req.body;

        if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Please provide a valid prompt'
            });
        }

        logger.info(`Home generation request: "${prompt}"`);

        // Initialize furniture if not already done
        await initializeFurniture();

        // Generate unique ID for this home design
        const homeId = `home_${Date.now()}`;

        // Define output paths
        const assetsDir = path.join(process.cwd(), 'assets');
        const plansDir = path.join(assetsDir, 'plans');
        const modelsDir = path.join(assetsDir, 'models');

        const svgPath = path.join(plansDir, `${homeId}.svg`);
        const baseModelPath = path.join(modelsDir, `${homeId}.glb`);
        const furnishedModelPath = path.join(modelsDir, `${homeId}_furnished.glb`);

        // Step 1: Generate floor plan JSON from LLM
        logger.info('Step 1: Generating floor plan from prompt');
        const floorPlan = await huggingFaceService.generateFloorPlan(prompt);

        // Step 2: Generate 2D SVG floor plan
        logger.info('Step 2: Generating 2D SVG floor plan');
        await floorPlan2DService.generateSVG(floorPlan, svgPath);

        // Step 3: Generate base 3D model (unfurnished)
        logger.info('Step 3: Generating 3D base model');
        await planTo3DService.generateModel(floorPlan, baseModelPath);

        // Step 4: Determine furniture placements
        logger.info('Step 4: Calculating furniture placements');
        const placements = furniturePlacementService.getFurniturePlacements(floorPlan);

        // Step 5: Build furnished model
        logger.info('Step 5: Building furnished model');
        await furnishedModelBuilder.buildFurnishedModel(
            baseModelPath,
            placements,
            furnishedModelPath
        );

        // Return success response with all asset URLs
        const response = {
            success: true,
            id: homeId,
            plan2D: `/api/assets/plans/${homeId}.svg`,
            model3D: `/api/models/${homeId}.glb`,
            furnished3D: `/api/models/${homeId}_furnished.glb`,
            data: {
                rooms: floorPlan.rooms,
                connections: floorPlan.connections || [],
                furniture: placements,
                totalDimensions: floorPlan.totalDimensions
            }
        };

        logger.info(`Home generation completed: ${homeId}`);
        res.json(response);

    } catch (error) {
        logger.error('Home generation error:', error);

        res.status(500).json({
            success: false,
            error: error.message || 'Failed to generate home design',
            details: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

/**
 * GET /api/generate/home/status
 * Get service status and available furniture
 */
router.get('/home/status', async (req, res) => {
    try {
        await initializeFurniture();

        const availableFurniture = furnitureLoaderService.getAvailableFurniture();

        res.json({
            success: true,
            status: 'ready',
            furnitureLoaded: availableFurniture.length,
            availableFurniture,
            huggingFaceConfigured: !!process.env.HUGGINGFACE_API_KEY
        });
    } catch (error) {
        res.json({
            success: false,
            status: 'error',
            error: error.message
        });
    }
});

export default router;
