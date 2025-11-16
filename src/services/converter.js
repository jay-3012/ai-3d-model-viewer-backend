import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs/promises';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function convertToGLTF(inputPath, outputPath) {
  const ext = path.extname(inputPath).toLowerCase();
  
  logger.info(`Converting ${ext} to GLTF: ${inputPath}`);

  try {
    // Check if Blender is available
    try {
      await execFileAsync(config.blenderPath, ['--version']);
    } catch (error) {
      logger.warn('Blender not found. Conversion will fail for non-GLB files.');
      throw new Error('Blender is required for file conversion but is not installed');
    }

    const scriptPath = path.resolve(__dirname, '../../scripts/convert_to_gltf.py');
    
    // Check if script exists
    await fs.access(scriptPath);

    const { stdout, stderr } = await execFileAsync(
      config.blenderPath,
      [
        '--background',
        '--python', scriptPath,
        '--',
        inputPath,
        outputPath
      ],
      { timeout: 120000 } // 2 minute timeout
    );

    logger.debug('Blender stdout:', stdout);
    if (stderr) logger.warn('Blender stderr:', stderr);

    // Verify output was created
    await fs.access(outputPath);
    
    logger.info(`Conversion complete: ${outputPath}`);
    return { success: true, outputPath };
    
  } catch (error) {
    logger.error('Conversion failed:', error.message);
    throw new Error(`Failed to convert file: ${error.message}`);
  }
}