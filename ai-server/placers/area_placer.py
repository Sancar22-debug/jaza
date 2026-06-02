from typing import List
from placers.base_placer import BasePlacer

class AreaPlacer(BasePlacer):
    """Fills or covers an area with the correct asset/material system."""
    def place(self, item: dict, scene_context: dict) -> List[dict]:
        return []
