"""
Garden & Landscaping Generator
================================
Generates high-quality garden elements as GLB:
- Flower beds with soil mounds and plants
- Tree varieties (oak, pine, palm, birch)
- Bushes and shrubs
- Decorative rocks/boulders
- Grass patches
- Planters and pots
"""

import numpy as np
import trimesh
from typing import Literal
import uuid
from pathlib import Path

from generators.fence_gen import generate_hedge

OUTPUT_DIR = Path(__file__).parent.parent / "outputs"

GardenElementType = Literal[
    "flower_bed", "tree_oak", "tree_pine", "tree_palm", "tree_stand",
    "bush", "shrub_cluster", "rock_cluster", "grass_patch", "planter", "hedge_row"
]


def _create_tree_trunk(height: float, radius: float, color: list[int]) -> trimesh.Trimesh:
    """Create a tapered tree trunk"""
    trunk = trimesh.creation.cone(
        radius=radius, height=height, sections=12,
        transform=trimesh.transformations.translation_matrix([0, height / 2, 0])
    )
    # Make it slightly tapered (wider at base)
    verts = trunk.vertices.copy()
    for i in range(len(verts)):
        y_factor = 1.0 - (verts[i, 1] / height) * 0.4  # Taper from 1.0 to 0.6
        verts[i, 0] *= y_factor
        verts[i, 2] *= y_factor
    trunk.vertices = verts
    trunk.visual.vertex_colors = np.tile(color, (len(trunk.vertices), 1))
    return trunk


def _create_foliage_sphere(radius: float, position: list[float], color: list[int]) -> trimesh.Trimesh:
    """Create a foliage cluster (sphere-ish)"""
    foliage = trimesh.creation.icosphere(radius=radius, subdivisions=2)

    # Add some randomness to vertices for organic look
    verts = foliage.vertices.copy()
    noise = np.random.normal(0, radius * 0.08, verts.shape)
    verts += noise
    foliage.vertices = verts

    foliage.apply_translation(position)
    foliage.visual.vertex_colors = np.tile(color, (len(foliage.vertices), 1))
    return foliage


def generate_tree_oak(height: float = 6.0) -> trimesh.Trimesh:
    """Generate a deciduous oak-style tree"""
    parts = []
    trunk_h = height * 0.4
    trunk_r = height * 0.05

    # Trunk
    trunk = _create_tree_trunk(trunk_h, trunk_r, [90, 60, 30, 255])
    parts.append(trunk)

    # Main canopy (multiple overlapping spheres)
    canopy_y = trunk_h + height * 0.2
    canopy_r = height * 0.25

    for dx, dz, r_mult, shade in [
        (0, 0, 1.0, 0),
        (-canopy_r * 0.5, 0, 0.7, 10),
        (canopy_r * 0.5, 0, 0.7, -5),
        (0, -canopy_r * 0.4, 0.65, 5),
        (0, canopy_r * 0.4, 0.65, -10),
        (0, 0, 0.6, 15),  # Top
    ]:
        g = 100 + shade + np.random.randint(-5, 5)
        color = [30 + np.random.randint(0, 15), g, 20 + np.random.randint(0, 10), 255]
        y_pos = canopy_y + (canopy_r * 0.3 if dx == 0 and dz == 0 and r_mult == 0.6 else 0)
        foliage = _create_foliage_sphere(
            canopy_r * r_mult,
            [dx, y_pos, dz],
            color
        )
        parts.append(foliage)

    tree = trimesh.util.concatenate(parts)
    return tree


def generate_tree_pine(height: float = 8.0) -> trimesh.Trimesh:
    """Generate a conifer/pine tree"""
    parts = []
    trunk_h = height * 0.3
    trunk_r = height * 0.03

    # Trunk
    trunk = _create_tree_trunk(trunk_h, trunk_r, [70, 45, 25, 255])
    parts.append(trunk)

    # Cone layers (3-4 layers of decreasing cones)
    num_layers = 4
    for i in range(num_layers):
        t = i / num_layers
        cone_h = height * 0.25 * (1 - t * 0.3)
        cone_r = height * 0.15 * (1 - t * 0.6)
        cone_y = trunk_h + i * (height * 0.17)

        cone = trimesh.creation.cone(radius=cone_r, height=cone_h, sections=8)
        cone.apply_translation([0, cone_y + cone_h / 2, 0])

        g = 60 + int(t * 30)
        color = [15 + np.random.randint(0, 10), g, 25 + np.random.randint(0, 10), 255]
        cone.visual.vertex_colors = np.tile(color, (len(cone.vertices), 1))
        parts.append(cone)

    tree = trimesh.util.concatenate(parts)
    return tree


