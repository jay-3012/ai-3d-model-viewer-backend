import express from 'express';
import path from 'path';
import { config } from '../config/config.js';
import { getJob } from '../workers/conversionWorker.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

// Serve processed models
router.use('/models', express.static(config.assetsDir, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.glb')) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (filePath.endsWith('.gltf')) {
      res.setHeader('Content-Type', 'model/gltf+json');
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (filePath.match(/\.(png|jpg|jpeg|webp|bmp)$/i)) {
      res.setHeader('Content-Type', `image/${path.extname(filePath).slice(1)}`);
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
  }
}));

// Get job status
router.get('/jobs/:jobId', (req, res) => {
  const { jobId } = req.params;
  const job = getJob(jobId);

  if (!job) {
    return res.status(404).json({
      success: false,
      error: 'Job not found'
    });
  }

  const response = {
    success: true,
    jobId: job.jobId,
    status: job.status,
    progress: job.progress
  };

  if (job.status === 'completed') {
    response.modelUrl = `/api/models/${jobId}.glb`;
    response.texturesUrl = `/api/models/${jobId}/`;
  }

  if (job.status === 'failed') {
    response.error = job.error;
  }

  res.json(response);
});

// Health check
router.get('/health', (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
});

export default router;