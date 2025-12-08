import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { logger } from '../utils/logger.js';

/**
 * Furniture Loader Service - Loads local furniture GLB files
 */
class FurnitureLoaderService {
    constructor() {
        this.furnitureDir = path.join(process.cwd(), 'furniture');
        this.furnitureCache = new Map();
        this.io = new NodeIO();

        // Furniture mapping
        this.furnitureMap = {
            chair: 'Chair GLB 3D Model/source/chair GLB.glb',
            sofa: 'Corner Sofa 3D Model.glb',
            cupboard: 'Wooden Cupboard 3D Model.glb',
            desk: 'Wooden Office Desks 3D Model.glb'
        };
    }

    /**
     * Initialize and load all furniture models
     */
    async initialize() {
        try {
            logger.info('Loading furniture models...');

            for (const [type, filename] of Object.entries(this.furnitureMap)) {
                const filePath = path.join(this.furnitureDir, filename);

                if (fs.existsSync(filePath)) {
                    const document = await this.io.read(filePath);
                    this.furnitureCache.set(type, document);
                    logger.info(`Loaded furniture: ${type}`);
                } else {
                    logger.warn(`Furniture file not found: ${filePath}`);
                }
            }

            logger.info(`Loaded ${this.furnitureCache.size} furniture models`);
            return true;

        } catch (error) {
            logger.error('Failed to load furniture:', error);
            throw error;
        }
    }

    /**
     * Get furniture model by type
     */
    getFurniture(type) {
        if (!this.furnitureCache.has(type)) {
            logger.warn(`Furniture type not found: ${type}`);
            return null;
        }

        // Clone the document to avoid modifying the cached version
        const document = this.furnitureCache.get(type);
        return document.clone();
    }

    /**
     * Get all available furniture types
     */
    getAvailableFurniture() {
        return Array.from(this.furnitureCache.keys());
    }

    /**
     * Check if furniture type is available
     */
    hasFurniture(type) {
        return this.furnitureCache.has(type);
    }

    /**
     * Get furniture file path
     */
    getFurniturePath(type) {
        if (!this.furnitureMap[type]) {
            return null;
        }
        return path.join(this.furnitureDir, this.furnitureMap[type]);
    }
}

export const furnitureLoaderService = new FurnitureLoaderService();
export default furnitureLoaderService;
