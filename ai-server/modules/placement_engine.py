"""
Jaza AI Server — Placement Engine
===================================
Calculates where and how to place generated assets in a 3D scene.

Handles two placement modes:

- **Standalone**: a single object at a suitable position.
- **Boundary**: repeating segments along a land boundary polygon, with
  corner posts at vertices and an optional gate on the longest edge.

Usage::

    engine = PlacementEngine()
    plan = engine.place(metadata, intent, land_boundary=[[0,0],[10,0],[10,8],[0,8]])
"""

from __future__ import annotations

import logging
import math
from typing import Any

from pydantic import BaseModel, Field

from modules.asset_metadata import AssetMetadata
from modules.intent_parser import ParsedIntent

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class ObjectPlacement(BaseModel):
    """A single object placement in the scene."""

    position: dict[str, float] = Field(
        ..., description="World-space position {x, y, z}.",
    )
    rotation_y: float = Field(
        default=0.0, description="Rotation around the Y axis in degrees.",
    )
    scale: list[float] = Field(
        default=[1.0, 1.0, 1.0], description="Scale factors [x, y, z].",
    )
    asset_id: str = Field(..., description="ID of the asset to place.")
    role: str = Field(
        default="standalone",
        description="Role: segment, corner_post, gate, standalone.",
    )


class PlacementPlan(BaseModel):
    """Complete placement plan for an asset in a scene."""

    placements: list[ObjectPlacement] = Field(default_factory=list)
    total_segments: int = Field(default=0)
    total_length_m: float = Field(default=0.0)
    has_gate: bool = Field(default=False)
    gate_position: dict[str, float] | None = Field(default=None)


# ── Engine class ───────────────────────────────────────────────────────────

