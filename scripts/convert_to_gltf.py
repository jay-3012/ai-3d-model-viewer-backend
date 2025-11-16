#!/usr/bin/env python3
"""
Blender script to convert various 3D formats to GLTF/GLB
Usage: blender --background --python convert_to_gltf.py -- input.fbx output.glb
"""

import sys
import bpy
import os

def cleanup_scene():
    """Remove all default objects from the scene"""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()

def import_file(filepath):
    """Import file based on extension"""
    ext = os.path.splitext(filepath)[1].lower()
    
    try:
        if ext == '.fbx':
            bpy.ops.import_scene.fbx(filepath=filepath)
        elif ext == '.obj':
            bpy.ops.import_scene.obj(filepath=filepath)
        elif ext == '.dae':
            bpy.ops.wm.collada_import(filepath=filepath)
        elif ext == '.stl':
            bpy.ops.import_mesh.stl(filepath=filepath)
        elif ext == '.ply':
            bpy.ops.import_mesh.ply(filepath=filepath)
        elif ext == '.x3d':
            bpy.ops.import_scene.x3d(filepath=filepath)
        else:
            raise ValueError(f"Unsupported format: {ext}")
        
        print(f"Successfully imported: {filepath}")
        return True
    except Exception as e:
        print(f"Import failed: {str(e)}", file=sys.stderr)
        return False

def optimize_scene():
    """Apply basic optimizations to the scene"""
    try:
        # Select all mesh objects
        bpy.ops.object.select_all(action='DESELECT')
        for obj in bpy.data.objects:
            if obj.type == 'MESH':
                obj.select_set(True)
        
        # Apply transforms
        if bpy.context.selected_objects:
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        
        print("Scene optimized")
    except Exception as e:
        print(f"Optimization warning: {str(e)}", file=sys.stderr)

def export_gltf(output_path):
    """Export scene to GLTF/GLB format"""
    try:
        bpy.ops.export_scene.gltf(
            filepath=output_path,
            export_format='GLB',
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            # export_colors=True,
            export_apply=True
        )
        print(f"Successfully exported: {output_path}")
        return True
    except Exception as e:
        print(f"Export failed: {str(e)}", file=sys.stderr)
        return False

def main():
    """Main conversion function"""
    # Parse command line arguments
    argv = sys.argv
    if '--' not in argv:
        print("Usage: blender --background --python convert_to_gltf.py -- input output")
        sys.exit(1)
    
    args = argv[argv.index('--') + 1:]
    
    if len(args) < 2:
        print("Error: Missing input or output file path")
        sys.exit(1)
    
    input_path = args[0]
    output_path = args[1]
    
    # Validate input file exists
    if not os.path.exists(input_path):
        print(f"Error: Input file not found: {input_path}")
        sys.exit(1)
    
    # Start fresh
    cleanup_scene()
    
    # Import the file
    if not import_file(input_path):
        sys.exit(2)
    
    # Optimize
    optimize_scene()
    
    # Export
    if not export_gltf(output_path):
        sys.exit(3)
    
    print("Conversion completed successfully")
    sys.exit(0)

if __name__ == "__main__":
    main()