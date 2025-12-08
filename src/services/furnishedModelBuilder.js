import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';
import { furnitureLoaderService } from './furnitureLoaderService.js';

/**
 * Furnished Model Builder - Merges base model with furniture
 */
class FurnishedModelBuilder {
    constructor() {
        this.loader = new GLTFLoader();
    }

    /**
     * Create furnished model by merging base model with furniture
     */
    async buildFurnishedModel(baseModelPath, placements, outputPath) {
        try {
            logger.info('Building furnished 3D model');

            // Load base model
            const baseScene = await this.loadGLTF(baseModelPath);

            // Add furniture to scene
            for (const placement of placements) {
                await this.addFurniture(baseScene, placement);
            }

            // Export furnished model
            await this.exportGLB(baseScene, outputPath);

            logger.info(`Furnished model saved to: ${outputPath}`);
            return outputPath;

        } catch (error) {
            logger.error('Furnished model building failed:', error);
            throw error;
        }
    }

    /**
     * Load GLTF/GLB file and return the scene
     */
    async loadGLTF(filePath) {
        return new Promise((resolve, reject) => {
            this.loader.load(
                filePath,
                (gltf) => {
                    resolve(gltf.scene);
                },
                undefined,
                (error) => {
                    reject(error);
                }
            );
        });
    }

    /**
     * Add furniture to scene based on placement data
     */
    async addFurniture(scene, placement) {
        try {
            const { furnitureType, position, rotation, scale } = placement;

            // Get furniture file path
            const furniturePath = furnitureLoaderService.getFurniturePath(furnitureType);

            if (!furniturePath || !fs.existsSync(furniturePath)) {
                logger.warn(`Furniture not found: ${furnitureType}`);
                return;
            }

            // Load furniture model
            const furnitureScene = await this.loadGLTF(furniturePath);

            // Apply transformations
            furnitureScene.position.set(position.x, position.y, position.z);

            if (rotation) {
                furnitureScene.rotation.set(rotation.x, rotation.y, rotation.z);
            }

            if (scale) {
                furnitureScene.scale.set(scale.x, scale.y, scale.z);
            }

            // Add to main scene
            scene.add(furnitureScene);
            logger.info(`Added ${furnitureType} at (${position.x}, ${position.y}, ${position.z})`);

        } catch (error) {
            logger.error(`Failed to add furniture ${placement.furnitureType}:`, error);
            // Continue with other furniture even if one fails
        }
    }

    /**
     * Export scene to GLB file
     */
    async exportGLB(scene, outputPath) {
        return new Promise((resolve, reject) => {
            const exporter = new GLTFExporter();

            exporter.parse(
                scene,
                (gltf) => {
                    // Ensure directory exists
                    const dir = path.dirname(outputPath);
                    if (!fs.existsSync(dir)) {
                        fs.mkdirSync(dir, { recursive: true });
                    }

                    // Write GLB file
                    const buffer = Buffer.from(gltf);
                    fs.writeFileSync(outputPath, buffer);
                    resolve(outputPath);
                },
                (error) => {
                    reject(error);
                },
                { binary: true }
            );
        });
    }

    /**
     * Create a simple preview/thumbnail of the model (optional)
     */
    async createPreview(modelPath, outputPath) {
        // This could render a static image preview
        // For now, we'll skip this and just use the 3D viewer
        logger.info('Preview generation skipped - use 3D viewer');
    }
}

export const furnishedModelBuilder = new FurnishedModelBuilder();
export default furnishedModelBuilder;
