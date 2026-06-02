"""
Generated Asset Cache for Jaza.

Stores AI-generated 3D models so they can be reused without re-generating.
Cache entries mirror the format returned by asset_registry.get_asset_info()
so placers can consume cached assets transparently.
"""

import json
import os
import uuid
import logging
import threading
from typing import Optional, Dict, Any
from datetime import datetime, timezone

logger = logging.getLogger("jaza-ai")

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_AI_SERVER_DIR = os.path.dirname(_THIS_DIR)

GENERATED_ASSETS_DIR = os.path.join(_AI_SERVER_DIR, "generated-assets")
_CACHE_FILE = os.path.join(_THIS_DIR, ".generated_cache.json")

# Ensure the generated-assets directory exists on import
os.makedirs(GENERATED_ASSETS_DIR, exist_ok=True)

# ---------------------------------------------------------------------------
# Thread safety
# ---------------------------------------------------------------------------
_cache_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _load_cache() -> dict:
    """Load the cache from disk. Returns an empty dict on first run or corruption."""
    if not os.path.exists(_CACHE_FILE):
        return {}
    try:
        with open(_CACHE_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            logger.warning("Cache file had unexpected root type, resetting.")
            return {}
        return data
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("Failed to read cache file, starting fresh: %s", exc)
        return {}


def _save_cache(cache: dict) -> None:
    """Atomically persist the cache dict to disk."""
    tmp_path = _CACHE_FILE + ".tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8") as fh:
            json.dump(cache, fh, indent=2, ensure_ascii=False)
        os.replace(tmp_path, _CACHE_FILE)
    except OSError as exc:
        logger.error("Failed to write cache file: %s", exc)
        # Clean up partial write
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def lookup_cached_asset(category: str, style: str) -> Optional[dict]:
    """Look up a cached generated asset by *category* and *style*.

    Returns the cache entry dict (with ``assets``, ``metadata``, ``quality``,
    ``placement`` keys plus extra tracking fields) or ``None`` if nothing is
    cached for the requested combination.

    The returned dict can be fed directly to the placer pipeline — its shape
    matches what ``asset_registry.get_asset_info()`` returns, with additional
    provenance fields.
    """
    with _cache_lock:
        cache = _load_cache()

    cat_data = cache.get(category)
    if not cat_data or not isinstance(cat_data, dict):
        return None

    entry = cat_data.get(style)
    if not entry or not isinstance(entry, dict):
        return None

    return entry


def get_cached_asset_info_for_placer(category: str, style: str) -> Optional[Dict[str, Any]]:
    """Return cached asset data in **exactly** the same format as
    ``asset_registry.get_asset_info()`` so placers can use it transparently.

    Keys returned (mirrors registry schema):
        - ``placement``   — e.g. ``"boundary"``, ``"single"``, …
        - ``assets``      — dict of role → model path
        - ``quality``     — ``"production"`` / ``"generated"``
        - ``poly_quality``
        - ``material_quality``
        - ``metadata``    — dimensions, pivot, collision, etc.
    """
    entry = lookup_cached_asset(category, style)
    if entry is None:
        return None

    # Build a clean placer-compatible dict (strip provenance fields)
    placer_info: Dict[str, Any] = {
        "placement": entry.get("placement", "single"),
        "assets": entry.get("assets", {}),
        "quality": entry.get("quality", "generated"),
        "poly_quality": entry.get("poly_quality", "medium"),
        "material_quality": entry.get("material_quality", "PBR"),
        "metadata": entry.get("metadata", {}),
    }
    return placer_info


