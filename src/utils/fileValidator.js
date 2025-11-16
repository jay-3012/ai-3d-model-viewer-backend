import path from 'path';
import { config } from '../config/config.js';

export function validateFile(file) {
  if (!file) {
    throw new Error('No file provided');
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const allSupported = [...config.supportedFormats.direct, ...config.supportedFormats.convertible];

  if (!allSupported.includes(ext)) {
    throw new Error(`Unsupported file format: ${ext}. Supported: ${allSupported.join(', ')}`);
  }

  if (file.size > config.maxFileSize) {
    throw new Error(`File too large. Max size: ${config.maxFileSize / (1024 * 1024)}MB`);
  }

  return {
    isValid: true,
    ext,
    needsConversion: !config.supportedFormats.direct.includes(ext)
  };
}   