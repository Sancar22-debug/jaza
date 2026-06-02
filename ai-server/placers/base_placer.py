from typing import Dict, Any, List

class BasePlacer:
    """Base class for all modular placement engines."""
    
    def __init__(self, asset_info: Dict[str, Any]):
        self.asset_info = asset_info
        self.metadata = asset_info.get("metadata", {})
        self.quality = asset_info.get("quality", "fallback")
        
    def place(self, item: dict, scene_context: dict) -> List[dict]:
        """
        Place the asset(s) based on the input item from the generation queue and the scene context.
        Returns a list of placement results (elements to be added to the scene).
        """
        raise NotImplementedError("Subclasses must implement place()")
        
    def _create_result(self, filename: str, position: List[float], rotation: List[float], scale: List[float], name: str, params: dict = None) -> dict:
        """Create a standard result dictionary for a placed element."""
        res = {
            "generator": "asset_registry",
            "filename": filename,
            "position": position,
            "rotation": rotation,
            "scale": scale,
            "name": name,
            "asset_quality": self.quality,
            "production_ready": self.quality == "production",
            "is_fallback": self.quality == "fallback",
            "params": params or {}
        }
        return res
