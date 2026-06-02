"""
Fence Generator — Professional-grade 3D fences
===============================================
Generates various fence styles as GLB models:
- Wooden picket fence
- Metal railing
- Stone/brick wall
- Hedge (green wall)
- Glass panel fence
- Chain link fence

All fences are generated as segments that tile seamlessly.
"""

import numpy as np
import trimesh
from typing import Literal
import uuid
from pathlib import Path

FenceStyle = Literal[
    "wooden_picket", "metal_railing", "stone_wall",
    "hedge", "glass_panel", "chain_link", "iron_ornamental"
]

OUTPUT_DIR = Path(__file__).parent.parent / "outputs"


def _create_post(height: float, width: float, depth: float, color: list[int]) -> trimesh.Trimesh:
    """Create a single fence post"""
    post = trimesh.creation.box(extents=[width, height, depth])
    post.apply_translation([0, height / 2, 0])
    post.visual.vertex_colors = np.tile(color, (len(post.vertices), 1))
    return post


def _create_rail(length: float, height_y: float, thickness: float, color: list[int]) -> trimesh.Trimesh:
    """Create a horizontal rail"""
    rail = trimesh.creation.box(extents=[length, thickness, thickness])
    rail.apply_translation([length / 2, height_y, 0])
    rail.visual.vertex_colors = np.tile(color, (len(rail.vertices), 1))
    return rail


def _create_picket(height: float, width: float, depth: float, y_offset: float, color: list[int]) -> trimesh.Trimesh:
    """Create a single picket with pointed top"""
    # Main body
    body = trimesh.creation.box(extents=[width, height, depth])
    body.apply_translation([0, y_offset + height / 2, 0])

    # Pointed top (pyramid)
    tip_h = width * 0.8
    tip = trimesh.creation.cone(radius=width * 0.7, height=tip_h, sections=4)
    tip.apply_translation([0, y_offset + height + tip_h / 2, 0])

    mesh = trimesh.util.concatenate([body, tip])
    mesh.visual.vertex_colors = np.tile(color, (len(mesh.vertices), 1))
    return mesh


def generate_wooden_picket(length: float = 10.0, height: float = 1.2) -> trimesh.Trimesh:
    """Classic wooden picket fence"""
    parts = []
    post_color = [101, 67, 33, 255]  # Dark wood
    picket_color = [180, 140, 100, 255]  # Light wood
    rail_color = [140, 100, 60, 255]  # Medium wood

    spacing = 2.5  # Post spacing
    num_sections = max(1, int(length / spacing))
    actual_length = num_sections * spacing

    # Posts
    for i in range(num_sections + 1):
        x = i * spacing
        post = _create_post(height * 1.1, 0.12, 0.12, post_color)
        post.apply_translation([x, 0, 0])
        parts.append(post)

    # Top and bottom rails
    for i in range(num_sections):
        x = i * spacing
        top_rail = _create_rail(spacing, height * 0.85, 0.06, rail_color)
        top_rail.apply_translation([x, 0, 0])
        parts.append(top_rail)

        bottom_rail = _create_rail(spacing, height * 0.2, 0.06, rail_color)
        bottom_rail.apply_translation([x, 0, 0])
        parts.append(bottom_rail)

    # Pickets
    picket_spacing = 0.12
    num_pickets = int(actual_length / picket_spacing)
    for i in range(num_pickets):
        x = i * picket_spacing + 0.06
        if x > actual_length:
            break
        picket = _create_picket(height * 0.7, 0.06, 0.02, height * 0.15, picket_color)
        picket.apply_translation([x, 0, 0])
        parts.append(picket)

    fence = trimesh.util.concatenate(parts)
    # Center the fence
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


def generate_metal_railing(length: float = 10.0, height: float = 1.0) -> trimesh.Trimesh:
    """Modern metal railing fence"""
    parts = []
    post_color = [50, 50, 55, 255]  # Dark metal
    rail_color = [80, 80, 90, 255]  # Metal
    bar_color = [65, 65, 75, 255]  # Bars

    spacing = 2.0
    num_sections = max(1, int(length / spacing))
    actual_length = num_sections * spacing

    # Posts (thicker, square)
    for i in range(num_sections + 1):
        x = i * spacing
        post = _create_post(height, 0.08, 0.08, post_color)
        post.apply_translation([x, 0, 0])
        parts.append(post)

        # Post cap (sphere)
        cap = trimesh.creation.icosphere(radius=0.06, subdivisions=2)
        cap.apply_translation([x, height + 0.03, 0])
        cap.visual.vertex_colors = np.tile(post_color, (len(cap.vertices), 1))
        parts.append(cap)

    # Top rail (round)
    for i in range(num_sections):
        x = i * spacing
        rail = trimesh.creation.cylinder(radius=0.025, height=spacing, sections=12)
        rail.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 0, 1]))
        rail.apply_translation([x + spacing / 2, height, 0])
        rail.visual.vertex_colors = np.tile(rail_color, (len(rail.vertices), 1))
        parts.append(rail)

    # Vertical bars
    bar_spacing = 0.1
    for i in range(int(actual_length / bar_spacing)):
        x = i * bar_spacing + 0.05
        if x > actual_length:
            break
        bar = trimesh.creation.cylinder(radius=0.012, height=height * 0.85, sections=8)
        bar.apply_translation([x, height * 0.5, 0])
        bar.visual.vertex_colors = np.tile(bar_color, (len(bar.vertices), 1))
        parts.append(bar)

    fence = trimesh.util.concatenate(parts)
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