def generate_tree_palm(height: float = 7.0) -> trimesh.Trimesh:
    """Generate a palm tree"""
    parts = []

    # Curved trunk (series of cylinders with slight offset)
    num_segments = 12
    trunk_color = [130, 100, 60, 255]
    prev_x, prev_z = 0.0, 0.0

    for i in range(num_segments):
        seg_h = height * 0.06
        y = i * seg_h
        # Slight curve
        curve_x = np.sin(i * 0.15) * 0.2
        curve_z = np.cos(i * 0.1) * 0.1

        seg_r = 0.15 * (1 - i / num_segments * 0.5)
        seg = trimesh.creation.cylinder(radius=seg_r, height=seg_h, sections=8)
        seg.apply_translation([curve_x, y + seg_h / 2, curve_z])

        color_var = [trunk_color[0] + np.random.randint(-10, 10),
                     trunk_color[1] + np.random.randint(-10, 10),
                     trunk_color[2] + np.random.randint(-5, 5), 255]
        seg.visual.vertex_colors = np.tile(color_var, (len(seg.vertices), 1))
        parts.append(seg)
        prev_x, prev_z = curve_x, curve_z

    # Palm fronds (elongated cones radiating outward)
    top_y = height * 0.72
    num_fronds = 8
    for i in range(num_fronds):
        angle = i * (2 * np.pi / num_fronds) + np.random.random() * 0.3
        frond_length = height * 0.3 + np.random.random() * 0.5
        droop = -0.3 - np.random.random() * 0.3  # Drooping angle

        frond = trimesh.creation.box(extents=[0.15, 0.02, frond_length])
        # Rotate to radiate outward and droop
        rot_y = trimesh.transformations.rotation_matrix(angle, [0, 1, 0])
        rot_x = trimesh.transformations.rotation_matrix(droop, [1, 0, 0])
        frond.apply_transform(rot_x)
        frond.apply_transform(rot_y)
        frond.apply_translation([prev_x, top_y, prev_z])

        g = 80 + np.random.randint(0, 40)
        frond.visual.vertex_colors = np.tile([30, g, 20, 255], (len(frond.vertices), 1))
        parts.append(frond)

    tree = trimesh.util.concatenate(parts)
    return tree


def generate_bush(size: float = 1.0) -> trimesh.Trimesh:
    """Generate a decorative bush/shrub"""
    parts = []
    num_clusters = 5 + int(np.random.random() * 3)

    for _ in range(num_clusters):
        r = size * (0.3 + np.random.random() * 0.3)
        x = (np.random.random() - 0.5) * size * 0.6
        y = r * 0.5 + np.random.random() * size * 0.2
        z = (np.random.random() - 0.5) * size * 0.6

        g = 70 + np.random.randint(0, 40)
        cluster = _create_foliage_sphere(r, [x, y, z], [25 + np.random.randint(0, 15), g, 20 + np.random.randint(0, 10), 255])
        parts.append(cluster)

    # Small trunk
    trunk = trimesh.creation.cylinder(radius=0.04, height=0.15, sections=6)
    trunk.apply_translation([0, 0.075, 0])
    trunk.visual.vertex_colors = np.tile([70, 45, 25, 255], (len(trunk.vertices), 1))
    parts.append(trunk)

    return trimesh.util.concatenate(parts)


def generate_shrub_cluster(count: int = 5, size: float = 2.0) -> trimesh.Trimesh:
    """Generate a cluster of multiple shrubs"""
    parts = []
    
    for _ in range(count):
        shrub_size = size * (0.5 + np.random.random() * 0.5)
        # Position around center
        x = (np.random.random() - 0.5) * size * 1.5
        z = (np.random.random() - 0.5) * size * 1.5
        
        shrub = generate_bush(shrub_size)
        shrub.apply_translation([x, 0, z])
        parts.append(shrub)
        
    return trimesh.util.concatenate(parts)


def generate_tree_stand(count: int = 3, radius: float = 3.0) -> trimesh.Trimesh:
    """Generate a stand of multiple trees"""
    parts = []
    
    for _ in range(count):
        height = 5.0 + np.random.random() * 3.0
        # Position within radius
        angle = np.random.random() * np.pi * 2
        r = np.random.random() * radius
        x = np.cos(angle) * r
        z = np.sin(angle) * r
        
        tree_type = np.random.choice([generate_tree_oak, generate_tree_pine])
        tree = tree_type(height)
        
        # Add slight random rotation
        rot_y = trimesh.transformations.rotation_matrix(np.random.random() * np.pi * 2, [0, 1, 0])
        tree.apply_transform(rot_y)
        tree.apply_translation([x, 0, z])
        parts.append(tree)
        
    return trimesh.util.concatenate(parts)


