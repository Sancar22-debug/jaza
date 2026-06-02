import math
import numpy as np
from typing import List
from placers.base_placer import BasePlacer

class BoundaryPlacer(BasePlacer):
    """Places modular assets along a boundary, handling corners and rotation."""
    
    def place(self, item: dict, scene_context: dict) -> List[dict]:
        params = item.get("params", {})
        boundary_value = params.get("boundary")
        
        # We need the terrain boundary
        terrain_list = scene_context.get("terrain", [])
        if not terrain_list:
            return []
            
        terrain = terrain_list[0]
        raw_boundary = terrain.get("absolute_boundary_points")
        
        if not raw_boundary or len(raw_boundary) < 3:
            return []
            
        boundary = [[float(p[0]), float(p[1])] for p in raw_boundary]
        
        # Inset boundary by 0.6m to ensure the fence stays inside the land
        inset_amount = 0.6
        boundary = self._inset_boundary(boundary, inset_amount)
        if not boundary:
            return []
            
        assets = self.asset_info.get("assets", {})
        segment_model = assets.get("segment")
        corner_model = assets.get("corner_post")
        
        if not segment_model:
            return []
            
        segment_length = self.metadata.get("width", 2.0)
        
        results = []
        boundary = [np.array(p[:2]) for p in boundary]
        boundary.append(boundary[0])  # Close loop
        
        for i in range(len(boundary) - 1):
            p1 = boundary[i]
            p2 = boundary[i + 1]
            segment_vec = p2 - p1
            dist = float(np.linalg.norm(segment_vec))
            
            if dist < 0.1:
                continue
                
            angle = float(np.arctan2(segment_vec[1], segment_vec[0]))
            
            # Place corner post
            if corner_model:
                results.append(self._create_result(
                    filename=corner_model,
                    position=[float(p1[0]), 0, float(p1[1])],
                    rotation=[0, -angle, 0],  # Y rotation in radians
                    scale=[1, 1, 1],
                    name=item.get("name", "Corner Post")
                ))
            
            # Place segments along the line
            num_segments = int(math.ceil(dist / segment_length))
            if num_segments == 0:
                continue
                
            # Distribute segments evenly (scale them slightly on X if scalable, otherwise overlap or clip)
            actual_segment_length = dist / num_segments
            scalable = self.metadata.get("scalable", False)
            scale_x = actual_segment_length / segment_length if scalable else 1.0
            
            dir_vec = segment_vec / dist
            
            for j in range(num_segments):
                # Midpoint of the segment
                mid_dist = (j + 0.5) * actual_segment_length
                mid = p1 + dir_vec * mid_dist
                
                results.append(self._create_result(
                    filename=segment_model,
                    position=[float(mid[0]), 0, float(mid[1])],
                    rotation=[0, -angle, 0],
                    scale=[scale_x, 1, 1],
                    name=item.get("name", "Fence Segment")
                ))
                
        return results

    def _inset_boundary(self, points: List[List[float]], amount: float) -> List[List[float]]:
        try:
            from shapely.geometry import Polygon
            poly = Polygon(points)
            inset_poly = poly.buffer(-amount)
            if inset_poly.is_empty:
                return points
            if inset_poly.geom_type == 'MultiPolygon':
                return list(max(inset_poly.geoms, key=lambda p: p.area).exterior.coords)
            return list(inset_poly.exterior.coords)
        except ImportError:
            # Fallback if shapely is not available
            return points