def save_generated_asset(
    category: str,
    style: str,
    asset_type: str,
    model_path: str,
    prompt: str,
    provider: str,
    metadata: dict,
) -> str:
    """Save a newly generated asset into the cache and return its ``asset_id``.

    Parameters
    ----------
    category:
        Top-level category key (e.g. ``"fence"``, ``"tree"``).
    style:
        Style variant key (e.g. ``"modern_stone_wall"``).
    asset_type:
        One of ``"segment"``, ``"corner_post"``, ``"gate"``, ``"model"``,
        ``"table"``, ``"chair"``, etc.  For non-boundary objects the
        conventional type is ``"model"``.
    model_path:
        Filesystem path (or URL) to the generated ``.glb`` file.
    prompt:
        The original generation prompt used to create the asset.
    provider:
        Generation backend (e.g. ``"hunyuan3d"``, ``"trellis"``,
        ``"stable-fast-3d"``).
    metadata:
        Dict of dimensional / placer metadata.  Should include at minimum
        ``width``, ``depth``, ``height``.  Any extra keys are preserved.

    Returns
    -------
    str
        The generated ``asset_id`` (UUID4 hex string).
    """
    asset_id = uuid.uuid4().hex

    # Derive placement type from metadata or sensible defaults
    placement_type = metadata.pop("placement_type", None) or metadata.get(
        "recommended_placer", "single"
    )
    # Normalise shorthand placer names → placement values
    _placer_to_placement = {
        "BoundaryPlacer": "boundary",
        "SingleAssetPlacer": "single",
        "ClusterPlacer": "single_or_cluster",
        "LinearPlacer": "linear",
    }
    placement = _placer_to_placement.get(placement_type, placement_type)

    now = datetime.now(timezone.utc).isoformat()

    # Build the entry in the same shape as ASSET_REGISTRY values
    entry: Dict[str, Any] = {
        "placement": placement,
        "assets": {},
        "quality": "generated",
        "poly_quality": metadata.pop("poly_quality", "medium"),
        "material_quality": metadata.pop("material_quality", "PBR"),
        "metadata": {
            "width": metadata.get("width", 1.0),
            "depth": metadata.get("depth", 1.0),
            "height": metadata.get("height", 1.0),
            "pivot": metadata.get("pivot", "bottom_center"),
            "front_direction": metadata.get("front_direction", "any"),
            "snap_points": metadata.get("snap_points", []),
            "collision_box": metadata.get("collision_box", [
                metadata.get("width", 1.0),
                metadata.get("height", 1.0),
                metadata.get("depth", 1.0),
            ]),
            "clearance_requirement": metadata.get("clearance_requirement", 0.5),
            "repeatable": metadata.get("repeatable", False),
            "scalable": metadata.get("scalable", True),
            "recommended_placer": metadata.get("recommended_placer", "SingleAssetPlacer"),
        },
        # --- provenance / tracking (extra to registry format) ---
        "asset_id": asset_id,
        "category": category,
        "style": style,
        "source": "generated",
        "provider": provider,
        "original_prompt": prompt,
        "created_at": now,
        "production_ready": metadata.get("production_ready", False),
        "validated": metadata.get("validated", False),
        "reusable": metadata.get("reusable", True),
    }

    # Propagate optional extra metadata keys (e.g. scale_range, spacing, chair_count)
    for key in ("scale_range", "spacing", "chair_count"):
        if key in metadata:
            entry["metadata"][key] = metadata[key]

    # Set asset path under the correct role
    if placement == "boundary":
        # Boundary objects expect segment/corner_post roles
        entry["assets"][asset_type] = model_path
    else:
        entry["assets"][asset_type] = model_path

    # Persist ---------------------------------------------------------
    with _cache_lock:
        cache = _load_cache()
        if category not in cache:
            cache[category] = {}

        if style in cache[category] and placement == "boundary":
            # Merge new asset type into existing boundary entry (e.g. add
            # corner_post to an entry that already has a segment).
            existing = cache[category][style]
            existing["assets"][asset_type] = model_path
            # Update tracking timestamps
            existing["created_at"] = now
            existing["asset_id"] = asset_id
        else:
            cache[category][style] = entry

        _save_cache(cache)

    logger.info(
        "Cached generated asset: category=%s style=%s type=%s id=%s",
        category, style, asset_type, asset_id,
    )
    return asset_id
