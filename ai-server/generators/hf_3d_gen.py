"""
HuggingFace Text-to-3D Generator
=================================
Routes complex asset requests (pools, statues, houses, furniture)
to public HuggingFace Gradio spaces for true generative 3D.

Fallbacks to procedural generation if HF is unavailable.
"""

import os
import time
import uuid
import logging
from pathlib import Path
from typing import Optional

logger = logging.getLogger("jaza-ai")

OUTPUT_DIR = Path(__file__).parent.parent / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)

# Known public spaces — we try them in order.
# Note: Space availability changes; we handle failures gracefully.
HF_SPACES = [
    "JeffreyXiang/TRELLIS",         # TRELLIS (if public)
    "Tencent/Hunyuan3D-2.1",        # Hunyuan3D-2.1 (latest)
    "Tencent/Hunyuan3D-2",          # Hunyuan3D-2 Mini
    "stabilityai/stable-fast-3d",   # Stable Fast 3D
]

_gradio_client = None
_current_space: Optional[str] = None


def _get_client():
    """Lazy-load the Gradio client, trying spaces until one works."""
    global _gradio_client, _current_space
    if _gradio_client is not None:
        return _gradio_client, _current_space

    try:
        from gradio_client import Client
    except ImportError:
        logger.warning("gradio_client not installed. Run: pip install gradio_client")
        return None, None

    for space in HF_SPACES:
        try:
            logger.info("🔌 Trying HF space: %s", space)
            client = Client(space, verbose=False)
            _gradio_client = client
            _current_space = space
            logger.info("✅ Connected to HF space: %s", space)
            return client, space
        except Exception as e:
            logger.warning("⚠️  Could not connect to %s: %s", space, e)
            continue

    logger.error("❌ No HuggingFace space available. Text-to-3D will fall back to procedural.")
    return None, None


def _discover_endpoints(client) -> list[str]:
    """Inspect the Gradio client to find available API endpoint names."""
    endpoints: list[str] = []
    try:
        # view_api(print_info=False) returns an ApiInfo dict on newer gradio_client
        api_info = client.view_api(print_info=False)
        if isinstance(api_info, dict):
            # Typical structure: {"named_endpoints": {"/endpoint_name": ...}, ...}
            named = api_info.get("named_endpoints", {})
            if isinstance(named, dict):
                endpoints.extend(named.keys())
            # Also check unnamed_endpoints
            unnamed = api_info.get("unnamed_endpoints", {})
            if isinstance(unnamed, dict):
                endpoints.extend(unnamed.keys())
    except Exception as e:
        logger.debug("view_api() inspection failed: %s", e)

    # Fallback: inspect client.endpoints attribute directly
    if not endpoints:
        try:
            if hasattr(client, "endpoints") and client.endpoints:
                for ep in client.endpoints:
                    if hasattr(ep, "api_name") and ep.api_name:
                        endpoints.append(ep.api_name)
        except Exception as e:
            logger.debug("client.endpoints inspection failed: %s", e)

    logger.info("🔍 Discovered %d endpoints: %s", len(endpoints), endpoints)
    return endpoints


def reset_client() -> None:
    """Reset the cached Gradio client so the next call retries different spaces."""
    global _gradio_client, _current_space
    logger.info("🔄 Resetting HF Gradio client (was: %s)", _current_space)
    _gradio_client = None
    _current_space = None


def generate_hf_3d(
    prompt: str,
    seed: int = 42,
    timeout: float = 120.0,
) -> Optional[str]:
    """
    Generate a 3D model from a text prompt using a HuggingFace Gradio space.

    Returns the local filename (saved in /outputs) or None on failure.
    """
    client, space = _get_client()
    if client is None:
        return None

    filename = f"hf3d_{uuid.uuid4().hex[:8]}.glb"
    filepath = OUTPUT_DIR / filename

    try:
        logger.info("🎨 HF generation: '%s' via %s", prompt[:80], space)
        start = time.time()

        # Space-specific API adaptation
        if "Hunyuan3D" in space:
            result = _call_hunyuan(client, prompt, seed, timeout)
        elif "TRELLIS" in space:
            result = _call_trellis(client, prompt, seed, timeout)
        elif "stable-fast" in space:
            result = _call_stable_fast_3d(client, prompt, seed, timeout)
        else:
            result = _call_generic(client, prompt, seed, timeout)

        if result is None:
            logger.warning("⚠️  HF generation returned no result")
            return None

        # result may be a file path, bytes, or a dict with a file path
        file_path_in_result = _resolve_file_path(result)
        if file_path_in_result is None:
            logger.warning("⚠️  Could not resolve file path from HF result: %s", type(result))
            return None

        # Copy/rename to our outputs dir
        import shutil
        shutil.copy(file_path_in_result, filepath)

        elapsed = time.time() - start
        logger.info("✅ HF 3D generated in %.1fs: %s", elapsed, filename)
        return filename

    except Exception as e:
        logger.error("❌ HF generation failed: %s", e)
        return None