class PlacementEngine:
    """Calculate scene placements for generated assets."""

    def place(
        self,
        metadata: AssetMetadata,
        intent: ParsedIntent,
        land_boundary: list[list[float]] | None = None,
    ) -> PlacementPlan:
        """Compute a placement plan for the given asset.

        Args:
            metadata: Asset metadata with dimensions and type info.
            intent: The parsed user intent for context.
            land_boundary: Optional list of [x, z] boundary vertices.
                Required for boundary placement mode.

        Returns:
            A :class:`PlacementPlan` with all placements computed.
        """
        if intent.placement_type == "boundary" and land_boundary:
            logger.info("Computing boundary placement for %s", metadata.id)
            return self._place_boundary(metadata, intent, land_boundary)
        else:
            logger.info("Computing standalone placement for %s", metadata.id)
            return self._place_standalone(metadata)

    # ── Standalone placement ───────────────────────────────────────────

    def _place_standalone(self, metadata: AssetMetadata) -> PlacementPlan:
        """Place a single object at a sensible default position.

        Objects are placed at the origin on the ground plane (Y = 0),
        facing the camera (−Z direction).
        """
        placement = ObjectPlacement(
            position={"x": 0.0, "y": 0.0, "z": 0.0},
            rotation_y=0.0,
            scale=[1.0, 1.0, 1.0],
            asset_id=metadata.id,
            role="standalone",
        )

        return PlacementPlan(
            placements=[placement],
            total_segments=1,
            total_length_m=metadata.width_m,
            has_gate=False,
            gate_position=None,
        )

    # ── Boundary placement ─────────────────────────────────────────────

    def _place_boundary(
        self,
        metadata: AssetMetadata,
        intent: ParsedIntent,
        boundary: list[list[float]],
    ) -> PlacementPlan:
        """Place repeating segments along a closed boundary polygon.

        For each edge of the polygon:
        1. Place a corner post at the starting vertex.
        2. Fill the edge with as many segments as fit.
        3. Optionally insert a gate at the midpoint of the longest edge.
        """
        if len(boundary) < 3:
            logger.warning("Boundary has < 3 vertices, falling back to standalone")
            return self._place_standalone(metadata)

        segment_width = metadata.width_m if metadata.width_m > 0 else 2.5
        has_gate = "gate" in intent.modular_parts or metadata.parameters.get("has_gate", False)
        gate_width = metadata.parameters.get("gate_width_m", 3.0)

        placements: list[ObjectPlacement] = []
        total_segments = 0
        total_length = 0.0

        # Pre-compute edges and find the longest one for gate placement
        edges = self._compute_edges(boundary)
        longest_edge_idx = max(range(len(edges)), key=lambda i: edges[i]["length"])

        gate_position_dict: dict[str, float] | None = None

        for edge_idx, edge in enumerate(edges):
            start = edge["start"]
            end = edge["end"]
            length = edge["length"]
            angle_deg = edge["angle_deg"]

            total_length += length

            # Corner post at start vertex
            placements.append(ObjectPlacement(
                position={"x": start[0], "y": 0.0, "z": start[1]},
                rotation_y=angle_deg,
                scale=[1.0, 1.0, 1.0],
                asset_id=metadata.id,
                role="corner_post",
            ))

            # Determine if this edge gets the gate
            place_gate_here = has_gate and edge_idx == longest_edge_idx

            if place_gate_here:
                # Split the edge into: segments | gate | segments
                segments_and_gate = self._fill_edge_with_gate(
                    start, end, length, angle_deg,
                    segment_width, gate_width, metadata.id,
                )
                placements.extend(segments_and_gate["placements"])
                total_segments += segments_and_gate["segment_count"]
                gate_position_dict = segments_and_gate.get("gate_position")
            else:
                # Fill edge with segments only
                segments = self._fill_edge(start, end, length, angle_deg, segment_width, metadata.id)
                placements.extend(segments)
                total_segments += len(segments)

        return PlacementPlan(
            placements=placements,
            total_segments=total_segments,
            total_length_m=round(total_length, 2),
            has_gate=has_gate and gate_position_dict is not None,
            gate_position=gate_position_dict,
        )

    # ── Edge computation ───────────────────────────────────────────────

    @staticmethod
    def _compute_edges(boundary: list[list[float]]) -> list[dict[str, Any]]:
        """Compute edge data for a closed polygon.

        Returns a list of dicts with keys: start, end, length, angle_deg,
        direction (unit vector).
        """
        edges: list[dict[str, Any]] = []
        n = len(boundary)

        for i in range(n):
            start = boundary[i]
            end = boundary[(i + 1) % n]

            dx = end[0] - start[0]
            dz = end[1] - start[1]
            length = math.sqrt(dx * dx + dz * dz)

            if length < 1e-6:
                continue

            # Angle from +X axis in the XZ plane (Y is up)
            angle_rad = math.atan2(dz, dx)
            angle_deg = math.degrees(angle_rad)

            # Direction unit vector
            direction = [dx / length, dz / length]

            edges.append({
                "start": list(start),
                "end": list(end),
                "length": length,
                "angle_deg": angle_deg,
                "direction": direction,
            })

        return edges

    # ── Edge filling ───────────────────────────────────────────────────

    @staticmethod
    def _fill_edge(
        start: list[float],
        end: list[float],
        length: float,
        angle_deg: float,
        segment_width: float,
        asset_id: str,
    ) -> list[ObjectPlacement]:
        """Fill an edge with evenly spaced fence/wall segments."""
        if segment_width <= 0 or length <= 0:
            return []

        dx = end[0] - start[0]
        dz = end[1] - start[1]
        dir_x = dx / length
        dir_z = dz / length

        num_segments = max(1, int(length / segment_width))
        actual_spacing = length / num_segments

        placements: list[ObjectPlacement] = []

        for i in range(num_segments):
            # Centre of each segment along the edge
            t = (i + 0.5) * actual_spacing
            x = start[0] + dir_x * t
            z = start[1] + dir_z * t

            placements.append(ObjectPlacement(
                position={"x": round(x, 4), "y": 0.0, "z": round(z, 4)},
                rotation_y=round(angle_deg, 2),
                scale=[1.0, 1.0, 1.0],
                asset_id=asset_id,
                role="segment",
            ))

        return placements

    @staticmethod
    def _fill_edge_with_gate(
        start: list[float],
        end: list[float],
        length: float,
        angle_deg: float,
        segment_width: float,
        gate_width: float,
        asset_id: str,
    ) -> dict[str, Any]:
        """Fill an edge with segments and a gate at the midpoint.

        Returns a dict with 'placements', 'segment_count', and
        'gate_position'.
        """
        dx = end[0] - start[0]
        dz = end[1] - start[1]
        dir_x = dx / length
        dir_z = dz / length

        # Gate at the midpoint
        mid_t = length / 2.0
        gate_start_t = mid_t - gate_width / 2.0
        gate_end_t = mid_t + gate_width / 2.0

        # Clamp
        gate_start_t = max(0, gate_start_t)
        gate_end_t = min(length, gate_end_t)

        placements: list[ObjectPlacement] = []
        segment_count = 0

        # ── Segments before gate ───────────────────────────────────────
        before_length = gate_start_t
        if before_length > segment_width * 0.5:
            num_before = max(1, int(before_length / segment_width))
            spacing = before_length / num_before
            for i in range(num_before):
                t = (i + 0.5) * spacing
                x = start[0] + dir_x * t
                z = start[1] + dir_z * t
                placements.append(ObjectPlacement(
                    position={"x": round(x, 4), "y": 0.0, "z": round(z, 4)},
                    rotation_y=round(angle_deg, 2),
                    scale=[1.0, 1.0, 1.0],
                    asset_id=asset_id,
                    role="segment",
                ))
                segment_count += 1

        # ── Gate ───────────────────────────────────────────────────────
        gate_x = start[0] + dir_x * mid_t
        gate_z = start[1] + dir_z * mid_t
        gate_pos = {"x": round(gate_x, 4), "y": 0.0, "z": round(gate_z, 4)}

        placements.append(ObjectPlacement(
            position=gate_pos,
            rotation_y=round(angle_deg, 2),
            scale=[1.0, 1.0, 1.0],
            asset_id=asset_id,
            role="gate",
        ))

        # ── Gate posts ─────────────────────────────────────────────────
        post_offset = gate_width / 2.0
        for sign in (-1, 1):
            post_t = mid_t + sign * post_offset
            px = start[0] + dir_x * post_t
            pz = start[1] + dir_z * post_t
            placements.append(ObjectPlacement(
                position={"x": round(px, 4), "y": 0.0, "z": round(pz, 4)},
                rotation_y=round(angle_deg, 2),
                scale=[1.0, 1.0, 1.0],
                asset_id=asset_id,
                role="corner_post",
            ))

        # ── Segments after gate ────────────────────────────────────────
        after_length = length - gate_end_t
        if after_length > segment_width * 0.5:
            num_after = max(1, int(after_length / segment_width))
            spacing = after_length / num_after
            for i in range(num_after):
                t = gate_end_t + (i + 0.5) * spacing
                x = start[0] + dir_x * t
                z = start[1] + dir_z * t
                placements.append(ObjectPlacement(
                    position={"x": round(x, 4), "y": 0.0, "z": round(z, 4)},
                    rotation_y=round(angle_deg, 2),
                    scale=[1.0, 1.0, 1.0],
                    asset_id=asset_id,
                    role="segment",
                ))
                segment_count += 1

        return {
            "placements": placements,
            "segment_count": segment_count,
            "gate_position": gate_pos,
        }
