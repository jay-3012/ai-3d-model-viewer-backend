import express from 'express';
import path from 'path';
import { config } from '../config/config.js';
import { jobManager } from '../jobs/jobManager.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

// Serve processed models
router.use('/models', express.static(config.assetsDir, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.glb')) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=31536000'); // 1 year
    } else if (filePath.endsWith('.gltf')) {
      res.setHeader('Content-Type', 'model/gltf+json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
    } else if (filePath.match(/\.(png|jpg|jpeg|webp|bmp)$/i)) {
      const ext = path.extname(filePath).slice(1).toLowerCase();
      res.setHeader('Content-Type', `image/${ext === 'jpg' ? 'jpeg' : ext}`);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
    }
  }
}));

// Serve assets (SVG floor plans, etc.)
router.use('/assets', express.static('assets', {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.svg')) {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day
    }
  }
}));

/**
 * Get job status (unified for all job types)
 */
router.get('/jobs/:jobId', (req, res) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    const response = {
      success: true,
      jobId: job.jobId,
      type: job.type,
      status: job.status,
      progress: job.progress,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt
    };

    if (job.status === 'completed') {
      response.modelUrl = job.modelUrl;
    }

    if (job.status === 'failed') {
      response.error = job.error;
    }

    res.json(response);
  } catch (error) {
    logger.error('Status check failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Get all jobs (admin/debugging)
 */
router.get('/jobs', (req, res) => {
  try {
    const { status, type, limit = 50 } = req.query;

    let jobs = jobManager.getAllJobs();

    // Filter by status
    if (status) {
      jobs = jobs.filter(j => j.status === status);
    }

    // Filter by type
    if (type) {
      jobs = jobs.filter(j => j.type === type);
    }

    // Sort by creation time (newest first)
    jobs.sort((a, b) => b.createdAt - a.createdAt);

    // Limit results
    jobs = jobs.slice(0, parseInt(limit));

    res.json({
      success: true,
      count: jobs.length,
      jobs: jobs.map(j => ({
        jobId: j.jobId,
        type: j.type,
        status: j.status,
        progress: j.progress,
        createdAt: j.createdAt,
        updatedAt: j.updatedAt,
        modelUrl: j.modelUrl,
        error: j.error
      }))
    });
  } catch (error) {
    logger.error('Jobs list failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Delete a job (and cleanup if needed)
 */
router.delete('/jobs/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    // Delete the job
    jobManager.deleteJob(jobId);

    res.json({
      success: true,
      message: 'Job deleted',
      jobId
    });
  } catch (error) {
    logger.error('Job deletion failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Health check
 */
router.get('/health', (req, res) => {
  const stats = jobManager.getStats();

  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    jobs: stats
  });
});

export default router;