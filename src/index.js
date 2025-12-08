// Load browser API polyfills for Three.js
import './utils/polyfills.js';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import fs from 'fs';
import { config } from './config/config.js';
import uploadRoutes from './routes/upload.js';
import modelRoutes from './routes/models.js';
import tripoRoutes from './routes/tripo.js';
import homeGeneratorRoutes from './routes/homeGenerator.js';
import { logger } from './utils/logger.js';

const app = express();

// Create necessary directories
[
  config.uploadDir,
  config.assetsDir,
  'assets/plans',
  'assets/models'
].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    logger.info(`Created directory: ${dir}`);
  }
});

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: config.allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(compression());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan(config.env === 'development' ? 'dev' : 'combined'));

// Routes
app.use('/api', uploadRoutes);
app.use('/api', modelRoutes);
app.use('/api/tripo', tripoRoutes);
app.use('/api/generate', homeGeneratorRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  logger.error('Error:', err);

  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

// Start server
app.listen(config.port, () => {
  logger.info(`Server running on port ${config.port}`);
  logger.info(`Environment: ${config.env}`);
  logger.info(`Allowed origins: ${config.allowedOrigins.join(', ')}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  process.exit(0);
});