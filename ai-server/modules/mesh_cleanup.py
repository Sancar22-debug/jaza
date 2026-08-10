"""
Jaza AI Server — Mesh Cleanup & Post-Processing
=================================================
Post-processes raw TripoSR meshes to be game-ready:

- Centre at origin
- Normalise orientation (front = −Z, up = +Y)
- Scale to user-specified real-world dimensions
- Simplify high-poly meshes (> 50 000 verts)
- Export as clean GLB
- Generate a PNG thumbnail via ``trimesh.Scene``

Usage::

    cleanup = MeshCleanup()
    result = cleanup.process("mesh.obj", params={"height_m": 1.8}, session_id="abc")
"""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path

import numpy as np
from pydantic import BaseModel, Field

from config import OUTPUT_MESHES_DIR, OUTPUT_THUMBNAILS_DIR

logger = logging.getLogger(__name__)

# Maximum vertex count before we trigger simplification
_MAX_VERTICES = 50_000


# ── Data Models ────────────────────────────────────────────────────────────

class CleanMeshResult(BaseModel):
    """Result of mesh post-processing."""

    clean_mesh_path: str = Field(..., description="Path to the cleaned GLB file.")
    thumbnail_path: str = Field(..., description="Path to the rendered PNG thumbnail.")
    final_dimensions: dict[str, float] = Field(
        default_factory=dict,
        description="Actual dimensions after scaling: height_m, width_m, depth_m.",
    )
    vertex_count: int = Field(default=0)
    face_count: int = Field(default=0)
    file_size_mb: float = Field(default=0.0)


# ── Cleanup class ──────────────────────────────────────────────────────────

