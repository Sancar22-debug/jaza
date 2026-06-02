from typing import List
from placers.base_placer import BasePlacer

class SingleAssetPlacer(BasePlacer):
    """Places a single hero object with correct scaling and clearance."""
    
    def place(self, item: dict, scene_context: dict) -> List[dict]:
        placement = item.get("placement", {})
        position = [placement.get("x", 0), placement.get("y", 0), placement.get("z", 0)]
        rotation_y = float(placement.get("rotation_y", 0))
        scale = placement.get("scale", [1, 1, 1])
        name = item.get("name", "Asset")
        
        assets = self.asset_info.get("assets", {})
        model = assets.get("model")
        
        if not model:
            # If the registry didn't define a 'model' asset explicitly, fallback
            return []
            
        result = self._create_result(
            filename=model,
            position=position,
            rotation=[0, rotation_y, 0],
            scale=scale,
            name=name
        )
        
        # Add registry metadata for frontend
        result["metadata"] = self.metadata
        return [result]
