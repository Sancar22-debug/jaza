"""
Path & Hardscape Generator
===========================
Generates paths, driveways, patios, and hardscape elements:
- Stone path
- Brick path
- Gravel path
- Concrete walkway
- Wooden deck
- Patio area
- Driveway
- Stepping stones
"""

import numpy as np
import trimesh
from typing import Literal
import uuid
from pathlib import Path

OUTPUT_DIR = Path(__file__).parent.parent / "outputs"

PathStyle = Literal[
    "stone_path", "brick_path", "gravel_path",
    "concrete_walkway", "wooden_deck", "patio", "stepping_stones"
]


def generate_stone_path(length: float = 8.0, width: float = 1.2) -> trimesh.Trimesh:
    """Natural stone path with irregular stones"""
    parts = []

    # Base/gravel layer
    base = trimesh.creation.box(extents=[width, 0.03, length])
    base.apply_translation([0, 0.015, 0])
    base.visual.vertex_colors = np.tile([150, 140, 130, 255], (len(base.vertices), 1))
    parts.append(base)

    # Irregular stone tiles
    num_stones = int(length * width * 2.5)
    for _ in range(num_stones):
        stone_w = 0.25 + np.random.random() * 0.2
        stone_d = 0.2 + np.random.random() * 0.15
        stone_h = 0.03 + np.random.random() * 0.02

        stone = trimesh.creation.box(extents=[stone_w, stone_h, stone_d])

        x = (np.random.random() - 0.5) * (width - stone_w)
        z = (np.random.random() - 0.5) * (length - stone_d)
        # Slight rotation for natural feel
        angle = (np.random.random() - 0.5) * 0.3
        rot = trimesh.transformations.rotation_matrix(angle, [0, 1, 0])
        stone.apply_transform(rot)
        stone.apply_translation([x, 0.03 + stone_h / 2, z])

        g = 140 + np.random.randint(-20, 20)
        stone.visual.vertex_colors = np.tile([g - 5, g, g + 5, 255], (len(stone.vertices), 1))
        parts.append(stone)

    return trimesh.util.concatenate(parts)


def generate_brick_path(length: float = 8.0, width: float = 1.2) -> trimesh.Trimesh:
    """Brick pattern path"""
    parts = []

    brick_w = 0.2
    brick_d = 0.1
    brick_h = 0.04
    gap = 0.01

    # Base
    base = trimesh.creation.box(extents=[width, 0.02, length])
    base.apply_translation([0, 0.01, 0])
    base.visual.vertex_colors = np.tile([130, 120, 110, 255], (len(base.vertices), 1))
    parts.append(base)

    # Herringbone pattern
    rows = int(length / (brick_d + gap))
    cols = int(width / (brick_w + gap))

    for row in range(rows):
        for col in range(cols):
            x = (col - cols / 2) * (brick_w + gap)
            z = (row - rows / 2) * (brick_d + gap)

            brick = trimesh.creation.box(extents=[brick_w, brick_h, brick_d])
            brick.apply_translation([x, 0.02 + brick_h / 2, z])

            # Brick color variation
            r = 160 + np.random.randint(-20, 20)
            g = 80 + np.random.randint(-15, 15)
            b = 60 + np.random.randint(-10, 10)
            brick.visual.vertex_colors = np.tile([r, g, b, 255], (len(brick.vertices), 1))
            parts.append(brick)

    return trimesh.util.concatenate(parts)


def generate_concrete_walkway(length: float = 8.0, width: float = 1.5) -> trimesh.Trimesh:
    """Clean concrete walkway with expansion joints"""
    parts = []

    # Concrete slab sections
    section_length = 1.5
    num_sections = max(1, int(length / section_length))

    for i in range(num_sections):
        z = (i - num_sections / 2 + 0.5) * section_length

        slab = trimesh.creation.box(extents=[width, 0.08, section_length - 0.02])
        slab.apply_translation([0, 0.04, z])

        g = 185 + np.random.randint(-5, 5)
        slab.visual.vertex_colors = np.tile([g, g, g - 3, 255], (len(slab.vertices), 1))
        parts.append(slab)

    return trimesh.util.concatenate(parts)


