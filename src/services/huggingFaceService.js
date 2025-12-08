import fetch from 'node-fetch';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';

/**
 * Ollama LLM Service for generating floor plans from natural language
 * Uses local Ollama instance with llama3.1:8b model
 */
class HuggingFaceService {
    constructor() {
        // Using local Ollama instead of HuggingFace
        this.model = 'llama3.1:8b';
        this.apiUrl = 'http://localhost:11434/api/generate';
    }

    /**
   * Generate floor plan JSON from natural language prompt
   */
    async generateFloorPlan(prompt) {
        const systemPrompt = `You are an architectural AI that generates floor plans. 
Given a description, output ONLY valid JSON(no markdown, no explanation) with this exact structure:
{
    "rooms": [
        {
            "id": "room_id",
            "type": "living_room|bedroom|kitchen|bathroom|balcony|dining_room|office",
            "dimensions": { "width_ft": number, "height_ft": number },
            "position": { "x_ft": number, "y_ft": number }
        }
    ],
        "connections": [
            {
                "from": "room_id",
                "to": "room_id",
                "type": "door",
                "position": { "x_ft": number, "y_ft": number }
            }
        ],
            "totalDimensions": {
        "width_ft": number,
            "height_ft": number
    }
}

Rules:
- Arrange rooms logically(kitchen near dining, bedrooms together)
    - Ensure rooms don't overlap
        - Keep realistic dimensions(bedroom: 10 - 15ft, living: 15 - 20ft, kitchen: 10 - 12ft)
            - Position rooms on a grid starting at(0, 0)`;

        const fullPrompt = `${systemPrompt} \n\nUser request: ${prompt} \n\nGenerate floor plan JSON: `;

        try {
            logger.info(`Calling local Ollama API for prompt: ${prompt} `);

            const response = await fetch(this.apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: this.model,
                    prompt: fullPrompt,
                    stream: false,
                    options: {
                        temperature: 0.7,
                        num_predict: 1500,
                    },
                }),
            });

            if (!response.ok) {
                const errorText = await response.text();
                logger.error(`Ollama API error: ${response.status} - ${errorText} `);
                throw new Error(`Ollama API failed: ${response.statusText} `);
            }

            const result = await response.json();
            logger.info('Ollama API response received');

            // Extract JSON from Ollama response
            let generatedText = result.response || '';

            // Debug: Log the raw response
            logger.info('Ollama raw response (first 500 chars):', generatedText.substring(0, 500));

            // Parse JSON from the generated text
            const floorPlan = this.extractJSON(generatedText);

            // Validate the floor plan
            this.validateFloorPlan(floorPlan);

            logger.info(`Successfully generated floor plan with ${floorPlan.rooms.length} rooms`);
            return floorPlan;

        } catch (error) {
            logger.error('Floor plan generation failed:', error);

            // Fallback to a default layout if LLM fails
            if (error.message.includes('API') || error.message.includes('key')) {
                throw error; // Re-throw API errors
            }

            // Return a sensible default for parsing errors
            logger.warn('Using fallback floor plan due to parsing error');
            return this.getFallbackFloorPlan(prompt);
        }
    }

    /**
     * Extract JSON from LLM response (handles markdown code blocks, etc.)
     */
    extractJSON(text) {
        // Remove markdown code blocks if present
        text = text.replace(/```json\n ? /g, '').replace(/```\n?/g, '');

        // Find JSON object in text
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error('No JSON found in response');
        }

        try {
            return JSON.parse(jsonMatch[0]);
        } catch (error) {
            throw new Error(`Failed to parse JSON: ${error.message} `);
        }
    }

    /**
     * Validate floor plan structure
     */
    validateFloorPlan(plan) {
        if (!plan.rooms || !Array.isArray(plan.rooms) || plan.rooms.length === 0) {
            throw new Error('Invalid floor plan: must have at least one room');
        }

        if (!plan.totalDimensions || !plan.totalDimensions.width_ft || !plan.totalDimensions.height_ft) {
            throw new Error('Invalid floor plan: missing totalDimensions');
        }

        // Validate each room
        plan.rooms.forEach((room, index) => {
            if (!room.id || !room.type || !room.dimensions || !room.position) {
                throw new Error(`Invalid room at index ${index}: missing required fields`);
            }
        });

        // Ensure connections exist (even if empty)
        if (!plan.connections) {
            plan.connections = [];
        }
    }

    /**
     * Fallback floor plan when LLM fails to generate valid JSON
     */
    getFallbackFloorPlan(prompt) {
        logger.info('Generating fallback floor plan');

        // Simple 2BHK layout
        return {
            rooms: [
                {
                    id: 'living_room_1',
                    type: 'living_room',
                    dimensions: { width_ft: 16, height_ft: 20 },
                    position: { x_ft: 0, y_ft: 0 }
                },
                {
                    id: 'bedroom_1',
                    type: 'bedroom',
                    dimensions: { width_ft: 12, height_ft: 14 },
                    position: { x_ft: 16, y_ft: 0 }
                },
                {
                    id: 'bedroom_2',
                    type: 'bedroom',
                    dimensions: { width_ft: 12, height_ft: 14 },
                    position: { x_ft: 16, y_ft: 14 }
                },
                {
                    id: 'kitchen_1',
                    type: 'kitchen',
                    dimensions: { width_ft: 10, height_ft: 12 },
                    position: { x_ft: 0, y_ft: 20 }
                },
                {
                    id: 'bathroom_1',
                    type: 'bathroom',
                    dimensions: { width_ft: 8, height_ft: 8 },
                    position: { x_ft: 10, y_ft: 20 }
                }
            ],
            connections: [
                {
                    from: 'living_room_1',
                    to: 'bedroom_1',
                    type: 'door',
                    position: { x_ft: 16, y_ft: 7 }
                },
                {
                    from: 'bedroom_1',
                    to: 'bedroom_2',
                    type: 'door',
                    position: { x_ft: 22, y_ft: 14 }
                },
                {
                    from: 'living_room_1',
                    to: 'kitchen_1',
                    type: 'door',
                    position: { x_ft: 5, y_ft: 20 }
                }
            ],
            totalDimensions: {
                width_ft: 28,
                height_ft: 32
            }
        };
    }
}

export const huggingFaceService = new HuggingFaceService();
export default huggingFaceService;
