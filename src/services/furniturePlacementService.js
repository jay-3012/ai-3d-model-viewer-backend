import { logger } from '../utils/logger.js';

/**
 * Furniture Placement Service - Smart furniture positioning based on room type
 */
class FurniturePlacementService {
    /**
     * Determine furniture placement for all rooms
     */
    getFurniturePlacements(floorPlan) {
        const placements = [];

        floorPlan.rooms.forEach(room => {
            const roomPlacements = this.getPlacementsForRoom(room);
            placements.push(...roomPlacements);
        });

        logger.info(`Generated ${placements.length} furniture placements`);
        return placements;
    }

    /**
     * Get furniture placements for a specific room
     */
    getPlacementsForRoom(room) {
        const placements = [];
        const { type, dimensions, position } = room;

        // Calculate room center and corners
        const centerX = position.x_ft + dimensions.width_ft / 2;
        const centerZ = position.y_ft + dimensions.height_ft / 2;

        const left = position.x_ft + 2;
        const right = position.x_ft + dimensions.width_ft - 2;
        const top = position.y_ft + 2;
        const bottom = position.y_ft + dimensions.height_ft - 2;

        switch (type) {
            case 'living_room':
                // Sofa against the longest wall
                if (dimensions.width_ft >= dimensions.height_ft) {
                    placements.push({
                        furnitureType: 'sofa',
                        position: { x: centerX, y: 0, z: bottom - 1 },
                        rotation: { x: 0, y: 0, z: 0 },
                        scale: { x: 1, y: 1, z: 1 }
                    });
                } else {
                    placements.push({
                        furnitureType: 'sofa',
                        position: { x: right - 1, y: 0, z: centerZ },
                        rotation: { x: 0, y: Math.PI / 2, z: 0 },
                        scale: { x: 1, y: 1, z: 1 }
                    });
                }
                break;

            case 'bedroom':
                // Place cupboard in corner
                placements.push({
                    furnitureType: 'cupboard',
                    position: { x: left + 1, y: 0, z: top + 1 },
                    rotation: { x: 0, y: 0, z: 0 },
                    scale: { x: 0.8, y: 0.8, z: 0.8 }
                });

                // Small chair if room is large enough
                if (dimensions.width_ft > 12 && dimensions.height_ft > 12) {
                    placements.push({
                        furnitureType: 'chair',
                        position: { x: right - 2, y: 0, z: bottom - 2 },
                        rotation: { x: 0, y: Math.PI / 4, z: 0 },
                        scale: { x: 0.6, y: 0.6, z: 0.6 }
                    });
                }
                break;

            case 'office':
                // Desk near corner
                placements.push({
                    furnitureType: 'desk',
                    position: { x: left + 2, y: 0, z: top + 2 },
                    rotation: { x: 0, y: 0, z: 0 },
                    scale: { x: 0.7, y: 0.7, z: 0.7 }
                });

                // Chair at desk
                placements.push({
                    furnitureType: 'chair',
                    position: { x: left + 2, y: 0, z: top + 4 },
                    rotation: { x: 0, y: Math.PI, z: 0 },
                    scale: { x: 0.6, y: 0.6, z: 0.6 }
                });
                break;

            case 'dining_room':
                // Chair in center (can represent dining set)
                placements.push({
                    furnitureType: 'chair',
                    position: { x: centerX, y: 0, z: centerZ },
                    rotation: { x: 0, y: 0, z: 0 },
                    scale: { x: 0.7, y: 0.7, z: 0.7 }
                });
                break;

            case 'kitchen':
                // Cupboard for storage
                if (dimensions.width_ft > 8) {
                    placements.push({
                        furnitureType: 'cupboard',
                        position: { x: left + 1, y: 0, z: centerZ },
                        rotation: { x: 0, y: Math.PI / 2, z: 0 },
                        scale: { x: 0.6, y: 0.6, z: 0.6 }
                    });
                }
                break;

            // No furniture for bathrooms and balconies by default
            case 'bathroom':
            case 'balcony':
                break;

            default:
                logger.warn(`Unknown room type: ${type}`);
        }

        return placements;
    }

    /**
     * Validate placement within room bounds
     */
    validatePlacement(placement, room) {
        const { position } = placement;
        const { position: roomPos, dimensions } = room;

        const inBounds =
            position.x >= roomPos.x_ft &&
            position.x <= roomPos.x_ft + dimensions.width_ft &&
            position.z >= roomPos.y_ft &&
            position.z <= roomPos.y_ft + dimensions.height_ft;

        return inBounds;
    }
}

export const furniturePlacementService = new FurniturePlacementService();
export default furniturePlacementService;
