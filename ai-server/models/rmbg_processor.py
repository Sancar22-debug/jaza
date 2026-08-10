"""
Jaza AI Server — RMBG-2.0 Background Removal Processor
========================================================
Removes the background from concept images using BRIA's RMBG-2.0 model
(``transformers`` image-segmentation pipeline).

Produces:
* An RGBA PNG with a fully transparent background (for 3D pipeline input).
* A secondary RGBA-over-white PNG for human-friendly display / thumbnails.

Usage::

    proc = RMBGProcessor()
    proc.load()
    cleaned = proc.remove_background("outputs/concepts/abc/concept_00.png")
    proc.unload()
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any

from PIL import Image

from config import OUTPUT_CLEANED_DIR, OUTPUT_THUMBNAILS_DIR

logger = logging.getLogger(__name__)


class RMBGProcessor:
    """Background-removal wrapper around the RMBG-2.0 segmentation model.

    Model lifecycle is managed by :class:`~models.model_manager.ModelManager`.
    """

    def __init__(self) -> None:
        self._pipe: Any | None = None

    # ── Lifecycle ───────────────────────────────────────────────────────

    def load(self) -> None:
        """Load RMBG-2.0 onto the GPU via ModelManager."""
        from models.model_manager import ModelManager

        mgr = ModelManager.get_instance()
        self._pipe = mgr.load_rmbg()
        logger.info("RMBGProcessor ready")

    def unload(self) -> None:
        """Release GPU memory held by the RMBG pipeline."""
        from models.model_manager import ModelManager

        ModelManager.get_instance().unload_current()
        self._pipe = None
        logger.info("RMBGProcessor unloaded")

    # ── Processing ──────────────────────────────────────────────────────

    def remove_background(self, image_path: str | Path) -> Path:
        """Remove the background from an image.

        Args:
            image_path: Path to the source image (any PIL-readable format).

        Returns:
            Path to the cleaned RGBA PNG with transparent background,
            saved under ``OUTPUT_CLEANED_DIR``.

        Side-effect:
            Also saves a white-background version under
            ``OUTPUT_THUMBNAILS_DIR`` for web display.

        Raises:
            RuntimeError: If the pipeline has not been loaded yet.
            FileNotFoundError: If *image_path* does not exist.
        """
        if self._pipe is None:
            raise RuntimeError(
                "RMBG pipeline not loaded. Call .load() first."
            )

        src = Path(image_path)
        if not src.exists():
            raise FileNotFoundError(f"Image not found: {src}")

        logger.info("🧹 Removing background from %s …", src.name)

        # Open source image and convert to RGB for the pipeline
        source_image = Image.open(src).convert("RGB")

        # Run segmentation — RMBG-2.0 returns a list of dicts with masks
        results = self._pipe(source_image)

        # The pipeline returns segmentation masks.  We want the foreground
        # mask to composite over transparency.
        mask: Image.Image | None = None
        for result in results:
            # RMBG returns results with label 'foreground' or similar
            if hasattr(result, "get"):
                mask = result.get("mask", result.get("masks"))
            elif hasattr(result, "mask"):
                mask = result.mask
            else:
                # Some pipeline versions just return the mask image directly
                mask = result
            break  # use the first result

        if mask is None:
            logger.warning("⚠️  RMBG returned no mask — returning original image")
            return src

        # Ensure mask is the right size and mode
        if isinstance(mask, Image.Image):
            mask = mask.convert("L").resize(source_image.size, Image.LANCZOS)
        else:
            logger.warning("⚠️  Unexpected mask type: %s", type(mask))
            return src

        # ── Build RGBA (transparent background) ─────────────────────────
        rgba = source_image.copy().convert("RGBA")
        rgba.putalpha(mask)

        # Save cleaned RGBA
        stem = src.stem
        uid = uuid.uuid4().hex[:8]
        cleaned_name = f"{stem}_clean_{uid}.png"
        cleaned_path = OUTPUT_CLEANED_DIR / cleaned_name
        rgba.save(cleaned_path, "PNG")
        logger.info("   → transparent: %s", cleaned_path)

        # ── Build white-background version for display ──────────────────
        white_bg = Image.new("RGBA", source_image.size, (255, 255, 255, 255))
        white_bg.paste(rgba, mask=rgba)
        thumb_path = OUTPUT_THUMBNAILS_DIR / f"{stem}_white_{uid}.png"
        white_bg.convert("RGB").save(thumb_path, "PNG")
        logger.info("   → white-bg:    %s", thumb_path)

        return cleaned_path
