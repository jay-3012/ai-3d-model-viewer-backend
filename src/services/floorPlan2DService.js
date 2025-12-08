import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';

/**
 * 2D SVG Floor Plan Generator
 */
class FloorPlan2DService {
    constructor() {
        this.scale = 10; // 1 foot = 10 pixels
        this.wallThickness = 6; // pixels
    }

    /**
     * Generate SVG from floor plan JSON
     */
    async generateSVG(floorPlan, outputPath) {
        try {
            logger.info('Generating 2D floor plan SVG');

            const { totalDimensions, rooms, connections } = floorPlan;

            // Calculate canvas dimensions
            const canvasWidth = totalDimensions.width_ft * this.scale + 40; // padding
            const canvasHeight = totalDimensions.height_ft * this.scale + 40;

            // Build SVG
            const svg = this.buildSVG(canvasWidth, canvasHeight, rooms, connections);

            // Ensure directory exists
            const dir = path.dirname(outputPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }

            // Write SVG file
            fs.writeFileSync(outputPath, svg, 'utf-8');
            logger.info(`SVG saved to: ${outputPath}`);

            return outputPath;
        } catch (error) {
            logger.error('SVG generation failed:', error);
            throw error;
        }
    }

    /**
     * Build SVG markup
     */
    buildSVG(width, height, rooms, connections) {
        const wallColor = '#2c3e50';
        const floorColors = {
            living_room: '#ecf0f1',
            bedroom: '#e8f4f8',
            kitchen: '#fef5e7',
            bathroom: '#e8f8f5',
            balcony: '#d5f4e6',
            dining_room: '#fdebd0',
            office: '#f4ecf7'
        };
        const doorColor = '#95a5a6';
        const textColor = '#2c3e50';

        let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <style>
      .room-label { 
        font-family: 'Arial', sans-serif; 
        font-size: 12px; 
        font-weight: bold; 
        fill: ${textColor}; 
        text-anchor: middle;
      }
      .dimension-label {
        font-family: 'Arial', sans-serif;
        font-size: 10px;
        fill: #7f8c8d;
        text-anchor: middle;
      }
      .wall { 
        fill: none; 
        stroke: ${wallColor}; 
        stroke-width: ${this.wallThickness}; 
      }
      .door {
        stroke: ${doorColor};
        stroke-width: 3;
        stroke-dasharray: 5,5;
      }
    </style>
  </defs>
  
  <!-- Background -->
  <rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>
`;

        // Draw rooms
        rooms.forEach(room => {
            const x = room.position.x_ft * this.scale + 20;
            const y = room.position.y_ft * this.scale + 20;
            const w = room.dimensions.width_ft * this.scale;
            const h = room.dimensions.height_ft * this.scale;

            const fillColor = floorColors[room.type] || '#f8f9fa';

            // Room floor
            svg += `  <!-- ${room.id} -->
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fillColor}" opacity="0.7"/>
`;

            // Room walls
            svg += `  <rect x="${x}" y="${y}" width="${w}" height="${h}" class="wall"/>
`;

            // Room label
            const centerX = x + w / 2;
            const centerY = y + h / 2;
            const label = this.formatRoomType(room.type);

            svg += `  <text x="${centerX}" y="${centerY - 5}" class="room-label">${label}</text>
  <text x="${centerX}" y="${centerY + 10}" class="dimension-label">${room.dimensions.width_ft}' × ${room.dimensions.height_ft}'</text>
`;
        });

        // Draw doors
        if (connections && connections.length > 0) {
            connections.forEach(conn => {
                if (conn.type === 'door') {
                    const x = conn.position.x_ft * this.scale + 20;
                    const y = conn.position.y_ft * this.scale + 20;

                    // Draw door as a gap/arc
                    svg += `  <line x1="${x - 15}" y1="${y}" x2="${x + 15}" y2="${y}" class="door"/>
  <circle cx="${x}" cy="${y}" r="3" fill="${doorColor}"/>
`;
                }
            });
        }

        // Add legend
        svg += `
  <!-- Legend -->
  <g transform="translate(10, ${height - 60})">
    <rect x="0" y="0" width="120" height="50" fill="white" stroke="#bdc3c7" stroke-width="1"/>
    <text x="10" y="15" class="room-label" text-anchor="start">Legend</text>
    <rect x="10" y="20" width="15" height="10" class="wall"/>
    <text x="30" y="28" class="dimension-label" text-anchor="start">Wall</text>
    <line x1="10" y1="40" x2="25" y2="40" class="door"/>
    <text x="30" y="43" class="dimension-label" text-anchor="start">Door</text>
  </g>
`;

        svg += '</svg>';
        return svg;
    }

    /**
     * Format room type for display
     */
    formatRoomType(type) {
        return type
            .split('_')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }
}

export const floorPlan2DService = new FloorPlan2DService();
export default floorPlan2DService;