def generate_flower_bed(width: float = 3.0, depth: float = 1.5) -> trimesh.Trimesh:
    """Generate a raised flower bed with soil and flowers"""
    parts = []

    # Raised bed border (wooden planks)
    border_h = 0.25
    border_color = [120, 80, 40, 255]

    for side in [
        ([width / 2, border_h / 2, 0], [0.08, border_h, depth]),
        ([-width / 2, border_h / 2, 0], [0.08, border_h, depth]),
        ([0, border_h / 2, depth / 2], [width, border_h, 0.08]),
        ([0, border_h / 2, -depth / 2], [width, border_h, 0.08]),
    ]:
        pos, extents = side
        plank = trimesh.creation.box(extents=extents)
        plank.apply_translation(pos)
        plank.visual.vertex_colors = np.tile(border_color, (len(plank.vertices), 1))
        parts.append(plank)

    # Soil (slightly mounded)
    soil = trimesh.creation.box(extents=[width - 0.1, 0.2, depth - 0.1])
    soil.apply_translation([0, 0.15, 0])
    # Mound the soil slightly
    verts = soil.vertices.copy()
    for i in range(len(verts)):
        if verts[i, 1] > 0.2:
            dist_from_center = np.sqrt(verts[i, 0] ** 2 + verts[i, 2] ** 2)
            max_dist = np.sqrt((width / 2) ** 2 + (depth / 2) ** 2)
            verts[i, 1] += 0.05 * (1 - dist_from_center / max_dist)
    soil.vertices = verts
    soil.visual.vertex_colors = np.tile([80, 55, 30, 255], (len(soil.vertices), 1))
    parts.append(soil)

    # Flowers (small colored spheres on stalks)
    flower_colors = [
        [220, 50, 50, 255],    # Red
        [255, 180, 50, 255],   # Yellow
        [200, 100, 200, 255],  # Purple
        [255, 150, 180, 255],  # Pink
        [255, 255, 100, 255],  # Light yellow
        [100, 150, 255, 255],  # Blue
    ]

    num_flowers = int(width * depth * 4)
    for _ in range(num_flowers):
        fx = (np.random.random() - 0.5) * (width - 0.3)
        fz = (np.random.random() - 0.5) * (depth - 0.3)
        fh = 0.25 + np.random.random() * 0.2

        # Stem
        stem = trimesh.creation.cylinder(radius=0.01, height=fh, sections=4)
        stem.apply_translation([fx, 0.25 + fh / 2, fz])
        stem.visual.vertex_colors = np.tile([40, 90, 30, 255], (len(stem.vertices), 1))
        parts.append(stem)

        # Flower head
        color = flower_colors[np.random.randint(0, len(flower_colors))]
        flower = trimesh.creation.icosphere(radius=0.04 + np.random.random() * 0.02, subdivisions=1)
        flower.apply_translation([fx, 0.25 + fh + 0.03, fz])
        flower.visual.vertex_colors = np.tile(color, (len(flower.vertices), 1))
        parts.append(flower)

    return trimesh.util.concatenate(parts)


def generate_rock_cluster(count: int = 5, max_size: float = 0.8) -> trimesh.Trimesh:
    """Generate a cluster of decorative rocks/boulders"""
    parts = []

    for _ in range(count):
        size = max_size * (0.3 + np.random.random() * 0.7)
        rock = trimesh.creation.icosphere(radius=size / 2, subdivisions=2)

        # Deform for natural look
        verts = rock.vertices.copy()
        noise = np.random.normal(0, size * 0.12, verts.shape)
        verts += noise
        # Squash vertically slightly
        verts[:, 1] *= 0.7
        rock.vertices = verts

        # Random position in cluster
        x = (np.random.random() - 0.5) * max_size * 1.5
        z = (np.random.random() - 0.5) * max_size * 1.5
        rock.apply_translation([x, size * 0.25, z])

        # Gray color with variation
        g = 100 + np.random.randint(0, 50)
        rock.visual.vertex_colors = np.tile([g - 10, g, g + 5, 255], (len(rock.vertices), 1))
        parts.append(rock)

    return trimesh.util.concatenate(parts)


