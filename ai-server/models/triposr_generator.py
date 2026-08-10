"""
Jaza AI Server — TripoSR Image-to-3D Generator
================================================
Converts a single-object image (ideally background-removed) into a GLB
mesh using Stability AI's TripoSR model.

The heavy model is loaded/unloaded through
:class:`~models.model_manager.ModelManager` to stay within the 4 GB VRAM
budget.

Usage::

    gen = TripoSRGenerator()
    gen.load()
    glb_path = gen.generate_3d("outputs/cleaned/fence_clean_abc.png")
    gen.unload()

.. note::

   TripoSR uses its own ``tsr`` package (installed from the VAST-AI
   GitHub repo).  If the package is missing the loader will raise an
   ``ImportError`` with install instructions.
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from config import (
    OUTPUT_MESHES_DIR,
    TRIPOSR_INPUT_SIZE,
)

logger = logging.getLogger(__name__)


class TripoSRGenerator:
    """Wrapper around the TripoSR image-to-3D model.

    Model lifecycle is managed by :class:`~models.model_manager.ModelManager`.
    """

    def __init__(self) -> None:
        self._model: Any | None = None

    # ── Lifecycle ───────────────────────────────────────────────────────

    def load(self) -> None:
        """Load TripoSR onto the GPU via ModelManager."""
        from models.model_manager import ModelManager

        mgr = ModelManager.get_instance()
        self._model = mgr.load_triposr()
        logger.info("TripoSRGenerator ready")

    def unload(self) -> None:
        """Release GPU memory held by the TripoSR model."""
        from models.model_manager import ModelManager

        ModelManager.get_instance().unload_current()
        self._model = None
        logger.info("TripoSRGenerator unloaded")

    # ── Pre-processing ──────────────────────────────────────────────────

    @staticmethod
    def _prepare_image(image_path: Path) -> Image.Image:
        """Load, resize, and ensure the image has an alpha channel.

        TripoSR works best with:
        * A square image (``TRIPOSR_INPUT_SIZE × TRIPOSR_INPUT_SIZE``).
        * RGBA with a transparent or clean background.
        * The object centred and filling most of the frame.
        """
        img = Image.open(image_path)

        # Convert to RGBA if needed (foreground isolation helps a lot)
        if img.mode != "RGBA":
            img = img.convert("RGBA")

        # Resize to the expected input size
        size = (TRIPOSR_INPUT_SIZE, TRIPOSR_INPUT_SIZE)
        if img.size != size:
            img = img.resize(size, Image.LANCZOS)
            logger.debug("Resized input to %s", size)

        return img

    # ── 3D Generation ───────────────────────────────────────────────────

    def generate_3d(
        self,
        image_path: str | Path,
        output_name: str = "output",
    ) -> Path:
        """Convert a 2D image into a GLB mesh.

        Args:
            image_path: Path to the input image (RGBA PNG preferred).
            output_name: Base name for the output file (without extension).

        Returns:
            Path to the exported ``.glb`` file.

        Raises:
            RuntimeError: If the model has not been loaded.
            FileNotFoundError: If *image_path* does not exist.
        """
        if self._model is None:
            raise RuntimeError(
                "TripoSR model not loaded. Call .load() first."
            )

        src = Path(image_path)
        if not src.exists():
            raise FileNotFoundError(f"Image not found: {src}")

        logger.info("🧊 Generating 3D mesh from %s …", src.name)

        # ── Prepare input ───────────────────────────────────────────────
        image = self._prepare_image(src)

        # Session directory for this generation run
        session_id = uuid.uuid4().hex[:12]
        session_dir = OUTPUT_MESHES_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

        # ── Run TripoSR inference ───────────────────────────────────────
        import torch

        try:
            # TripoSR's TSR model exposes a `run()` method that accepts
            # a PIL image and returns scene data with vertices / faces.
            #
            # API (from tsr.system.TSR):
            #   scene = model.run(image, ...)
            #   scene.get_meshes()  →  list of trimesh.Trimesh
            with torch.no_grad():
                scene = self._model.run(
                    image,
                    bake_texture=True,    # bake a diffuse texture onto the mesh
                )

            # Extract mesh(es) from the scene
            meshes = scene.get_meshes()

            if not meshes:
                raise RuntimeError("TripoSR returned no meshes")

            mesh = meshes[0]  # primary mesh

        except AttributeError:
            # Fallback: some TripoSR versions use a different API.
            # This branch catches the case and logs clear guidance.
            logger.error(
                "❌ TripoSR API mismatch — the installed version may use "
                "a different calling convention.  Check the tsr package docs."
            )
            raise RuntimeError(
                "TripoSR API mismatch. Ensure 'tsr' is installed from: "
                "pip install git+https://github.com/VAST-AI-Research/TripoSR.git"
            )

        # ── Export as GLB ───────────────────────────────────────────────
        import trimesh

        if not isinstance(mesh, trimesh.Trimesh):
            # Some TripoSR versions return raw vertices/faces arrays
            logger.debug("Converting raw mesh data to trimesh.Trimesh")
            if hasattr(mesh, "vertices") and hasattr(mesh, "faces"):
                mesh = trimesh.Trimesh(
                    vertices=np.asarray(mesh.vertices),
                    faces=np.asarray(mesh.faces),
                )
            else:
                raise RuntimeError(
                    f"Unexpected mesh type from TripoSR: {type(mesh)}"
                )

        glb_path = session_dir / f"{output_name}.glb"
        mesh.export(str(glb_path), file_type="glb")
        logger.info("✅ Mesh exported → %s  (%d verts, %d faces)",
                     glb_path, len(mesh.vertices), len(mesh.faces))

        return glb_path
