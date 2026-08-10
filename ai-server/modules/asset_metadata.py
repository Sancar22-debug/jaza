"""
Jaza AI Server — Asset Metadata Manager
=========================================
Creates, persists, and queries metadata records for generated 3D assets.
Each asset gets a JSON file in ``OUTPUT_DIR/metadata/`` that captures its
lineage, dimensions, placement semantics, and file paths.

Usage::

    mgr = AssetMetadataManager()
    meta = mgr.create(session_id, intent, analysis, params, mesh_result, source_images)
    path = mgr.save(meta)
    loaded = mgr.load(meta.id)
    all_assets = mgr.list_assets()
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from config import OUTPUT_METADATA_DIR
from modules.intent_parser import ParsedIntent
from modules.mesh_cleanup import CleanMeshResult
from modules.object_analyzer import ObjectAnalysis

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class AssetMetadata(BaseModel):
    """Complete metadata record for a generated 3D asset."""

    id: str = Field(..., description="Unique asset identifier.")
    type: str = Field(..., description="Object type: fence, wall, gate.")
    style: str = Field(default="", description="Design style description.")
    height_m: float = Field(default=0.0, description="Asset height in metres.")
    width_m: float = Field(default=0.0, description="Asset width in metres.")
    thickness_m: float = Field(default=0.0, description="Asset depth/thickness in metres.")
    material: list[str] = Field(default_factory=list, description="Materials list.")
    repeatable: bool = Field(default=False, description="Whether the asset tiles/repeats.")
    placement: str = Field(default="standalone", description="Placement type.")
    modular_role: str = Field(default="", description="Role in a modular set (segment, post, gate).")
    source_images: list[str] = Field(default_factory=list, description="Paths to source concept images.")
    mesh_path: str = Field(default="", description="Path to the final GLB mesh.")
    thumbnail_path: str = Field(default="", description="Path to the preview thumbnail.")
    created_at: str = Field(default="", description="ISO-8601 creation timestamp.")
    parameters: dict[str, Any] = Field(default_factory=dict, description="All generation parameters.")


# ── Manager class ──────────────────────────────────────────────────────────

class AssetMetadataManager:
    """Create, save, load, and list asset metadata records."""

    def __init__(self, metadata_dir: Path | None = None) -> None:
        self._dir = metadata_dir or OUTPUT_METADATA_DIR
        self._dir.mkdir(parents=True, exist_ok=True)

    # ── Create ─────────────────────────────────────────────────────────

    def create(
        self,
        session_id: str,
        intent: ParsedIntent,
        analysis: ObjectAnalysis,
        params: dict[str, Any],
        mesh_result: CleanMeshResult,
        source_images: list[str],
    ) -> AssetMetadata:
        """Build an :class:`AssetMetadata` from the pipeline outputs.

        Args:
            session_id: The originating session.
            intent: Parsed user intent.
            analysis: VLM analysis of the concept.
            params: Collected dimensions / parameters.
            mesh_result: Result from mesh cleanup.
            source_images: Paths to concept images used.

        Returns:
            A fully populated ``AssetMetadata`` instance.
        """
        asset_id = f"{intent.object_type}_{session_id}_{uuid.uuid4().hex[:8]}"
        dims = mesh_result.final_dimensions

        metadata = AssetMetadata(
            id=asset_id,
            type=intent.object_type,
            style=analysis.style or " ".join(intent.style_keywords),
            height_m=dims.get("height_m", params.get("height_m", 0.0)),
            width_m=dims.get("width_m", params.get("width_m", 0.0)),
            thickness_m=dims.get("depth_m", params.get("thickness_m", 0.0)),
            material=analysis.materials if analysis.materials else params.get("material", []),
            repeatable=intent.is_repeatable,
            placement=intent.placement_type,
            modular_role=intent.modular_parts[0] if intent.modular_parts else "",
            source_images=source_images,
            mesh_path=mesh_result.clean_mesh_path,
            thumbnail_path=mesh_result.thumbnail_path,
            created_at=datetime.now(timezone.utc).isoformat(),
            parameters=params,
        )

        logger.info("Created metadata: id=%s  type=%s", metadata.id, metadata.type)
        return metadata

    # ── Save ───────────────────────────────────────────────────────────

    def save(self, metadata: AssetMetadata) -> Path:
        """Persist metadata as a JSON file.

        Args:
            metadata: The metadata record to save.

        Returns:
            Path to the saved JSON file.
        """
        file_path = self._dir / f"{metadata.id}.json"
        file_path.write_text(
            metadata.model_dump_json(indent=2),
            encoding="utf-8",
        )
        logger.info("Saved metadata → %s", file_path.name)
        return file_path

    # ── Load ───────────────────────────────────────────────────────────

    def load(self, asset_id: str) -> AssetMetadata:
        """Load metadata by asset ID.

        Args:
            asset_id: The unique asset identifier.

        Returns:
            The loaded ``AssetMetadata``.

        Raises:
            FileNotFoundError: If no metadata file exists for the ID.
        """
        file_path = self._dir / f"{asset_id}.json"
        if not file_path.exists():
            raise FileNotFoundError(f"No metadata found for asset: {asset_id}")

        data = json.loads(file_path.read_text(encoding="utf-8"))
        metadata = AssetMetadata(**data)
        logger.debug("Loaded metadata: %s", asset_id)
        return metadata

    # ── List ───────────────────────────────────────────────────────────

    def list_assets(self) -> list[AssetMetadata]:
        """List all saved asset metadata records.

        Returns:
            List of ``AssetMetadata`` instances, sorted by creation date
            (newest first).
        """
        assets: list[AssetMetadata] = []

        for json_file in sorted(self._dir.glob("*.json"), reverse=True):
            try:
                data = json.loads(json_file.read_text(encoding="utf-8"))
                assets.append(AssetMetadata(**data))
            except Exception as exc:
                logger.warning("Skipping corrupt metadata file %s: %s", json_file.name, exc)

        logger.debug("Listed %d assets", len(assets))
        return assets