def generate_stone_wall(length: float = 10.0, height: float = 1.5) -> trimesh.Trimesh:
    """Stone/brick wall"""
    parts = []

    # Column posts at intervals
    column_spacing = 3.0
    num_columns = max(2, int(length / column_spacing) + 1)
    actual_length = (num_columns - 1) * column_spacing

    for i in range(num_columns):
        x = i * column_spacing
        column_color = [160, 155, 145, 255]  # Light stone
        column = trimesh.creation.box(extents=[0.35, height * 1.15, 0.35])
        column.apply_translation([x, height * 1.15 / 2, 0])
        column.visual.vertex_colors = np.tile(column_color, (len(column.vertices), 1))
        parts.append(column)

        # Column cap
        cap = trimesh.creation.box(extents=[0.45, 0.08, 0.45])
        cap.apply_translation([x, height * 1.15 + 0.04, 0])
        cap.visual.vertex_colors = np.tile([180, 175, 165, 255], (len(cap.vertices), 1))
        parts.append(cap)

    # Wall panels between columns
    for i in range(num_columns - 1):
        x = i * column_spacing + column_spacing / 2
        wall_w = column_spacing - 0.35
        wall_color = [140, 130, 115, 255]  # Stone color

        # Main wall body
        wall = trimesh.creation.box(extents=[wall_w, height, 0.2])
        wall.apply_translation([x, height / 2, 0])
        wall.visual.vertex_colors = np.tile(wall_color, (len(wall.vertices), 1))
        parts.append(wall)

        # Horizontal mortar lines for brick look
        for row in range(int(height / 0.15)):
            y = row * 0.15 + 0.075
            if y > height:
                break
            line = trimesh.creation.box(extents=[wall_w + 0.01, 0.01, 0.22])
            line.apply_translation([x, y, 0])
            mortar_color = [120, 115, 105, 255]
            line.visual.vertex_colors = np.tile(mortar_color, (len(line.vertices), 1))
            parts.append(line)

    fence = trimesh.util.concatenate(parts)
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


def generate_glass_panel(length: float = 10.0, height: float = 1.2) -> trimesh.Trimesh:
    """Modern glass panel fence"""
    parts = []

    spacing = 1.5
    num_sections = max(1, int(length / spacing))
    actual_length = num_sections * spacing

    # Metal posts
    post_color = [90, 95, 100, 255]
    for i in range(num_sections + 1):
        x = i * spacing
        post = _create_post(height, 0.05, 0.05, post_color)
        post.apply_translation([x, 0, 0])
        parts.append(post)

    # Glass panels (semi-transparent look via light color)
    glass_color = [180, 210, 230, 100]  # Light blue, semi-transparent
    for i in range(num_sections):
        x = i * spacing + spacing / 2
        panel = trimesh.creation.box(extents=[spacing - 0.06, height * 0.9, 0.012])
        panel.apply_translation([x, height * 0.5, 0])
        panel.visual.vertex_colors = np.tile(glass_color, (len(panel.vertices), 1))
        parts.append(panel)

    # Top rail
    for i in range(num_sections):
        x = i * spacing
        rail = _create_rail(spacing, height, 0.035, [100, 105, 110, 255])
        rail.apply_translation([x, 0, 0])
        parts.append(rail)

    fence = trimesh.util.concatenate(parts)
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


def generate_hedge(length: float = 10.0, height: float = 1.8) -> trimesh.Trimesh:
    """Natural hedge fence (green wall)"""
    parts = []

    # Main hedge body — slightly irregular shape
    num_segments = max(2, int(length / 0.5))
    actual_length = num_segments * 0.5

    for i in range(num_segments):
        x = i * 0.5 + 0.25
        # Slight height variation for natural look
        h_var = height * (0.95 + np.random.random() * 0.1)
        w_var = 0.6 + np.random.random() * 0.1

        block = trimesh.creation.box(extents=[0.52, h_var, w_var])
        block.apply_translation([x, h_var / 2, 0])

        # Green color with slight variation
        g = int(80 + np.random.random() * 40)
        green_color = [30 + np.random.randint(0, 20), g, 20 + np.random.randint(0, 15), 255]
        block.visual.vertex_colors = np.tile(green_color, (len(block.vertices), 1))
        parts.append(block)

    # Trunk/base (brown)
    trunk = trimesh.creation.box(extents=[actual_length, 0.15, 0.15])
    trunk.apply_translation([actual_length / 2, 0.075, 0])
    trunk.visual.vertex_colors = np.tile([80, 55, 30, 255], (len(trunk.vertices), 1))
    parts.append(trunk)

    fence = trimesh.util.concatenate(parts)
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


