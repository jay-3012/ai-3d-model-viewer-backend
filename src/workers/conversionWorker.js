import { convertToGLTF } from '../services/converter.js';
import { optimizeGLB } from '../services/optimizer.js';
import { logger } from '../utils/logger.js';
import fs from 'fs/promises';

// Job queue storage (in-memory for prototype, use Redis/BullMQ in production)
const jobQueue = new Map();

export class ConversionJob {
  constructor(jobId, inputPath, outputPath) {
    this.jobId = jobId;
    this.inputPath = inputPath;
    this.outputPath = outputPath;
    this.status = 'pending';
    this.progress = 0;
    this.error = null;
    this.createdAt = Date.now();
  }
}

export function createJob(jobId, inputPath, outputPath) {
  const job = new ConversionJob(jobId, inputPath, outputPath);
  jobQueue.set(jobId, job);
  return job;
}

export function getJob(jobId) {
  return jobQueue.get(jobId);
}

export async function processConversionJob(job) {
  try {
    job.status = 'processing';
    job.progress = 10;
    logger.info(`Processing job ${job.jobId}`);

    // Step 1: Convert to GLTF/GLB
    job.progress = 30;
    await convertToGLTF(job.inputPath, job.outputPath);

    // Step 2: Optimize
    job.progress = 70;
    await optimizeGLB(job.outputPath, job.outputPath);

    // Step 3: Clean up input file
    job.progress = 90;
    try {
      await fs.unlink(job.inputPath);
    } catch (err) {
      logger.warn(`Failed to delete input file: ${job.inputPath}`);
    }

    job.status = 'completed';
    job.progress = 100;
    logger.info(`Job ${job.jobId} completed successfully`);

    return job;
  } catch (error) {
    job.status = 'failed';
    job.error = error.message;
    logger.error(`Job ${job.jobId} failed:`, error);
    throw error;
  }
}