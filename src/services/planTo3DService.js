import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';

/**
 * 3D Model Builder - Converts floor plan JSON to 3D GLB
 */
class PlanTo3DService {
    constructor() {
        this.wallHeight = 10; // feet
        this.wallThickness = 0.5; // feet
        this.doorWidth = 3; // feet
        this.doorHeight = 7; // feet
    }

    /**
     * Generate 3D GLB model from floor plan
     */
    async generateModel(floorPlan, outputPath) {
        try {
            logger.info('Generating 3D model from floor plan');

            const scene = new THREE.Scene();

            // Add lighting for better visualization
            const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
            scene.add(ambientLight);

            const directionalLight = new THREE.DirectionalLight(0xffffff, 0.4);
            directionalLight.position.set(10, 20, 10);
            scene.add(directionalLight);

            // Generate floor
            this.createFloor(scene, floorPlan);

            // Generate walls for each room
            floorPlan.rooms.forEach(room => {
                this.createRoom(scene, room);
            });

            // Create door openings
            if (floorPlan.connections) {
                // Doors are already accounted for in wall generation
                // This is just for visualization markers
                floorPlan.connections.forEach(conn => {
                    if (conn.type === 'door') {
                        this.createDoorMarker(scene, conn);
                    }
                });
            }

            // Export to GLB
            await this.exportGLB(scene, outputPath);

            logger.info(`3D model saved to: ${outputPath}`);
            return outputPath;

        } catch (error) {
            logger.error('3D model generation failed:', error);
            throw error;
        }
    }

    /**
     * Create floor mesh
     */
    createFloor(scene, floorPlan) {
        const { totalDimensions } = floorPlan;

        const geometry = new THREE.PlaneGeometry(
            totalDimensions.width_ft,
            totalDimensions.height_ft
        );

        const material = new THREE.MeshStandardMaterial({
            color: 0xf0f0f0,
            side: THREE.DoubleSide,
            roughness: 0.8,
            metalness: 0.2
        });

        const floor = new THREE.Mesh(geometry, material);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(
            totalDimensions.width_ft / 2,
            0,
            totalDimensions.height_ft / 2
        );
        floor.receiveShadow = true;

        scene.add(floor);
    }

    /**
     * Create walls for a room
     */
    createRoom(scene, room) {
        const { position, dimensions } = room;
        const x = position.x_ft;
        const z = position.y_ft; // Y in 2D becomes Z in 3D
        const width = dimensions.width_ft;
        const depth = dimensions.height_ft;

        const wallMaterial = new THREE.MeshStandardMaterial({
            color: 0xe0e0e0,
            roughness: 0.9,
            metalness: 0.1
        });

        // Front wall (along X axis)
        this.createWall(
            scene,
            x + width / 2,
            z,
            width,
            this.wallThickness,
            0,
            wallMaterial
        );

        // Back wall
        this.createWall(
            scene,
            x + width / 2,
            z + depth,
            width,
            this.wallThickness,
            0,
            wallMaterial
        );

        // Left wall (along Z axis)
        this.createWall(
            scene,
            x,
            z + depth / 2,
            this.wallThickness,
            depth,
            0,
            wallMaterial
        );

        // Right wall
        this.createWall(
            scene,
            x + width,
            z + depth / 2,
            this.wallThickness,
            depth,
            0,
            wallMaterial
        );
    }

    /**
     * Create a single wall
     */
    createWall(scene, x, z, width, depth, rotation, material) {
        const geometry = new THREE.BoxGeometry(width, this.wallHeight, depth);
        const wall = new THREE.Mesh(geometry, material);

        wall.position.set(x, this.wallHeight / 2, z);
        wall.rotation.y = rotation;
        wall.castShadow = true;
        wall.receiveShadow = true;

        scene.add(wall);
    }

    /**
     * Create door marker (visual indicator)
     */
    createDoorMarker(scene, connection) {
        const { position } = connection;

        const geometry = new THREE.BoxGeometry(
            this.doorWidth,
            this.doorHeight,
            0.2
        );

        const material = new THREE.MeshStandardMaterial({
            color: 0x8B4513,
            roughness: 0.7,
            metalness: 0.3
        });

        const door = new THREE.Mesh(geometry, material);
        door.position.set(
            position.x_ft,
            this.doorHeight / 2,
            position.y_ft
        );

        scene.add(door);
    }

    /**
     * Export scene to GLB file
     */
    async exportGLB(scene, outputPath) {
        return new Promise((resolve, reject) => {
            const exporter = new GLTFExporter();

            exporter.parse(
                scene,
                (gltf) => {
                    // Ensure directory exists
                    const dir = path.dirname(outputPath);
                    if (!fs.existsSync(dir)) {
                        fs.mkdirSync(dir, { recursive: true });
                    }

                    // Write GLB file
                    const buffer = Buffer.from(gltf);
                    fs.writeFileSync(outputPath, buffer);
                    resolve(outputPath);
                },
                (error) => {
                    reject(error);
                },
                { binary: true }
            );
        });
    }
}

export const planTo3DService = new PlanTo3DService();
export default planTo3DService;
