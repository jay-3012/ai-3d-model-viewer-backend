import fs from 'fs/promises';
import path from 'path';
import { logger } from '../utils/logger.js';

/**
 * Process GLB file and handle external textures
 * This reads the GLB, finds texture references, and embeds them
 */
export async function processGLBWithTextures(glbPath, texturesDir, outputPath) {
  try {
    logger.info(`Processing GLB with textures: ${glbPath}`);
    
    // Read the GLB file
    const glbBuffer = await fs.readFile(glbPath);
    
    // GLB structure: 12-byte header + JSON chunk + BIN chunk
    const magic = glbBuffer.readUInt32LE(0);
    if (magic !== 0x46546C67) { // "glTF" in ASCII
      throw new Error('Invalid GLB file format');
    }
    
    const version = glbBuffer.readUInt32LE(4);
    const length = glbBuffer.readUInt32LE(8);
    
    // Read JSON chunk
    const jsonChunkLength = glbBuffer.readUInt32LE(12);
    const jsonChunkType = glbBuffer.readUInt32LE(16);
    
    if (jsonChunkType !== 0x4E4F534A) { // "JSON" in ASCII
      throw new Error('Invalid GLB JSON chunk');
    }
    
    const jsonStart = 20;
    const jsonEnd = jsonStart + jsonChunkLength;
    const jsonString = glbBuffer.toString('utf8', jsonStart, jsonEnd);
    const gltf = JSON.parse(jsonString);
    
    // Check if there are external texture references
    if (!gltf.images || gltf.images.length === 0) {
      logger.info('No external textures found, copying GLB as-is');
      await fs.copyFile(glbPath, outputPath);
      return { success: true, texturesEmbedded: false };
    }
    
    // Find textures and embed them
    const textureFiles = await fs.readdir(texturesDir).catch(() => []);
    
    if (textureFiles.length === 0) {
      logger.warn('No texture files found in directory');
      await fs.copyFile(glbPath, outputPath);
      return { success: true, texturesEmbedded: false };
    }
    
    logger.info(`Found ${textureFiles.length} texture files to embed`);
    
    // Update image URIs to use data URIs (embed textures)
    for (let i = 0; i < gltf.images.length; i++) {
      const image = gltf.images[i];
      
      if (image.uri && !image.uri.startsWith('data:')) {
        // Find matching texture file (case-insensitive)
        const imageName = path.basename(image.uri);
        const textureFile = textureFiles.find(
          f => f.toLowerCase() === imageName.toLowerCase()
        );
        
        if (textureFile) {
          const texturePath = path.join(texturesDir, textureFile);
          const textureBuffer = await fs.readFile(texturePath);
          const ext = path.extname(textureFile).toLowerCase();
          
          let mimeType = 'image/png';
          if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
          else if (ext === '.webp') mimeType = 'image/webp';
          
          // Convert to data URI
          const base64 = textureBuffer.toString('base64');
          image.uri = `data:${mimeType};base64,${base64}`;
          
          logger.info(`Embedded texture: ${textureFile}`);
        } else {
          logger.warn(`Texture not found: ${image.uri}`);
        }
      }
    }
    
    // Create new GLB with embedded textures
    const newJsonString = JSON.stringify(gltf);
    const newJsonBuffer = Buffer.from(newJsonString);
    
    // Pad JSON to 4-byte alignment
    const jsonPadding = (4 - (newJsonBuffer.length % 4)) % 4;
    const paddedJsonLength = newJsonBuffer.length + jsonPadding;
    
    // Get original BIN chunk
    const binChunkStart = jsonEnd + (jsonChunkLength % 4 === 0 ? 0 : 4 - (jsonChunkLength % 4));
    let binChunkLength = 0;
    let binChunkData = Buffer.alloc(0);
    
    if (binChunkStart < glbBuffer.length) {
      binChunkLength = glbBuffer.readUInt32LE(binChunkStart);
      binChunkData = glbBuffer.slice(binChunkStart + 8, binChunkStart + 8 + binChunkLength);
    }
    
    // Calculate new GLB size
    const headerSize = 12;
    const jsonChunkHeaderSize = 8;
    const binChunkHeaderSize = binChunkData.length > 0 ? 8 : 0;
    const newLength = headerSize + jsonChunkHeaderSize + paddedJsonLength + 
                      binChunkHeaderSize + binChunkData.length;
    
    // Build new GLB
    const newGlb = Buffer.alloc(newLength);
    let offset = 0;
    
    // Header
    newGlb.writeUInt32LE(0x46546C67, offset); offset += 4; // magic
    newGlb.writeUInt32LE(2, offset); offset += 4; // version
    newGlb.writeUInt32LE(newLength, offset); offset += 4; // length
    
    // JSON chunk
    newGlb.writeUInt32LE(paddedJsonLength, offset); offset += 4;
    newGlb.writeUInt32LE(0x4E4F534A, offset); offset += 4; // "JSON"
    newJsonBuffer.copy(newGlb, offset); offset += newJsonBuffer.length;
    
    // JSON padding
    for (let i = 0; i < jsonPadding; i++) {
      newGlb.writeUInt8(0x20, offset); offset += 1; // space character
    }
    
    // BIN chunk (if exists)
    if (binChunkData.length > 0) {
      newGlb.writeUInt32LE(binChunkData.length, offset); offset += 4;
      newGlb.writeUInt32LE(0x004E4942, offset); offset += 4; // "BIN\0"
      binChunkData.copy(newGlb, offset);
    }
    
    // Write new GLB
    await fs.writeFile(outputPath, newGlb);
    
    logger.info(`GLB processed successfully with embedded textures`);
    return { success: true, texturesEmbedded: true };
    
  } catch (error) {
    logger.error('GLB processing failed:', error);
    throw error;
  }
}

/**
 * Copy textures to be served alongside GLB (alternative method)
 */
export async function copyTexturesAlongside(texturesDir, outputDir, glbFilename) {
  try {
    const textureFiles = await fs.readdir(texturesDir).catch(() => []);
    
    if (textureFiles.length === 0) {
      return { success: true, count: 0 };
    }
    
    // Create textures subdirectory
    const outputTexturesDir = path.join(outputDir, 'textures');
    await fs.mkdir(outputTexturesDir, { recursive: true });
    
    // Copy all texture files
    await Promise.all(
      textureFiles.map(async (file) => {
        const sourcePath = path.join(texturesDir, file);
        const destPath = path.join(outputTexturesDir, file);
        await fs.copyFile(sourcePath, destPath);
      })
    );
    
    logger.info(`Copied ${textureFiles.length} texture files`);
    return { success: true, count: textureFiles.length };
    
  } catch (error) {
    logger.error('Texture copy failed:', error);
    throw error;
  }
}