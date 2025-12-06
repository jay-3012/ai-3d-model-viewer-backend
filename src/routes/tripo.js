import express from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import { config } from '../config/config.js';
import { tripoService } from '../services/tripoService.js';
import { logger } from '../utils/logger.js';
import { jobManager } from '../jobs/jobManager.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB for images
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

/**
 * Generate 3D model from text prompt
 */
router.post('/generate-from-text', async (req, res) => {
  try {
    const { prompt, options } = req.body;

    if (!prompt) {
      return res.status(400).json({
        success: false,
        error: 'Prompt is required'
      });
    }

    logger.info(`Tripo generation request: "${prompt}"`);

    const result = await tripoService.generateFromText(prompt, options || {});
    
    const jobId = uuidv4();
    jobManager.createJob(jobId, 'tripo_text', {
      tripoTaskId: result.taskId,
      prompt: prompt,
      options: options
    });

    // Start polling in background
    pollTripoTask(result.taskId, jobId);

    return res.json({
      success: true,
      status: 'processing',
      jobId: jobId,
      tripoTaskId: result.taskId,
      message: 'AI model generation started',
      pollUrl: `/api/tripo/status/${jobId}`
    });

  } catch (error) {
    logger.error('Tripo generation failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Generation failed'
    });
  }
});

/**
 * Generate 3D model from image
 */
router.post('/generate-from-image', upload.single('image'), async (req, res) => {
  let filePath = null;
  
  try {
    const file = req.file;
    filePath = file?.path;
    
    const options = req.body.options ? JSON.parse(req.body.options) : {};

    if (!file) {
      return res.status(400).json({
        success: false,
        error: 'Image file is required'
      });
    }

    logger.info(`Tripo generation from image: ${file.originalname}`);

    const result = await tripoService.generateFromImage(file.path, options);
    
    const jobId = uuidv4();
    jobManager.createJob(jobId, 'tripo_image', {
      tripoTaskId: result.taskId,
      imageName: file.originalname,
      options: options
    });

    // Clean up uploaded image
    await fs.unlink(file.path).catch(() => {});
    filePath = null;

    // Start polling
    pollTripoTask(result.taskId, jobId);

    return res.json({
      success: true,
      status: 'processing',
      jobId: jobId,
      tripoTaskId: result.taskId,
      message: 'AI model generation from image started',
      pollUrl: `/api/tripo/status/${jobId}`
    });

  } catch (error) {
    logger.error('Tripo image generation failed:', error);
    
    // Clean up on error
    if (filePath) {
      await fs.unlink(filePath).catch(() => {});
    }
    
    return res.status(500).json({
      success: false,
      error: error.message || 'Generation failed'
    });
  }
});

/**
 * Get job status (unified endpoint)
 */
router.get('/status/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;
    const job = jobManager.getJob(jobId);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    return res.json({
      success: true,
      jobId: job.jobId,
      type: job.type,
      status: job.status,
      progress: job.progress,
      modelUrl: job.modelUrl,
      error: job.error,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt
    });

  } catch (error) {
    logger.error('Status check failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Get Tripo balance
 */
router.get('/balance', async (req, res) => {
  try {
    const balance = await tripoService.getBalance();
    return res.json(balance);
  } catch (error) {
    logger.error('Balance check failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Test Tripo API connection
 */
router.get('/test', async (req, res) => {
  try {
    const testPrompt = "a simple cube";
    logger.info('Testing Tripo API with minimal request...');
    
    const result = await tripoService.generateFromText(testPrompt, {});
    
    return res.json({
      success: true,
      message: 'Tripo API is working',
      taskId: result.taskId,
      note: 'Task created. Check /api/tripo/status/:jobId for progress'
    });
  } catch (error) {
    logger.error('Tripo API test failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message,
      details: error.response?.data || 'No additional details'
    });
  }
});

/**
 * Check Tripo task directly (for debugging)
 */
router.get('/check-task/:taskId', async (req, res) => {
  try {
    const { taskId } = req.params;
    logger.info(`Checking Tripo task: ${taskId}`);
    
    const status = await tripoService.getTaskStatus(taskId);
    
    return res.json({
      success: true,
      taskId: taskId,
      status: status.status,
      progress: status.progress,
      modelUrl: status.modelUrl,
      raw: status.raw
    });
  } catch (error) {
    logger.error('Task check failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Get job statistics (admin endpoint)
 */
router.get('/stats', (req, res) => {
  try {
    const stats = jobManager.getStats();
    return res.json({
      success: true,
      stats
    });
  } catch (error) {
    logger.error('Stats failed:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Poll Tripo task until completion
 */
async function pollTripoTask(tripoTaskId, jobId) {
  const maxAttempts = 120; // 10 minutes with 5s intervals
  let attempts = 0;

  const poll = async () => {
    try {
      attempts++;
      
      const job = jobManager.getJob(jobId);
      if (!job) {
        logger.warn(`Job ${jobId} not found, stopping poll`);
        return;
      }

      logger.info(`Polling Tripo task ${tripoTaskId} (attempt ${attempts}/${maxAttempts})`);
      
      const status = await tripoService.getTaskStatus(tripoTaskId);
      
      // Update progress
      jobManager.setProgress(jobId, status.progress || 0);
      jobManager.updateJob(jobId, { status: status.status });

      logger.info(`Task ${tripoTaskId} status: ${status.status}, progress: ${status.progress}%`);

      if (status.status === 'success' || status.status === 'succeeded') {
        logger.info('Task completed, downloading model...');
        
        try {
          const outputFilename = `${jobId}.glb`;
          const outputPath = path.join(config.assetsDir, outputFilename);
          
          // Extract model URL from status
          const modelUrl = status.modelUrl;
          if (!modelUrl) {
            throw new Error('Model URL not found in completion response');
          }
          
          await tripoService.downloadModelFromUrl(modelUrl, outputPath);
          
          jobManager.completeJob(jobId, {
            modelUrl: `/api/models/${outputFilename}`
          });
          
          logger.info(`Job ${jobId} completed successfully`);
          
        } catch (downloadError) {
          logger.error(`Download failed for job ${jobId}:`, downloadError);
          jobManager.failJob(jobId, `Download failed: ${downloadError.message}`);
        }
        
      } else if (status.status === 'failed' || status.status === 'error') {
        const errorMsg = status.raw?.error || 'Generation failed';
        jobManager.failJob(jobId, errorMsg);
        logger.error(`Job ${jobId} failed:`, errorMsg);
        
      } else if (attempts < maxAttempts) {
        // Continue polling
        setTimeout(poll, 5000);
      } else {
        const timeoutMsg = 'Generation timeout - exceeded maximum wait time';
        jobManager.failJob(jobId, timeoutMsg);
        logger.error(`Job ${jobId} timed out after ${maxAttempts} attempts`);
      }

    } catch (error) {
      logger.error('Polling error:', error);
      
      const job = jobManager.getJob(jobId);
      if (job && attempts < maxAttempts) {
        // Retry on transient errors
        logger.info(`Retrying poll in 5 seconds... (${attempts}/${maxAttempts})`);
        setTimeout(poll, 5000);
      } else if (job) {
        jobManager.failJob(jobId, `Polling failed: ${error.message}`);
      }
    }
  };

  // Start polling after 5 seconds (give API time to queue)
  setTimeout(poll, 5000);
}

export default router;