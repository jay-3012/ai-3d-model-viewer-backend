// backend/src/services/optimizer.js
import fs from 'fs/promises';
import gltfPipeline from 'gltf-pipeline';  // ← Changed this line
import { logger } from '../utils/logger.js';

export async function optimizeGLB(inputPath, outputPath) {
  try {
    logger.info(`Optimizing GLB: ${inputPath}`);
    
    const glb = await fs.readFile(inputPath);
    
    const options = {
      dracoOptions: {
        compressionLevel: 7,
        quantizePositionBits: 14,
        quantizeNormalBits: 10,
        quantizeTexcoordBits: 12,
        quantizeColorBits: 8,
        quantizeGenericBits: 12
      }
    };

    const results = await gltfPipeline.processGlb(glb, options);  // ← Changed method
    await fs.writeFile(outputPath, results.glb);
    
    const inputStats = await fs.stat(inputPath);
    const outputStats = await fs.stat(outputPath);
    const reduction = ((1 - outputStats.size / inputStats.size) * 100).toFixed(2);
    
    logger.info(`Optimization complete. Size reduction: ${reduction}%`);
    
    return {
      success: true,
      originalSize: inputStats.size,
      optimizedSize: outputStats.size,
      reduction: reduction
    };
  } catch (error) {
    logger.error('Optimization failed:', error);
    throw error;
  }
}