_STANDARD_SUFFIX = (
    "game-ready 3d asset, clean topology, quad-friendly geometry, "
    "physically based rendering, production quality"
)


def generate_modular_asset(
    prompt: str,
    asset_type: str = "segment",
    seed: int = 42,
) -> Optional[str]:
    """
    Generate a modular 3D asset with the standard Jaza quality suffix appended.

    Args:
        prompt: Description of the asset to generate.
        asset_type: Logical asset category (e.g. 'segment', 'prop', 'building').
        seed: RNG seed for reproducibility.

    Returns:
        The output filename (in /outputs) or None on failure.
    """
    full_prompt = f"{prompt.rstrip(', ')}, {_STANDARD_SUFFIX}"
    logger.info("🧩 Generating modular %s asset: '%s'", asset_type, full_prompt[:100])

    result = generate_hf_3d(prompt=full_prompt, seed=seed)
    if result is None:
        logger.warning("⚠️  Text-to-3D generation failed for: %s", prompt)
        return None

    return result


def _call_hunyuan(client, prompt: str, seed: int, timeout: float):
    """Hunyuan3D-2 API with dynamic endpoint discovery."""
    preferred = ["/shape_generation", "/generation_all", "/generation", "/generate", "/predict", "/run"]
    discovered = _discover_endpoints(client)

    tried: set[str] = set()
    ordered: list[str] = []
    for ep in preferred + discovered:
        if ep not in tried:
            ordered.append(ep)
            tried.add(ep)

    last_error: Optional[Exception] = None
    for api_name in ordered:
        # 1. Try with kwargs (caption)
        try:
            logger.info("🔌 Hunyuan: trying endpoint %s (kwargs caption)", api_name)
            result = client.predict(
                caption=prompt,
                steps=30,
                guidance_scale=5.0,
                seed=seed,
                api_name=api_name,
            )
            return result
        except Exception as e:
            last_error = e
            
        # 2. Try with kwargs (prompt)
        try:
            logger.info("🔌 Hunyuan: trying endpoint %s (kwargs prompt)", api_name)
            result = client.predict(
                prompt=prompt,
                steps=30,
                guidance_scale=5.0,
                seed=seed,
                api_name=api_name,
            )
            return result
        except Exception as e:
            last_error = e

        # 3. Try positional prompt-only
        try:
            logger.info("🔌 Hunyuan: trying endpoint %s (prompt-only)", api_name)
            result = client.predict(prompt, api_name=api_name)
            return result
        except Exception as e:
            last_error = e

    raise RuntimeError(f"All Hunyuan endpoints exhausted: {last_error}") from last_error


def _call_trellis(client, prompt: str, seed: int, timeout: float):
    """TRELLIS typical API."""
    try:
        result = client.predict(
            prompt,
            seed,
            api_name="/generate",
        )
        return result
    except Exception as e1:
        logger.debug("TRELLIS /generate failed: %s", e1)
        try:
            result = client.predict(prompt, api_name="/predict")
            return result
        except Exception as e2:
            logger.debug("TRELLIS /predict failed: %s", e2)
            raise


def _call_stable_fast_3d(client, prompt: str, seed: int, timeout: float):
    """Stable Fast 3D typical API."""
    try:
        result = client.predict(
            prompt,
            seed,
            api_name="/generate",
        )
        return result
    except Exception as e:
        logger.debug("Stable Fast 3D failed: %s", e)
        raise


def _call_generic(client, prompt: str, seed: int, timeout: float):
    """Generic fallback: try /predict with just the prompt."""
    try:
        result = client.predict(prompt, api_name="/predict")
        return result
    except Exception:
        try:
            result = client.predict(prompt, seed, api_name="/predict")
            return result
        except Exception:
            raise


def _resolve_file_path(result) -> Optional[str]:
    """Extract a local file path from various Gradio result types."""
    if result is None:
        return None

    # Direct string path
    if isinstance(result, str) and os.path.isfile(result):
        return result

    # Tuple/list — Gradio often returns (file_path,)
    if isinstance(result, (list, tuple)) and len(result) > 0:
        first = result[0]
        if isinstance(first, str) and os.path.isfile(first):
            return first
        # Could be a gradio FileData object
        if hasattr(first, "path"):
            return first.path

    # Dict with 'path' or 'file' key
    if isinstance(result, dict):
        for key in ("path", "file", "filename", "name"):
            if key in result:
                val = result[key]
                if isinstance(val, str) and os.path.isfile(val):
                    return val

    # Single gradio FileData-like object
    if hasattr(result, "path"):
        return result.path
    if hasattr(result, "name"):
        return result.name

    return None