def generate_grass_patch(width: float = 5.0, depth: float = 5.0) -> trimesh.Trimesh:
    """Generate a grass patch (flat plane with grass blades)"""
    parts = []
    
    # Base dirt/grass plane
    base = trimesh.creation.box(extents=[width, 0.05, depth])
    base.apply_translation([0, 0.025, 0])
    base.visual.vertex_colors = np.tile([40, 80, 30, 255], (len(base.vertices), 1))
    parts.append(base)
    
    # Grass blades (simple vertical planes or cylinders)
    num_blades = int(width * depth * 20)  # Density
    for _ in range(num_blades):
        gx = (np.random.random() - 0.5) * width
        gz = (np.random.random() - 0.5) * depth
        gh = 0.05 + np.random.random() * 0.1
        
        # A simple thick blade
        blade = trimesh.creation.box(extents=[0.02, gh, 0.02])
        blade.apply_translation([gx, 0.05 + gh / 2, gz])
        
        # Tilt blade slightly
        tilt_x = (np.random.random() - 0.5) * 0.3
        tilt_z = (np.random.random() - 0.5) * 0.3
        rot_x = trimesh.transformations.rotation_matrix(tilt_x, [1, 0, 0])
        rot_z = trimesh.transformations.rotation_matrix(tilt_z, [0, 0, 1])
        # Need to translate back to origin to rotate, but since it's already translated, 
        # it's better to just translate after. Wait, we can apply rotation first.
        # Actually, simpler:
        
        blade = trimesh.creation.box(extents=[0.02, gh, 0.02])
        blade.apply_transform(rot_x)
        blade.apply_transform(rot_z)
        blade.apply_translation([gx, 0.05 + gh/2, gz])
        
        g = 100 + np.random.randint(0, 50)
        blade.visual.vertex_colors = np.tile([50, g, 40, 255], (len(blade.vertices), 1))
        parts.append(blade)

    return trimesh.util.concatenate(parts)


def generate_planter(height: float = 0.6, radius: float = 0.4) -> trimesh.Trimesh:
    """Generate a decorative planter pot with a small plant"""
    parts = []

    # Pot (tapered cylinder)
    pot = trimesh.creation.cone(radius=radius, height=height, sections=16)
    pot.apply_translation([0, height / 2, 0])

    # Taper it (wider at top)
    verts = pot.vertices.copy()
    for i in range(len(verts)):
        t = verts[i, 1] / height
        scale = 0.7 + t * 0.3
        verts[i, 0] *= scale
        verts[i, 2] *= scale
    pot.vertices = verts
    pot.visual.vertex_colors = np.tile([160, 100, 60, 255], (len(pot.vertices), 1))
    parts.append(pot)

    # Soil top
    soil = trimesh.creation.cylinder(radius=radius * 0.85, height=0.04, sections=16)
    soil.apply_translation([0, height - 0.02, 0])
    soil.visual.vertex_colors = np.tile([70, 50, 25, 255], (len(soil.vertices), 1))
    parts.append(soil)

    # Small plant
    for _ in range(3):
        plant_h = 0.3 + np.random.random() * 0.3
        dx = (np.random.random() - 0.5) * radius * 0.5
        dz = (np.random.random() - 0.5) * radius * 0.5
        g = 80 + np.random.randint(0, 30)
        leaf = _create_foliage_sphere(
            0.12 + np.random.random() * 0.08,
            [dx, height + plant_h, dz],
            [25, g, 20, 255]
        )
        parts.append(leaf)

    return trimesh.util.concatenate(parts)


# ── Master generator ──

GENERATORS = {
    "flower_bed": lambda **kw: generate_flower_bed(
        width=kw.get("width", 3.0), depth=kw.get("depth", 1.5)
    ),
    "tree_oak": lambda **kw: generate_tree_oak(height=kw.get("height", 6.0)),
    "tree_pine": lambda **kw: generate_tree_pine(height=kw.get("height", 8.0)),
    "tree_palm": lambda **kw: generate_tree_palm(height=kw.get("height", 7.0)),
    "bush": lambda **kw: generate_bush(size=kw.get("size", 1.0)),
    "rock_cluster": lambda **kw: generate_rock_cluster(
        count=kw.get("count", 5), max_size=kw.get("max_size", 0.8)
    ),
    "grass_patch": lambda **kw: generate_grass_patch(
        width=kw.get("width", 5.0), depth=kw.get("depth", 5.0)
    ),
    "planter": lambda **kw: generate_planter(
        height=kw.get("height", 0.6), radius=kw.get("radius", 0.4)
    ),
    "hedge_row": lambda **kw: generate_hedge(
        length=kw.get("length", 4.0), height=kw.get("height", 1.2)
    ),
    "shrub_cluster": lambda **kw: generate_shrub_cluster(
        count=kw.get("count", 5), size=kw.get("size", 2.0)
    ),
    "tree_stand": lambda **kw: generate_tree_stand(
        count=kw.get("count", 3), radius=kw.get("radius", 3.0)
    ),
}


def generate_garden_element(element_type: str, **kwargs) -> str:
    """Generate a garden element and save as GLB. Returns filename."""
    gen_fn = GENERATORS.get(element_type)
    if not gen_fn:
        raise ValueError(f"Unknown garden element: {element_type}. Available: {list(GENERATORS.keys())}")

    mesh = gen_fn(**kwargs)

    filename = f"garden_{element_type}_{uuid.uuid4().hex[:8]}.glb"
    filepath = OUTPUT_DIR / filename
    OUTPUT_DIR.mkdir(exist_ok=True)
    mesh.export(str(filepath), file_type="glb")
    return filename
