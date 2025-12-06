// src/jobs/jobManager.js
import { logger } from '../utils/logger.js';
import fs from 'fs/promises';

/**
 * Unified Job Manager
 * Handles all job types: conversion, tripo_text, tripo_image
 * In production, replace Map with Redis
 */

class JobManager {
  constructor() {
    this.jobs = new Map();
    this.cleanupInterval = null;
    
    // Start cleanup timer (every 10 minutes)
    this.startCleanup();
  }

  /**
   * Create a new job
   */
  createJob(jobId, type, data = {}) {
    const job = {
      jobId,
      type, // 'conversion', 'tripo_text', 'tripo_image'
      status: 'pending', // pending, processing, completed, failed
      progress: 0,
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...data
    };

    this.jobs.set(jobId, job);
    logger.info(`Job created: ${jobId} (${type})`);
    return job;
  }

  /**
   * Get job by ID
   */
  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  /**
   * Update job
   */
  updateJob(jobId, updates) {
    const job = this.jobs.get(jobId);
    if (!job) {
      logger.warn(`Job not found for update: ${jobId}`);
      return null;
    }

    const updated = {
      ...job,
      ...updates,
      updatedAt: Date.now()
    };

    this.jobs.set(jobId, updated);
    logger.debug(`Job updated: ${jobId}`, updates);
    return updated;
  }

  /**
   * Mark job as completed
   */
  completeJob(jobId, result = {}) {
    return this.updateJob(jobId, {
      status: 'completed',
      progress: 100,
      ...result
    });
  }

  /**
   * Mark job as failed
   */
  failJob(jobId, error) {
    return this.updateJob(jobId, {
      status: 'failed',
      error: error instanceof Error ? error.message : String(error)
    });
  }

  /**
   * Set job progress
   */
  setProgress(jobId, progress) {
    return this.updateJob(jobId, { progress });
  }

  /**
   * Get all jobs (for admin/debugging)
   */
  getAllJobs() {
    return Array.from(this.jobs.values());
  }

  /**
   * Get jobs by status
   */
  getJobsByStatus(status) {
    return Array.from(this.jobs.values()).filter(job => job.status === status);
  }

  /**
   * Delete job
   */
  deleteJob(jobId) {
    const deleted = this.jobs.delete(jobId);
    if (deleted) {
      logger.info(`Job deleted: ${jobId}`);
    }
    return deleted;
  }

  /**
   * Clean up old jobs (older than 24 hours)
   */
  async cleanup() {
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    const now = Date.now();
    let cleaned = 0;

    for (const [jobId, job] of this.jobs.entries()) {
      const age = now - job.createdAt;
      
      if (age > maxAge) {
        // Clean up associated files if any
        if (job.tempDir) {
          await fs.rm(job.tempDir, { recursive: true, force: true }).catch(() => {});
        }
        
        this.jobs.delete(jobId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      logger.info(`Cleaned up ${cleaned} old jobs`);
    }
  }

  /**
   * Start periodic cleanup
   */
  startCleanup() {
    if (this.cleanupInterval) return;
    
    // Run cleanup every 10 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanup().catch(err => {
        logger.error('Cleanup failed:', err);
      });
    }, 10 * 60 * 1000);

    logger.info('Job cleanup scheduler started');
  }

  /**
   * Stop cleanup scheduler
   */
  stopCleanup() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
      logger.info('Job cleanup scheduler stopped');
    }
  }

  /**
   * Get statistics
   */
  getStats() {
    const jobs = Array.from(this.jobs.values());
    
    return {
      total: jobs.length,
      pending: jobs.filter(j => j.status === 'pending').length,
      processing: jobs.filter(j => j.status === 'processing').length,
      completed: jobs.filter(j => j.status === 'completed').length,
      failed: jobs.filter(j => j.status === 'failed').length,
      byType: {
        conversion: jobs.filter(j => j.type === 'conversion').length,
        tripo_text: jobs.filter(j => j.type === 'tripo_text').length,
        tripo_image: jobs.filter(j => j.type === 'tripo_image').length
      }
    };
  }
}

// Singleton instance
export const jobManager = new JobManager();

// Export class for testing
export { JobManager };