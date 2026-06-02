from typing import List
from placers.base_placer import BasePlacer

class LinearPlacer(BasePlacer):
    """Places assets along a line, curve, or route."""
    def place(self, item: dict, scene_context: dict) -> List[dict]:
        # Minimal stub for now
        assets = self.asset_info.get("assets", {})
        model = assets.get("model")
        if not model: return []
        
        placement = item.get("placement", {})
        position = [placement.get("x", 0), placement.get("y", 0), placement.get("z", 0)]
        return [self._create_result(model, position, [0,0,0], [1,1,1], item.get("name", "Linear Asset"))]
