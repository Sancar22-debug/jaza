"""
Jaza AI Server — SDXL Turbo Concept Image Generator
=====================================================
Generates multiple concept images from a text prompt using Stability AI's
SDXL Turbo model via the ``diffusers`` library.

The model is loaded/unloaded through :class:`~models.model_manager.ModelManager`
so it never coexists with other GPU models.

Usage::

    gen = SDXLGenerator()
    gen.load()                          # acquires GPU via ModelManager
    paths = gen.generate_concepts("a modern wooden fence, daylight")
    gen.unload()                        # releases GPU
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any

from config import (
    CONCEPT_IMAGE_COUNT,
    CONCEPT_IMAGE_SIZE,
    OUTPUT_CONCEPTS_DIR,
    SDXL_DEFAULT_NEGATIVE_PROMPT,
    SDXL_GUIDANCE_SCALE,
    SDXL_NUM_INFERENCE_STEPS,
)

logger = logging.getLogger(__name__)


class SDXLGenerator:
    """Thin wrapper around the SDXL Turbo diffusers pipeline.

    Call :meth:`load` before generation and :meth:`unload` when done.
    Both delegate to :class:`~models.model_manager.ModelManager` so only
    one GPU model is resident at a time.
    """

    def __init__(self) -> None:
        self._pipe: Any | None = None

    # ── Lifecycle ───────────────────────────────────────────────────────

    def load(self) -> None:
        """Load SDXL Turbo onto the GPU via ModelManager."""
        from models.model_manager import ModelManager

        mgr = ModelManager.get_instance()
        self._pipe = mgr.load_sdxl()
        logger.info("SDXLGenerator ready")

    def unload(self) -> None:
        """Release GPU memory held by the SDXL pipeline."""
        from models.model_manager import ModelManager

        ModelManager.get_instance().unload_current()
        self._pipe = None
        logger.info("SDXLGenerator unloaded")

    # ── Generation ──────────────────────────────────────────────────────

    def generate_concepts(
        self,
        prompt: str,
        count: int = CONCEPT_IMAGE_COUNT,
        negative_prompt: str = "",
        seed: int | None = None,
    ) -> list[Path]:
        """Generate *count* concept images and save them to disk.

        Args:
            prompt: Descriptive text prompt for the concept.
            count: Number of images to generate (default from config).
            negative_prompt: Things to avoid.  Falls back to the global
                default if empty.
            seed: Optional RNG seed for reproducibility.  When set, each
                image uses ``seed + i`` so all outputs are deterministic
                yet varied.

        Returns:
            List of :class:`~pathlib.Path` objects pointing to the saved
            PNG images.

        Raises:
            RuntimeError: If the pipeline has not been loaded yet.
        """
        if self._pipe is None:
            raise RuntimeError(
                "SDXL pipeline not loaded. Call .load() first."
            )

        import torch

        neg = negative_prompt or SDXL_DEFAULT_NEGATIVE_PROMPT
        width, height = CONCEPT_IMAGE_SIZE

        # Session directory keeps each run's images together
        session_id = uuid.uuid4().hex[:12]
        session_dir = OUTPUT_CONCEPTS_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

        saved_paths: list[Path] = []

        for i in range(count):
            # Deterministic but varied seeds
            generator = None
            if seed is not None:
                generator = torch.Generator(device="cuda").manual_seed(seed + i)

            logger.info(
                "🎨 Generating concept %d/%d  (seed=%s) …",
                i + 1,
                count,
                seed + i if seed is not None else "random",
            )

            image = self._pipe(
                prompt=prompt,
                negative_prompt=neg,
                num_inference_steps=SDXL_NUM_INFERENCE_STEPS,
                guidance_scale=SDXL_GUIDANCE_SCALE,
                width=width,
                height=height,
                generator=generator,
            ).images[0]

            out_path = session_dir / f"concept_{i:02d}.png"
            image.save(out_path)
            saved_paths.append(out_path)
            logger.info("   → saved %s", out_path)

        logger.info(
            "✅ Generated %d concept(s) in %s", len(saved_paths), session_dir
        )
        return saved_paths
