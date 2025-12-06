// backend/src/services/tripoService.js
import axios from 'axios';
import FormData from 'form-data';
import fsPromises from 'fs/promises';
import fs from 'fs';
import path from 'path';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';
import { log } from 'console';

const TRIPO_API_KEY = process.env.TRIPO_API_KEY;
const TRIPO_API_URL = process.env.TRIPO_API_URL || 'https://api.tripo3d.ai/v2/openapi';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TripoService {
  constructor({ baseURL = TRIPO_API_URL, apiKey = TRIPO_API_KEY } = {}) {
    this.baseURL = baseURL;
    this.apiKey = apiKey;

    if (!this.apiKey) {
      logger.warn('Tripo API key not configured (TRIPO_API_KEY)');
    }

    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: 120000, // 2 minutes
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      }
    });
  }

  /**
   * Upload image and get file_token
   * Official API: POST /upload
   */
  async uploadImage(imagePath) {
    try {
      const form = new FormData();
      const buffer = await fsPromises.readFile(imagePath);
      const ext = path.extname(imagePath).toLowerCase();
      const filename = path.basename(imagePath);

      let contentType = 'image/png';
      if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
      else if (ext === '.webp') contentType = 'image/webp';

      form.append('file', buffer, {
        filename,
        contentType
      });

      logger.info(`Uploading image to Tripo: ${filename}`);

      const response = await this.client.post('/upload', form, {
        headers: {
          ...form.getHeaders(),
          'Authorization': `Bearer ${this.apiKey}`
        }
      });

      // Response format: { code: 0, data: { image_token: "xxx" } }
      const token = response?.data?.data?.image_token || 
                    response?.data?.data?.file_token || null;

      if (!token) {
        logger.error('Upload failed - no token in response:', response?.data);
        throw new Error('Failed to get upload token from Tripo API');
      }

      logger.info(`Image uploaded successfully, token: ${token.substring(0, 20)}...`);
      return { success: true, fileToken: token };

    } catch (error) {
      logger.error('Image upload failed:', error.response?.data || error.message);
      throw new Error(error.response?.data?.message || error.message || 'Image upload failed');
    }
  }

  /**
   * Create task (generic)
   * Official API: POST /task
   */
  async createTask(payload) {
    try {
      console.log(TRIPO_API_KEY);

      logger.info('Creating Tripo task:', payload.type);
      
      const response = await this.client.post('/task', payload);

      // Response format: { code: 0, data: { task_id: "xxx" } }
      if (response.data.code !== 0) {
        throw new Error(response.data.message || `API error code: ${response.data.code}`);
      }

      const taskId = response.data.data?.task_id;
      if (!taskId) {
        throw new Error('No task_id returned from Tripo API');
      }

      logger.info(`Tripo task created successfully: ${taskId}`);
      return { success: true, taskId, raw: response.data };

    } catch (error) {
      logger.error('Task creation failed:', error.response?.data || error.message);
      const errorMsg = error.response?.data?.message || 
                       error.response?.data?.data?.message ||
                       error.message || 
                       'Task creation failed';
      throw new Error(errorMsg);
    }
  }

  /**
   * Text to 3D Model
   * Official API: POST /task with type="text_to_model"
   */
  async generateFromText(prompt, options = {}) {
    if (!prompt || String(prompt).trim().length === 0) {
      throw new Error('Prompt is required');
    }

    const payload = {
      type: 'text_to_model',
      prompt: String(prompt).slice(0, 1024) // Max 1024 chars
    };

    // Add optional parameters
    const allowedOptions = [
      'model_version',
      'negative_prompt',
      'image_seed',
      'model_seed',
      'face_limit',
      'texture',
      'pbr',
      'texture_seed',
      'texture_quality',
      'auto_size',
      'quad',
      'compress',
      'smart_low_poly',
      'generate_parts',
      'geometry_quality'
    ];

    for (const key of allowedOptions) {
      if (options[key] !== undefined && options[key] !== null) {
        payload[key] = options[key];
      }
    }

    logger.info('Text-to-3D payload:', JSON.stringify(payload, null, 2));
    return this.createTask(payload);
  }

  /**
   * Image to 3D Model
   * Official API: POST /task with type="image_to_model"
   */
  async generateFromImage(imagePath, options = {}) {
    // First upload the image
    const upload = await this.uploadImage(imagePath);
    if (!upload.success) {
      throw new Error(`Image upload failed: ${upload.error}`);
    }

    const ext = path.extname(imagePath).toLowerCase().replace('.', '') || 'jpg';
    
    const payload = {
      type: 'image_to_model',
      file: {
        type: ext === 'jpeg' ? 'jpg' : ext,
        file_token: upload.fileToken
      }
    };

    // Add optional parameters
    const allowedOptions = [
      'model_version',
      'model_seed',
      'enable_image_autofix',
      'face_limit',
      'texture',
      'pbr',
      'texture_seed',
      'texture_alignment',
      'texture_quality',
      'auto_size',
      'orientation',
      'quad',
      'compress',
      'smart_low_poly',
      'generate_parts',
      'geometry_quality'
    ];

    for (const key of allowedOptions) {
      if (options[key] !== undefined && options[key] !== null) {
        payload[key] = options[key];
      }
    }

    logger.info('Image-to-3D payload:', JSON.stringify(payload, null, 2));
    return this.createTask(payload);
  }

  /**
   * Get task status
   * Official API: GET /task/:task_id
   */
  async getTaskStatus(taskId) {
    try {
      logger.debug(`Checking Tripo task status: ${taskId}`);
      
      const response = await this.client.get(`/task/${taskId}`);

      // Response format: { code: 0, data: { task_id, status, progress, output } }
      if (response.data.code !== 0) {
        throw new Error(response.data.message || `API error code: ${response.data.code}`);
      }

      const data = response.data.data;
      const status = data.status; // queued, running, success, failed, cancelled
      const progress = data.progress ?? 0;

      // Extract model URL from output
      let modelUrl = null;
      if (status === 'success' && data.output) {
        modelUrl = data.output.model || 
                   data.output.pbr_model || 
                   data.output.rendered_image || null;
      }

      // Map Tripo status to our status
      let mappedStatus = status;
      if (status === 'queued' || status === 'running') {
        mappedStatus = 'processing';
      } else if (status === 'success') {
        mappedStatus = 'completed';
      } else if (status === 'failed' || status === 'cancelled') {
        mappedStatus = 'failed';
      }

      logger.debug(`Task ${taskId}: ${status} (${progress}%)`);

      return {
        success: true,
        taskId,
        status: mappedStatus,
        originalStatus: status,
        progress: Math.round(progress || 0),
        modelUrl,
        error: data.error || null,
        raw: data
      };

    } catch (error) {
      logger.error('Task status check failed:', error.response?.data || error.message);
      throw new Error(error.response?.data?.message || error.message || 'Failed to get task status');
    }
  }

  /**
   * Wait for task completion with polling
   */
  async waitForCompletion(taskId, options = {}) {
    const intervalMs = options.intervalMs ?? 5000;
    const timeoutMs = options.timeoutMs ?? 10 * 60 * 1000; // 10 minutes
    const start = Date.now();

    while (true) {
      const elapsed = Date.now() - start;
      if (elapsed > timeoutMs) {
        throw new Error(`Task timeout after ${Math.round(elapsed / 1000)}s`);
      }

      let statusObj;
      try {
        statusObj = await this.getTaskStatus(taskId);
      } catch (err) {
        logger.warn('Transient status error, retrying...', err.message);
        await sleep(Math.min(5000, intervalMs));
        continue;
      }

      // Call progress callback
      if (typeof options.onProgress === 'function') {
        try { 
          options.onProgress(statusObj); 
        } catch (e) { 
          /* ignore callback errors */ 
        }
      }

      logger.info(`Task ${taskId}: ${statusObj.originalStatus} (${statusObj.progress}%)`);

      // Check completion
      if (statusObj.status === 'completed') {
        return statusObj;
      }

      // Check failure
      if (statusObj.status === 'failed') {
        throw new Error(`Task failed: ${statusObj.error || 'Unknown error'}`);
      }

      // Continue polling
      await sleep(intervalMs);
    }
  }

  /**
   * Download model from URL
   */
  async downloadModelFromUrl(modelUrl, outputPath) {
    try {
      logger.info(`Downloading model from: ${modelUrl}`);
      
      const response = await axios.get(modelUrl, {
        responseType: 'stream',
        timeout: 5 * 60 * 1000 // 5 minutes
      });

      // Ensure directory exists
      await fsPromises.mkdir(path.dirname(outputPath), { recursive: true });

      const writer = fs.createWriteStream(outputPath);
      response.data.pipe(writer);

      await new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
        response.data.on('error', reject);
      });

      const stat = await fsPromises.stat(outputPath);
      logger.info(`Model downloaded: ${outputPath} (${stat.size} bytes)`);

      return { success: true, outputPath, fileSize: stat.size };

    } catch (error) {
      logger.error('Model download failed:', error.message);
      throw new Error(error.message || 'Download failed');
    }
  }

  /**
   * Wait and download (convenience method)
   */
  async waitAndDownload(taskId, outputPath, options = {}) {
    const status = await this.waitForCompletion(taskId, {
      intervalMs: options.intervalMs ?? 5000,
      timeoutMs: options.timeoutMs ?? 10 * 60 * 1000,
      onProgress: options.onProgress
    });

    if (!status.modelUrl) {
      logger.error('No model URL in completion response:', JSON.stringify(status.raw, null, 2));
      throw new Error('Model URL not found after task completion');
    }

    return this.downloadModelFromUrl(status.modelUrl, outputPath);
  }

  /**
   * Get balance
   * Official API: GET /user/balance
   */
  async getBalance() {
    try {
      const response = await this.client.get('/user/balance');
      
      return { 
        success: true, 
        raw: response.data, 
        balance: response.data?.data?.balance ?? null 
      };
    } catch (error) {
      logger.error('Balance check failed:', error.response?.data || error.message);
      return { 
        success: false, 
        error: error.message, 
        raw: error.response?.data 
      };
    }
  }
}

// Export singleton instance
export const tripoService = new TripoService();
export default tripoService;