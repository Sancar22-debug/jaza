"""
Jaza AI Server — Image-to-3D Generator
========================================
Orchestrates the full image-to-3D pipeline:

1. **Background removal** — load RMBG-2.0, strip the background, save a
   clean RGBA image.
2. **3D reconstruction** — load TripoSR, generate a 3D mesh from the
   cleaned image, export as OBJ.

Each step uses the :class:`ModelManager` to load/unload GPU models
sequentially within the 4 GB VRAM budget.

Usage::

    gen = ImageTo3DGenerator()
    result = await gen.generate("concept.png", session_id="abc123")
"""

from __future__ import annotations

import logging
import time
from pathlib import Path

from pydantic import BaseModel, Field

from config import OUTPUT_CLEANED_DIR, OUTPUT_MESHES_DIR
from models.model_manager import ModelManager

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class Generation3DResult(BaseModel):
    """Result of the image-to-3D generation pipeline."""

    mesh_path: str = Field(..., description="Absolute path to the generated mesh file.")
    generation_time_s: float = Field(default=0.0, description="Total pipeline time in seconds.")
    vertex_count: int = Field(default=0, description="Number of vertices in the output mesh.")
    face_count: int = Field(default=0, description="Number of faces in the output mesh.")


# ── Generator class ───────────────────────────────────────────────────────

class ImageTo3DGenerator:
    """End-to-end image → clean image → 3D mesh pipeline."""

    def __init__(self) -> None:
        self._manager = ModelManager.get_instance()

    async def generate(
        self,
        image_path: str | Path,
        session_id: str,
        params: dict | None = None,
    ) -> Generation3DResult:
        """Run the full 3D generation pipeline.

        Args:
            image_path: Path to the concept image.
            session_id: Session identifier for output naming.
            params: Optional extra parameters (reserved for future use).

        Returns:
            A :class:`Generation3DResult` with the mesh path and stats.

        Raises:
            FileNotFoundError: If *image_path* does not exist.
            RuntimeError: If background removal or 3D generation fails.
        """
        if params is None:
            params = {}

        path = Path(image_path)
        if not path.exists():
            raise FileNotFoundError(f"Image not found: {path}")

        t_start = time.perf_counter()
        logger.info("Starting 3D generation pipeline  |  session=%s  image=%s", session_id, path.name)

        # ── Step 1: Background removal ─────────────────────────────────
        cleaned_path = await self._remove_background(path, session_id)

        # ── Step 2: 3D reconstruction ──────────────────────────────────
        mesh_path, vertex_count, face_count = await self._generate_3d(cleaned_path, session_id)

        elapsed = time.perf_counter() - t_start
        logger.info(
            "3D pipeline complete in %.1fs  |  verts=%d  faces=%d  mesh=%s",
            elapsed, vertex_count, face_count, mesh_path,
        )

        return Generation3DResult(
            mesh_path=str(mesh_path),
            generation_time_s=round(elapsed, 2),
            vertex_count=vertex_count,
            face_count=face_count,
        )

    # ── Background removal ─────────────────────────────────────────────

    async def _remove_background(self, image_path: Path, session_id: str) -> Path:
        """Remove the background from a concept image using RMBG-2.0.

        Args:
            image_path: Source image path.
            session_id: For output file naming.

        Returns:
            Path to the cleaned RGBA PNG image.
        """
        from PIL import Image

        session_dir = OUTPUT_CLEANED_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)
        output_path = session_dir / f"{image_path.stem}_clean.png"

        logger.info("  ⏳ Removing background …")

        try:
            pipe = self._manager.load_rmbg()

            # RMBG pipeline expects a PIL Image
            img = Image.open(str(image_path)).convert("RGB")
            result = pipe(img)

            # The RMBG pipeline returns a list of dicts with 'mask' images
            # or directly a PIL image depending on the version
            if isinstance(result, list) and len(result) > 0:
                mask = result[0].get("mask") if isinstance(result[0], dict) else result[0]
            elif isinstance(result, Image.Image):
                mask = result
            else:
                raise RuntimeError(f"Unexpected RMBG output type: {type(result)}")

            # Apply mask to create RGBA image
            if isinstance(mask, Image.Image):
                mask = mask.convert("L").resize(img.size)
                img_rgba = img.convert("RGBA")
                img_rgba.putalpha(mask)
                img_rgba.save(str(output_path))
            else:
                raise RuntimeError("Could not extract mask from RMBG output")

            logger.info("  ✅ Background removed → %s", output_path.name)
            return output_path

        except Exception as exc:
            logger.error("  ❌ Background removal failed: %s", exc)
            raise RuntimeError(f"Background removal failed: {exc}") from exc

        finally:
            self._manager.unload_current()

    # ── 3D generation ──────────────────────────────────────────────────

    async def _generate_3d(
        self, image_path: Path, session_id: str
    ) -> tuple[Path, int, int]:
        """Generate a 3D mesh from a clean image using TripoSR.

        Args:
            image_path: Cleaned (background-removed) image.
            session_id: For output file naming.

        Returns:
            Tuple of (mesh_path, vertex_count, face_count).
        """
        from PIL import Image
        from config import TRIPOSR_INPUT_SIZE

        session_dir = OUTPUT_MESHES_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)
        output_name = f"{image_path.stem}_mesh"
        output_path = session_dir / f"{output_name}.obj"

        logger.info("  ⏳ Generating 3D mesh …")

        try:
            model = self._manager.load_triposr()

            # Pre-process: resize to TripoSR input size
            img = Image.open(str(image_path)).convert("RGBA")

            # Create white-background version for TripoSR
            bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
            bg.paste(img, mask=img.split()[3])
            img_rgb = bg.convert("RGB")
            img_rgb = img_rgb.resize(
                (TRIPOSR_INPUT_SIZE, TRIPOSR_INPUT_SIZE),
                Image.LANCZOS,
            )

            # Run TripoSR
            import torch

            with torch.no_grad():
                scene_codes = model([img_rgb], device="cuda")

            # Extract mesh
            meshes = model.extract_mesh(scene_codes)
            mesh = meshes[0]

            # Export
            mesh.export(str(output_path))

            vertex_count = len(mesh.vertices) if hasattr(mesh, "vertices") else 0
            face_count = len(mesh.faces) if hasattr(mesh, "faces") else 0

            logger.info(
                "  ✅ 3D mesh generated → %s  (verts=%d, faces=%d)",
                output_path.name, vertex_count, face_count,
            )
            return output_path, vertex_count, face_count

        except Exception as exc:
            logger.error("  ❌ 3D generation failed: %s", exc)
            raise RuntimeError(f"3D generation failed: {exc}") from exc

        finally:
            self._manager.unload_current()
