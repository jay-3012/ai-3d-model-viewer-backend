import { convertToGLTF } from '../services/converter.js';
import { optimizeGLB } from '../services/optimizer.js';
import { jobManager } from '../jobs/jobManager.js';
import { logger } from '../utils/logger.js';
import fs from 'fs/promises';

/**
 * Process a conversion job
 * Job object should have: inputPath, outputPath, texturesDir, tempDir
 */
export async function processConversionJob(job) {
  const { jobId, inputPath, outputPath, tempDir } = job;
  
  try {
    logger.info(`Processing conversion job ${jobId}`);
    
    jobManager.updateJob(jobId, { status: 'processing' });
    jobManager.setProgress(jobId, 10);

    // Step 1: Convert to GLTF/GLB
    logger.info(`Converting file: ${inputPath}`);
    jobManager.setProgress(jobId, 30);
    
    await convertToGLTF(inputPath, outputPath);
    
    logger.info(`Conversion complete: ${outputPath}`);

    // Step 2: Optimize
    logger.info(`Optimizing GLB: ${outputPath}`);
    jobManager.setProgress(jobId, 70);
    
    try {
      await optimizeGLB(outputPath, outputPath);
      logger.info('Optimization complete');
    } catch (optError) {
      logger.warn('Optimization failed, using unoptimized version:', optError.message);
    }

    // Step 3: Clean up temp files
    jobManager.setProgress(jobId, 90);
    
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(err => {
        logger.warn(`Failed to clean up temp dir ${tempDir}:`, err.message);
      });
    }

    // Mark as completed
    const filename = jobId + '.glb';
    jobManager.completeJob(jobId, {
      modelUrl: `/api/models/${filename}`
    });
    
    logger.info(`Job ${jobId} completed successfully`);

  } catch (error) {
    logger.error(`Job ${jobId} failed:`, error);
    
    // Clean up on failure
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
    
    jobManager.failJob(jobId, error.message);
    throw error;
  }
}

/**
 * Legacy exports for backward compatibility
 */
export function createJob(jobId, inputPath, outputPath) {
  return jobManager.createJob(jobId, 'conversion', {
    inputPath,
    outputPath
  });
}

export function getJob(jobId) {
  return jobManager.getJob(jobId);
}