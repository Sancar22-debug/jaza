"""
Jaza AI Server — Multi-View Generator (Phase 2 Stub)
=====================================================
Generates multiple orthographic views of an object for improved 3D
reconstruction.  This is a **Phase 2 feature** — the current implementation
is a pass-through stub that returns the input image as the front view.

When fully implemented this module will integrate with Wonder3D or
Zero123++ to synthesise 6-view orthographic projections from a single
concept image.

Usage::

    gen = MultiViewGenerator()
    result = await gen.generate_views("outputs/concepts/session/concept_1.png")
"""

from __future__ import annotations

import logging
import shutil
from pathlib import Path

from pydantic import BaseModel, Field

from config import OUTPUT_CONCEPTS_DIR

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class ViewImage(BaseModel):
    """A single view of a multi-view set."""

    view_name: str = Field(..., description="View identifier (e.g. 'front', 'back', 'left').")
    path: str = Field(..., description="Absolute path to the view image.")


class MultiViewResult(BaseModel):
    """Result of multi-view generation."""

    views: list[ViewImage] = Field(default_factory=list)
    is_stub: bool = Field(
        default=True,
        description="True when using the Phase 1 pass-through stub.",
    )
    message: str = Field(default="")


# ── Generator class ───────────────────────────────────────────────────────

class MultiViewGenerator:
    """Generate multi-view orthographic images from a single concept.

    .. note::

        **Phase 2 stub** — currently copies the input image as the front view.
    """

    async def generate_views(self, image_path: str | Path) -> MultiViewResult:
        """Generate multi-view images from the concept at *image_path*.

        Currently a stub: copies the input image as ``front_view`` and returns
        immediately.

        Args:
            image_path: Path to the source concept image.

        Returns:
            A :class:`MultiViewResult` with at least the front view.

        Raises:
            FileNotFoundError: If *image_path* does not exist.

        .. todo::
            Phase 2 — integrate Wonder3D or Zero123++ for true multi-view:
            - Front view  (0°)
            - Back view   (180°)
            - Left view   (270°)
            - Right view  (90°)
            - Top view    (top-down)
            - Bottom view (underside)
        """
        path = Path(image_path)
        if not path.exists():
            raise FileNotFoundError(f"Image not found: {path}")

        logger.info("Multi-view generation (STUB): using input as front view — %s", path.name)

        # TODO: Phase 2 — Replace this stub with actual multi-view generation
        #
        # Integration plan:
        # 1. Load Wonder3D / Zero123++ model via ModelManager
        # 2. Pre-process input image (background removal, centering)
        # 3. Generate 6 orthographic views
        # 4. Post-process each view (crop, normalise)
        # 5. Return all views for improved TripoSR reconstruction
        #
        # Expected pipeline:
        #   mgr = ModelManager.get_instance()
        #   wonder3d = mgr.load_wonder3d()
        #   views = wonder3d.generate(processed_image, num_views=6)
        #   mgr.unload_current()

        # Stub: copy input as front view
        output_dir = path.parent / "multiview"
        output_dir.mkdir(parents=True, exist_ok=True)

        front_path = output_dir / f"{path.stem}_front{path.suffix}"
        shutil.copy2(str(path), str(front_path))

        views = [
            ViewImage(view_name="front", path=str(front_path)),
        ]

        # TODO: Phase 2 — add these views:
        # ViewImage(view_name="back",   path=str(back_path)),
        # ViewImage(view_name="left",   path=str(left_path)),
        # ViewImage(view_name="right",  path=str(right_path)),
        # ViewImage(view_name="top",    path=str(top_path)),
        # ViewImage(view_name="bottom", path=str(bottom_path)),

        return MultiViewResult(
            views=views,
            is_stub=True,
            message=(
                "Multi-view generation is a Phase 2 feature. "
                "Using the front view only for 3D reconstruction."
            ),
        )
