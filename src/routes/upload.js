import express from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import { config } from '../config/config.js';
import { validateFile } from '../utils/fileValidator.js';
import { processGLBWithTextures, copyTexturesAlongside } from '../services/glbProcessor.js';
import { createJob, processConversionJob } from '../workers/conversionWorker.js';
import { logger } from '../utils/logger.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    // Preserve folder structure in filename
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
  try {
    const files = req.files;
    
    if (!files || files.length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'No files uploaded' 
      });
    }

    logger.info(`Received ${files.length} files`);

    // Organize files by type and folder structure
    const modelFiles = [];
    const textureFiles = [];
    
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const originalPath = file.originalname.replace(/\\/g, '/');
      
      // Check if it's a model file
      if (['.glb', '.gltf', '.fbx', '.obj', '.dae', '.stl'].includes(ext)) {
        modelFiles.push({ ...file, originalPath });
      }
      // Check if it's a texture
      else if (['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext)) {
        textureFiles.push({ ...file, originalPath });
      }
    }

    if (modelFiles.length === 0) {
      await Promise.all(files.map(f => fs.unlink(f.path).catch(() => {})));
      return res.status(400).json({
        success: false,
        error: 'No model file found in upload'
      });
    }

    // Use the first model file found
    const modelFile = modelFiles[0];
    logger.info(`Processing model: ${modelFile.originalname}`);
    logger.info(`Found ${textureFiles.length} texture files`);

    const jobId = uuidv4();
    const outputFilename = `${jobId}.glb`;
    const outputPath = path.join(config.assetsDir, outputFilename);
    
    // Create temporary directory for this job
    const jobTempDir = path.join(config.uploadDir, jobId);
    await fs.mkdir(jobTempDir, { recursive: true });
    
    // Create textures directory
    const texturesDir = path.join(jobTempDir, 'textures');
    await fs.mkdir(texturesDir, { recursive: true });

    // Copy texture files to textures directory
    if (textureFiles.length > 0) {
      await Promise.all(
        textureFiles.map(async (file) => {
          const textureName = path.basename(file.originalname);
          const destPath = path.join(texturesDir, textureName);
          await fs.copyFile(file.path, destPath);
          await fs.unlink(file.path).catch(() => {});
          logger.info(`Texture staged: ${textureName}`);
        })
      );
    }

    // Copy model file to temp directory
    const tempModelPath = path.join(jobTempDir, path.basename(modelFile.originalname));
    await fs.copyFile(modelFile.path, tempModelPath);
    await fs.unlink(modelFile.path).catch(() => {});

    const ext = path.extname(modelFile.originalname).toLowerCase();

    // If GLB/GLTF, process with textures
    if (ext === '.glb' || ext === '.gltf') {
      logger.info('Processing GLB with textures...');
      
      try {
        // Embed textures into GLB
        await processGLBWithTextures(tempModelPath, texturesDir, outputPath);
        
        // Also copy textures alongside for external reference (fallback)
        const outputDir = path.dirname(outputPath);
        const modelBasename = path.parse(outputFilename).name;
        const outputTexturesDir = path.join(outputDir, `${modelBasename}_textures`);
        
        if (textureFiles.length > 0) {
          await fs.mkdir(outputTexturesDir, { recursive: true });
          await copyTexturesAlongside(texturesDir, path.dirname(outputTexturesDir), outputFilename);
        }
        
        // Clean up temp directory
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
        
        // Fallback: just copy the GLB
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
    const job = createJob(jobId, tempModelPath, outputPath);
    job.texturesDir = texturesDir;
    job.tempDir = jobTempDir;

    processConversionJob(job).catch(err => {
      logger.error(`Background job ${jobId} failed:`, err);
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
    
    // Clean up on error
    if (req.files) {
      await Promise.all(
        req.files.map(f => fs.unlink(f.path).catch(() => {}))
      );
    }
    
    return res.status(500).json({
      success: false,
      error: error.message || 'Upload failed'
    });
  }
});

export default router;