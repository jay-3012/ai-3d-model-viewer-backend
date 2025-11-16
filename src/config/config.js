import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

export const config = {
  port: process.env.PORT || 4000,
  env: process.env.NODE_ENV || 'development',
  uploadDir: path.resolve(__dirname, '../../uploads'),
  assetsDir: path.resolve(__dirname, '../../assets'),
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 100 * 1024 * 1024, // 100MB
  blenderPath: process.env.BLENDER_PATH || '/usr/bin/blender',
  allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:5173'],
  supportedFormats: {
    direct: ['.glb', '.gltf'],
    convertible: ['.fbx', '.obj', '.dae', '.stl']
  }
};