def generate_wooden_deck(width: float = 4.0, depth: float = 3.0) -> trimesh.Trimesh:
    """Wooden deck platform"""
    parts = []

    plank_w = 0.12
    plank_gap = 0.01
    deck_h = 0.3  # Raised deck

    # Support beams
    beam_color = [80, 55, 30, 255]
    for x in [-width * 0.4, 0, width * 0.4]:
        beam = trimesh.creation.box(extents=[0.1, deck_h, depth])
        beam.apply_translation([x, deck_h / 2, 0])
        beam.visual.vertex_colors = np.tile(beam_color, (len(beam.vertices), 1))
        parts.append(beam)

    # Deck planks
    num_planks = int(depth / (plank_w + plank_gap))
    for i in range(num_planks):
        z = (i - num_planks / 2 + 0.5) * (plank_w + plank_gap)
        plank = trimesh.creation.box(extents=[width, 0.025, plank_w])
        plank.apply_translation([0, deck_h + 0.0125, z])

        # Wood color variation
        r = 150 + np.random.randint(-15, 15)
        g = 110 + np.random.randint(-10, 10)
        plank.visual.vertex_colors = np.tile([r, g, 60, 255], (len(plank.vertices), 1))
        parts.append(plank)

    return trimesh.util.concatenate(parts)


def generate_stepping_stones(length: float = 6.0, count: int = 6) -> trimesh.Trimesh:
    """Natural stepping stones path"""
    parts = []

    spacing = length / count
    for i in range(count):
        z = (i - count / 2 + 0.5) * spacing
        x_offset = (np.random.random() - 0.5) * 0.15

        # Irregular stone shape (deformed cylinder)
        radius = 0.2 + np.random.random() * 0.1
        stone = trimesh.creation.cylinder(radius=radius, height=0.04, sections=8)

        # Deform for natural shape
        verts = stone.vertices.copy()
        for j in range(len(verts)):
            noise = np.random.normal(0, radius * 0.1)
            if abs(verts[j, 1]) < 0.019:  # Only deform top/bottom faces
                verts[j, 0] += noise * 0.5
                verts[j, 2] += noise * 0.5
        stone.vertices = verts

        stone.apply_translation([x_offset, 0.02, z])

        g = 150 + np.random.randint(-20, 20)
        stone.visual.vertex_colors = np.tile([g - 5, g, g + 3, 255], (len(stone.vertices), 1))
        parts.append(stone)

    return trimesh.util.concatenate(parts)


def generate_patio(width: float = 5.0, depth: float = 4.0) -> trimesh.Trimesh:
    """Paved patio area"""
    parts = []

    tile_size = 0.5
    gap = 0.01
    tile_h = 0.05

    cols = int(width / (tile_size + gap))
    rows = int(depth / (tile_size + gap))

    for row in range(rows):
        for col in range(cols):
            x = (col - cols / 2 + 0.5) * (tile_size + gap)
            z = (row - rows / 2 + 0.5) * (tile_size + gap)

            tile = trimesh.creation.box(extents=[tile_size, tile_h, tile_size])
            tile.apply_translation([x, tile_h / 2, z])

            # Alternating subtle color for checkerboard
            if (row + col) % 2 == 0:
                g = 170 + np.random.randint(-5, 5)
            else:
                g = 160 + np.random.randint(-5, 5)
            tile.visual.vertex_colors = np.tile([g, g - 3, g - 8, 255], (len(tile.vertices), 1))
            parts.append(tile)

    return trimesh.util.concatenate(parts)


# ── Master generator ──

GENERATORS = {
    "stone_path": lambda **kw: generate_stone_path(
        length=kw.get("length", 8.0), width=kw.get("width", 1.2)
    ),
    "brick_path": lambda **kw: generate_brick_path(
        length=kw.get("length", 8.0), width=kw.get("width", 1.2)
    ),
    "concrete_walkway": lambda **kw: generate_concrete_walkway(
        length=kw.get("length", 8.0), width=kw.get("width", 1.5)
    ),
    "wooden_deck": lambda **kw: generate_wooden_deck(
        width=kw.get("width", 4.0), depth=kw.get("depth", 3.0)
    ),
    "stepping_stones": lambda **kw: generate_stepping_stones(
        length=kw.get("length", 6.0), count=kw.get("count", 6)
    ),
    "patio": lambda **kw: generate_patio(
        width=kw.get("width", 5.0), depth=kw.get("depth", 4.0)
    ),
}


def generate_path_element(path_type: str, **kwargs) -> str:
    """Generate a path element and save as GLB. Returns filename."""
    gen_fn = GENERATORS.get(path_type)
    if not gen_fn:
        raise ValueError(f"Unknown path type: {path_type}. Available: {list(GENERATORS.keys())}")

    mesh = gen_fn(**kwargs)

    filename = f"path_{path_type}_{uuid.uuid4().hex[:8]}.glb"
    filepath = OUTPUT_DIR / filename
    OUTPUT_DIR.mkdir(exist_ok=True)
    mesh.export(str(filepath), file_type="glb")
    return filename