class MeshCleanup:
    """Post-process raw meshes for game-ready GLB export."""

    def process(
        self,
        mesh_path: str | Path,
        params: dict,
        session_id: str,
    ) -> CleanMeshResult:
        """Run the full cleanup pipeline on a raw mesh.

        Args:
            mesh_path: Path to the raw mesh (OBJ, PLY, STL, GLB …).
            params: Must contain target dimensions; expects keys
                ``height_m``, ``width_m``, ``thickness_m``.
            session_id: For output file naming.

        Returns:
            A :class:`CleanMeshResult` with the cleaned mesh path and stats.

        Raises:
            FileNotFoundError: If *mesh_path* does not exist.
            RuntimeError: If trimesh cannot load the file.
        """
        import trimesh

        path = Path(mesh_path)
        if not path.exists():
            raise FileNotFoundError(f"Mesh not found: {path}")

        logger.info("Processing mesh: %s  |  session=%s", path.name, session_id)
        t_start = time.perf_counter()

        # Load
        scene_or_mesh = trimesh.load(str(path))
        if isinstance(scene_or_mesh, trimesh.Scene):
            # Merge all geometries into a single mesh
            mesh = scene_or_mesh.dump(concatenate=True)
        else:
            mesh = scene_or_mesh

        if not isinstance(mesh, trimesh.Trimesh):
            raise RuntimeError(f"Unexpected trimesh type: {type(mesh)}")

        logger.info("  Loaded: verts=%d  faces=%d", len(mesh.vertices), len(mesh.faces))

        # ── Step 1: Centre at origin ───────────────────────────────────
        mesh = self._centre_at_origin(mesh)

        # ── Step 2: Normalise orientation ──────────────────────────────
        mesh = self._normalise_orientation(mesh)

        # ── Step 3: Scale to real-world dimensions ─────────────────────
        mesh = self._scale_to_dimensions(mesh, params)

        # ── Step 4: Simplify if needed ─────────────────────────────────
        if len(mesh.vertices) > _MAX_VERTICES:
            mesh = self._simplify(mesh)

        # ── Step 5: Export GLB ─────────────────────────────────────────
        output_dir = OUTPUT_MESHES_DIR / session_id
        output_dir.mkdir(parents=True, exist_ok=True)
        clean_path = output_dir / f"{path.stem}_clean.glb"
        mesh.export(str(clean_path), file_type="glb")

        # ── Step 6: Generate thumbnail ─────────────────────────────────
        thumb_dir = OUTPUT_THUMBNAILS_DIR / session_id
        thumb_dir.mkdir(parents=True, exist_ok=True)
        thumb_path = thumb_dir / f"{path.stem}_thumb.png"
        self._render_thumbnail(mesh, thumb_path)

        # ── Final stats ────────────────────────────────────────────────
        extents = mesh.bounding_box.extents  # [x_width, y_height, z_depth]
        file_size_mb = round(os.path.getsize(str(clean_path)) / (1024 * 1024), 3)
        elapsed = time.perf_counter() - t_start

        logger.info(
            "  ✅ Cleanup complete in %.1fs  |  verts=%d  faces=%d  size=%.2f MB",
            elapsed, len(mesh.vertices), len(mesh.faces), file_size_mb,
        )

        return CleanMeshResult(
            clean_mesh_path=str(clean_path),
            thumbnail_path=str(thumb_path),
            final_dimensions={
                "width_m": round(float(extents[0]), 4),
                "height_m": round(float(extents[1]), 4),
                "depth_m": round(float(extents[2]), 4),
            },
            vertex_count=len(mesh.vertices),
            face_count=len(mesh.faces),
            file_size_mb=file_size_mb,
        )

    # ── Pipeline steps ─────────────────────────────────────────────────

    @staticmethod
    def _centre_at_origin(mesh: object) -> object:
        """Translate the mesh so its bounding-box centre sits at the origin.

        The mesh is then shifted upward so its bottom face rests on Y = 0
        (ground plane).
        """
        import trimesh

        assert isinstance(mesh, trimesh.Trimesh)
        centroid = mesh.bounding_box.centroid
        mesh.vertices -= centroid

        # Shift up so bottom sits on Y=0
        y_min = float(mesh.vertices[:, 1].min())
        mesh.vertices[:, 1] -= y_min

        logger.debug("  Centred at origin, bottom at Y=0")
        return mesh

    @staticmethod
    def _normalise_orientation(mesh: object) -> object:
        """Ensure the mesh faces front = −Z, up = +Y.

        Uses PCA on the vertex positions to find principal axes and rotates
        the mesh so the longest axis aligns with X (width), second-longest
        with Y (height), and shortest with Z (depth/thickness).
        """
        import trimesh

        assert isinstance(mesh, trimesh.Trimesh)

        # Use bounding box extents to determine current orientation
        extents = mesh.bounding_box.extents  # [x, y, z]
        # We want: X=width (longest-horizontal), Y=height, Z=depth

        # Find the axis ordering by extent size
        # For fences/walls: width > height > depth usually
        # The mesh from TripoSR may have arbitrary orientation
        # We apply a simple heuristic: if the tallest extent isn't Y, rotate

        axis_order = np.argsort(extents)  # smallest to largest
        # axis_order[2] = longest, axis_order[1] = middle, axis_order[0] = shortest

        # We want longest=X(0), middle=Y(1), shortest=Z(2) for width>height>depth
        # But for most fences height < width, so:
        # longest → X (width), middle → Y (height), shortest → Z (depth)

        # Build permutation matrix
        current_to_desired = np.zeros((3, 3))
        desired_axes = [
            int(axis_order[2]),  # longest  → X
            int(axis_order[1]),  # middle   → Y
            int(axis_order[0]),  # shortest → Z
        ]

        for desired, current in enumerate(desired_axes):
            current_to_desired[desired, current] = 1.0

        # Check determinant — must be +1 for a proper rotation
        det = np.linalg.det(current_to_desired)
        if det < 0:
            current_to_desired[2, :] *= -1  # flip Z to fix handedness

        # Apply rotation
        mesh.vertices = mesh.vertices @ current_to_desired.T

        # Re-centre on Y=0 after rotation
        y_min = float(mesh.vertices[:, 1].min())
        mesh.vertices[:, 1] -= y_min

        logger.debug("  Orientation normalised (front=-Z, up=+Y)")
        return mesh

    @staticmethod
    def _scale_to_dimensions(mesh: object, params: dict) -> object:
        """Scale the mesh to match the user-specified real-world dimensions.

        Uses ``height_m`` as the primary constraint, then checks width and
        depth proportionally.
        """
        import trimesh

        assert isinstance(mesh, trimesh.Trimesh)

        target_h = params.get("height_m", 1.8)
        target_w = params.get("width_m")
        target_d = params.get("thickness_m")

        extents = mesh.bounding_box.extents  # [x, y, z]
        current_h = float(extents[1]) if extents[1] > 1e-6 else 1.0

        # Primary scale by height
        scale = target_h / current_h
        mesh.vertices *= scale

        # If width or depth targets are given, apply non-uniform correction
        if target_w is not None:
            new_extents = mesh.bounding_box.extents
            current_w = float(new_extents[0]) if new_extents[0] > 1e-6 else 1.0
            w_scale = target_w / current_w
            mesh.vertices[:, 0] *= w_scale

        if target_d is not None:
            new_extents = mesh.bounding_box.extents
            current_d = float(new_extents[2]) if new_extents[2] > 1e-6 else 1.0
            d_scale = target_d / current_d
            mesh.vertices[:, 2] *= d_scale

        # Re-centre bottom at Y=0
        y_min = float(mesh.vertices[:, 1].min())
        mesh.vertices[:, 1] -= y_min

        final = mesh.bounding_box.extents
        logger.debug(
            "  Scaled to %.2f × %.2f × %.2f m (w×h×d)",
            final[0], final[1], final[2],
        )
        return mesh

    @staticmethod
    def _simplify(mesh: object) -> object:
        """Reduce mesh complexity if vertex count exceeds the threshold."""
        import trimesh

        assert isinstance(mesh, trimesh.Trimesh)
        original_verts = len(mesh.vertices)

        target_faces = min(len(mesh.faces), _MAX_VERTICES)

        try:
            simplified = mesh.simplify_quadric_decimation(target_faces)
            logger.info(
                "  Simplified: %d → %d verts  (%d → %d faces)",
                original_verts, len(simplified.vertices),
                len(mesh.faces), len(simplified.faces),
            )
            return simplified
        except Exception as exc:
            logger.warning("  ⚠️ Simplification failed (%s), keeping original mesh", exc)
            return mesh

    @staticmethod
    def _render_thumbnail(mesh: object, output_path: Path) -> None:
        """Render a thumbnail PNG of the mesh using trimesh's scene renderer.

        Falls back to a placeholder if rendering is unavailable (headless
        server without GPU-accelerated OpenGL).
        """
        import trimesh

        assert isinstance(mesh, trimesh.Trimesh)

        try:
            scene = trimesh.Scene(mesh)
            # Try to render with pyrender / pyglet
            png_data = scene.save_image(resolution=(512, 512))
            if png_data:
                output_path.write_bytes(png_data)
                logger.debug("  Thumbnail rendered → %s", output_path.name)
                return
        except Exception as exc:
            logger.warning("  ⚠️ Thumbnail rendering failed (%s), creating placeholder", exc)

        # Fallback: create a simple placeholder image
        try:
            from PIL import Image, ImageDraw, ImageFont

            img = Image.new("RGB", (512, 512), color=(40, 40, 40))
            draw = ImageDraw.Draw(img)
            draw.text(
                (256, 256),
                "3D Preview\nUnavailable",
                fill=(180, 180, 180),
                anchor="mm",
            )
            img.save(str(output_path))
            logger.debug("  Placeholder thumbnail created → %s", output_path.name)
        except Exception:
            logger.warning("  ⚠️ Could not create placeholder thumbnail")