def generate_iron_ornamental(length: float = 10.0, height: float = 1.5) -> trimesh.Trimesh:
    """Ornamental iron fence with decorative elements"""
    parts = []
    iron_color = [35, 35, 40, 255]  # Dark iron
    gold_color = [180, 150, 50, 255]  # Gold accent

    spacing = 2.5
    num_sections = max(1, int(length / spacing))
    actual_length = num_sections * spacing

    # Main posts with decorative caps
    for i in range(num_sections + 1):
        x = i * spacing
        # Post body
        post = _create_post(height, 0.1, 0.1, iron_color)
        post.apply_translation([x, 0, 0])
        parts.append(post)

        # Decorative sphere on top
        sphere = trimesh.creation.icosphere(radius=0.08, subdivisions=2)
        sphere.apply_translation([x, height + 0.08, 0])
        sphere.visual.vertex_colors = np.tile(gold_color, (len(sphere.vertices), 1))
        parts.append(sphere)

    # Top and bottom rails
    for i in range(num_sections):
        x = i * spacing
        for rail_h in [height * 0.95, height * 0.1]:
            rail = _create_rail(spacing, rail_h, 0.04, iron_color)
            rail.apply_translation([x, 0, 0])
            parts.append(rail)

    # Vertical bars with spear tips
    bar_spacing = 0.12
    for i in range(int(actual_length / bar_spacing)):
        x = i * bar_spacing + 0.06
        if x > actual_length:
            break

        # Bar body
        bar = trimesh.creation.cylinder(radius=0.015, height=height * 0.82, sections=8)
        bar.apply_translation([x, height * 0.52, 0])
        bar.visual.vertex_colors = np.tile(iron_color, (len(bar.vertices), 1))
        parts.append(bar)

        # Spear tip
        spear = trimesh.creation.cone(radius=0.025, height=0.08, sections=4)
        spear.apply_translation([x, height * 0.93 + 0.04, 0])
        spear.visual.vertex_colors = np.tile(gold_color, (len(spear.vertices), 1))
        parts.append(spear)

    fence = trimesh.util.concatenate(parts)
    fence.apply_translation([-actual_length / 2, 0, 0])
    return fence


# ── Master generator ──

GENERATORS = {
    "wooden_picket": generate_wooden_picket,
    "metal_railing": generate_metal_railing,
    "stone_wall": generate_stone_wall,
    "glass_panel": generate_glass_panel,
    "hedge": generate_hedge,
    "iron_ornamental": generate_iron_ornamental,
}


def generate_fence(
    style: FenceStyle = "wooden_picket",
    length: float = 10.0,
    height: float = 1.2,
) -> str:
    """Generate a fence and save as GLB. Returns filename."""
    gen_fn = GENERATORS.get(style, generate_wooden_picket)
    mesh = gen_fn(length=length, height=height)

    filename = f"fence_{style}_{uuid.uuid4().hex[:8]}.glb"
    filepath = OUTPUT_DIR / filename
    OUTPUT_DIR.mkdir(exist_ok=True)
    mesh.export(str(filepath), file_type="glb")
    return filename


def generate_perimeter_fence(
    boundary: list[list[float]],
    style: FenceStyle = "wooden_picket",
    height: float = 1.2,
) -> str:
    """Generate fence segments along a boundary polygon. Returns filename."""
    if len(boundary) < 3:
        return generate_fence(style=style, height=height)

    all_parts = []
    boundary = [np.array(p[:2]) for p in boundary]  # Ensure 2D
    boundary.append(boundary[0])  # Close the loop

    for i in range(len(boundary) - 1):
        p1 = boundary[i]
        p2 = boundary[i + 1]
        segment_vec = p2 - p1
        segment_length = float(np.linalg.norm(segment_vec))
        if segment_length < 0.1:
            continue

        # Generate fence segment
        gen_fn = GENERATORS.get(style, generate_wooden_picket)
        segment = gen_fn(length=segment_length, height=height)

        # Compute rotation angle
        angle = float(np.arctan2(segment_vec[1], segment_vec[0]))

        # Position at midpoint
        mid = (p1 + p2) / 2
        rotation = trimesh.transformations.rotation_matrix(angle, [0, 1, 0])
        segment.apply_transform(rotation)
        segment.apply_translation([mid[0], 0, mid[1]])

        all_parts.append(segment)

    if not all_parts:
        return generate_fence(style=style, height=height)

    full_fence = trimesh.util.concatenate(all_parts)
    bounds = full_fence.bounds
    center_x = float((bounds[0][0] + bounds[1][0]) / 2)
    center_z = float((bounds[0][2] + bounds[1][2]) / 2)
    min_y = float(bounds[0][1])
    # Recenter only in X/Z so the mesh origin stays at ground level instead of sinking below it.
    full_fence.apply_translation([-center_x, -min_y, -center_z])
    filename = f"perimeter_{style}_{uuid.uuid4().hex[:8]}.glb"
    filepath = OUTPUT_DIR / filename
    OUTPUT_DIR.mkdir(exist_ok=True)
    full_fence.export(str(filepath), file_type="glb")
    return filename
