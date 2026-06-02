from typing import Dict, Any, Optional

ASSET_REGISTRY: Dict[str, Dict[str, Any]] = {
    "fence": {
        "wooden_privacy": {
            "placement": "boundary",
            "assets": {
                "segment": "/assets/models/fences/wooden_privacy_segment.glb",
                "corner_post": "/assets/models/fences/wooden_privacy_corner_post.glb",
                "gate": "/assets/models/fences/wooden_privacy_gate.glb"
            },
            "quality": "production",
            "poly_quality": "high",
            "material_quality": "PBR",
            "metadata": {
                "width": 2.0,           # Real object width (segment length)
                "depth": 0.15,          # Real object depth (thickness)
                "height": 1.8,          # Real object height
                "pivot": "bottom_center",
                "front_direction": "+z",
                "snap_points": ["left", "right"],
                "collision_box": [2.0, 1.8, 0.15],
                "clearance_requirement": 0.5,
                "repeatable": True,
                "scalable": False,      # Usually shouldn't scale fences on X/Z, only repeat
                "recommended_placer": "BoundaryPlacer"
            }
        },
        "solid_wood_wall": {
            "placement": "boundary",
            "assets": {
                "segment": "/assets/models/fences/solid_wood_wall_segment.glb",
                "corner_post": "/assets/models/fences/solid_wood_wall_corner_post.glb"
            },
            "quality": "production",
            "poly_quality": "high",
            "material_quality": "PBR",
            "metadata": {
                "width": 2.5,
                "depth": 0.2,
                "height": 2.0,
                "pivot": "bottom_center",
                "front_direction": "+z",
                "snap_points": ["left", "right"],
                "collision_box": [2.5, 2.0, 0.2],
                "clearance_requirement": 0.5,
                "repeatable": True,
                "scalable": False,
                "recommended_placer": "BoundaryPlacer"
            }
        }
    },
    "tree": {
        "oak": {
            "placement": "single_or_cluster",
            "assets": {
                "model": "/assets/models/trees/oak_high_quality.glb"
            },
            "quality": "production",
            "poly_quality": "high",
            "material_quality": "PBR",
            "metadata": {
                "width": 4.0,
                "depth": 4.0,
                "height": 6.0,
                "pivot": "bottom_center",
                "front_direction": "any",
                "snap_points": [],
                "collision_box": [1.0, 6.0, 1.0], # Trunk collision
                "clearance_requirement": 2.0,
                "repeatable": False,
                "scalable": True,
                "scale_range": [0.8, 1.4],
                "recommended_placer": "ClusterPlacer"
            }
        }
    },
    "pool": {
        "modern_rectangular": {
            "placement": "single",
            "assets": {
                "model": "/assets/models/pools/modern_rectangular_pool.glb"
            },
            "quality": "production",
            "poly_quality": "high",
            "material_quality": "PBR",
            "metadata": {
                "width": 4.0,
                "depth": 8.0,
                "height": 0.1,
                "pivot": "center",
                "front_direction": "+z",
                "snap_points": ["edges"],
                "collision_box": [4.5, 0.5, 8.5],
                "clearance_requirement": 1.2,
                "repeatable": False,
                "scalable": True,
                "recommended_placer": "SingleAssetPlacer"
            }
        }
    },
    "lamp": {
        "garden_path_light": {
            "placement": "linear",
            "assets": {
                "model": "/assets/models/lighting/garden_path_light.glb"
            },
            "quality": "production",
            "poly_quality": "medium",
            "material_quality": "PBR",
            "metadata": {
                "width": 0.2,
                "depth": 0.2,
                "height": 0.6,
                "pivot": "bottom_center",
                "front_direction": "any",
                "snap_points": [],
                "collision_box": [0.2, 0.6, 0.2],
                "clearance_requirement": 0.2,
                "repeatable": True,
                "scalable": False,
                "spacing": 3.0,
                "recommended_placer": "LinearPlacer"
            }
        }
    },
    "cafe_set": {
        "outdoor_round_table": {
            "placement": "cluster",
            "assets": {
                "table": "/assets/models/furniture/outdoor_round_table.glb",
                "chair": "/assets/models/furniture/outdoor_chair.glb"
            },
            "quality": "production",
            "poly_quality": "high",
            "material_quality": "PBR",
            "metadata": {
                "width": 2.5,
                "depth": 2.5,
                "height": 1.0,
                "pivot": "center",
                "front_direction": "any",
                "snap_points": ["chair_slots"],
                "collision_box": [2.5, 1.0, 2.5],
                "clearance_requirement": 1.0,
                "repeatable": False,
                "scalable": False,
                "chair_count": 4,
                "recommended_placer": "ClusterPlacer"
            }
        }
    }
}

def get_asset_info(category: str, style: str) -> Optional[Dict[str, Any]]:
    """Retrieve asset information from the registry."""
    cat_data = ASSET_REGISTRY.get(category)
    if cat_data:
        # If style not found, try to find a default or return None
        return cat_data.get(style)
    return None
