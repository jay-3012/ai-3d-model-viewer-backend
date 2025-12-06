import express from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import { config } from '../config/config.js';
import { processGLBWithTextures, copyTexturesAlongside } from '../services/glbProcessor.js';
import { processConversionJob } from '../workers/conversionWorker.js';
import { jobManager } from '../jobs/jobManager.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    const originalPath = file.originalname.replace(/\\/g, '/');
    const safeName = originalPath.replace(/[^a-zA-Z0-9._/-]/g, '_');
    const uniqueName = `${Date.now()}-${uuidv4()}-${safeName}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxFileSize },
});

router.post('/upload', upload.array('files', 100), async (req, res) => {
  const uploadedFiles = [];
  let jobTempDir = null;
  
  try {
    const files = req.files;
    
    if (!files || files.length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'No files uploaded' 
      });
    }

    // Track uploaded files for cleanup
    uploadedFiles.push(...files.map(f => f.path));

    logger.info(`Received ${files.length} files`);

    // Organize files
    const modelFiles = [];
    const textureFiles = [];
    
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const originalPath = file.originalname.replace(/\\/g, '/');
      
      if (['.glb', '.gltf', '.fbx', '.obj', '.dae', '.stl'].includes(ext)) {
        modelFiles.push({ ...file, originalPath });
      } else if (['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext)) {
        textureFiles.push({ ...file, originalPath });
      }
    }

    if (modelFiles.length === 0) {
      await cleanupFiles(uploadedFiles);
      return res.status(400).json({
        success: false,
        error: 'No model file found in upload'
      });
    }

    const modelFile = modelFiles[0];
    logger.info(`Processing model: ${modelFile.originalname}`);
    logger.info(`Found ${textureFiles.length} texture files`);

    const jobId = uuidv4();
    const outputFilename = `${jobId}.glb`;
    const outputPath = path.join(config.assetsDir, outputFilename);
    
    // Create temp directory
    jobTempDir = path.join(config.uploadDir, jobId);
    await fs.mkdir(jobTempDir, { recursive: true });
    
    const texturesDir = path.join(jobTempDir, 'textures');
    await fs.mkdir(texturesDir, { recursive: true });

    // Stage texture files
    if (textureFiles.length > 0) {
      await Promise.all(
        textureFiles.map(async (file) => {
          const textureName = path.basename(file.originalname);
          const destPath = path.join(texturesDir, textureName);
          await fs.copyFile(file.path, destPath);
          logger.info(`Texture staged: ${textureName}`);
        })
      );
    }

    // Copy model to temp directory
    const tempModelPath = path.join(jobTempDir, path.basename(modelFile.originalname));
    await fs.copyFile(modelFile.path, tempModelPath);

    // Clean up original uploads
    await cleanupFiles(uploadedFiles);
    uploadedFiles.length = 0; // Clear array

    const ext = path.extname(modelFile.originalname).toLowerCase();

    // Handle GLB/GLTF files
    if (ext === '.glb' || ext === '.gltf') {
      logger.info('Processing GLB with textures...');
      
      try {
        await processGLBWithTextures(tempModelPath, texturesDir, outputPath);
        
        // Copy textures alongside (fallback)
        const outputDir = path.dirname(outputPath);
        const modelBasename = path.parse(outputFilename).name;
        const outputTexturesDir = path.join(outputDir, `${modelBasename}_textures`);
        
        if (textureFiles.length > 0) {
          await fs.mkdir(outputTexturesDir, { recursive: true });
          await copyTexturesAlongside(texturesDir, path.dirname(outputTexturesDir), outputFilename);
        }
        
        // Clean up temp
        await fs.rm(jobTempDir, { recursive: true, force: true }).catch(() => {});
        
        logger.info('GLB processing complete');
        
        return res.json({
          success: true,
          status: 'completed',
          jobId,
          modelUrl: `/api/models/${outputFilename}`,
          message: `Model processed with ${textureFiles.length} textures embedded`
        });
        
      } catch (error) {
        logger.error('GLB processing failed:', error);
        
        // Fallback: copy original
        await fs.copyFile(tempModelPath, outputPath);
        await fs.rm(jobTempDir, { recursive: true, force: true }).catch(() => {});
        
        return res.json({
          success: true,
          status: 'completed',
          jobId,
          modelUrl: `/api/models/${outputFilename}`,
          message: 'Model processed (texture embedding failed, using original)'
        });
      }
    }

    // For other formats, create conversion job
    logger.info(`Creating conversion job for ${modelFile.originalname}`);
    
    const job = jobManager.createJob(jobId, 'conversion', {
      inputPath: tempModelPath,
      outputPath: outputPath,
      texturesDir: texturesDir,
      tempDir: jobTempDir,
      originalFilename: modelFile.originalname
    });

    // Process in background
    processConversionJob(job).catch(err => {
      logger.error(`Background job ${jobId} failed:`, err);
      jobManager.failJob(jobId, err.message);
    });

    return res.json({
      success: true,
      status: 'processing',
      jobId,
      message: 'Files uploaded. Processing in background.',
      pollUrl: `/api/jobs/${jobId}`
    });

  } catch (error) {
    logger.error('Upload error:', error);
    
    // Cleanup on error
    if (uploadedFiles.length > 0) {
      await cleanupFiles(uploadedFiles);
    }
    if (jobTempDir) {
      await fs.rm(jobTempDir, { recursive: true, force: true }).catch(() => {});
    }
    
    return res.status(500).json({
      success: false,
      error: error.message || 'Upload failed'
    });
  }
});

/**
 * Helper to clean up files
 */
async function cleanupFiles(filePaths) {
  await Promise.all(
    filePaths.map(fp => fs.unlink(fp).catch(() => {}))
  );
}

export default router;