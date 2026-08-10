"""
Jaza AI Server — Object Analyzer
==================================
Analyses an approved concept image using the vision-language model (VLM) to
extract structured information about materials, style, colour palette, and
structural traits.  This data feeds into downstream parameter collection
and metadata generation.

Usage::

    analyzer = ObjectAnalyzer()
    analysis = await analyzer.analyze("outputs/concepts/session/concept_1.png")
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from models.vlm_client import VLMClient

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class ObjectAnalysis(BaseModel):
    """Structured analysis of a concept image."""

    detected_type: str = Field(
        default="unknown",
        description="What the VLM thinks the object is (fence, wall, gate, etc.).",
    )
    materials: list[str] = Field(
        default_factory=list,
        description="List of detected materials (e.g. 'wrought iron', 'wood').",
    )
    style: str = Field(
        default="",
        description="Overall design style (e.g. 'modern minimalist', 'Victorian').",
    )
    color_palette: list[str] = Field(
        default_factory=list,
        description="Dominant colours found in the image.",
    )
    structural_traits: dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Key structural features, e.g. "
            "{'vertical_bars': true, 'horizontal_rails': 2, 'decorative_top': true}."
        ),
    )
    design_notes: str = Field(
        default="",
        description="Free-text notes from the VLM about notable design features.",
    )


# ── VLM prompt ─────────────────────────────────────────────────────────────

_ANALYSIS_PROMPT = """\
You are analysing a concept image of a 3D asset for a landscape design system.
The object is one of: fence, wall, or gate.

Examine the image carefully and return ONLY valid JSON (no markdown, no fences):

{
  "detected_type": "<fence | wall | gate>",
  "materials": ["material1", "material2"],
  "style": "<overall style description>",
  "color_palette": ["#hexcode1", "color_name2"],
  "structural_traits": {
    "vertical_bars": true/false,
    "horizontal_rails": <count or false>,
    "decorative_top": true/false,
    "solid_panels": true/false,
    "lattice_pattern": true/false,
    "columns": true/false,
    "arch": true/false,
    "hinges_visible": true/false,
    "posts_visible": true/false
  },
  "design_notes": "<2-3 sentence description of notable design features>"
}

Be specific about materials — distinguish between wrought iron, cast iron,
aluminium, steel, wood types, stone types, brick, concrete, etc.
For colours, prefer hex codes when possible, or descriptive names.
Return ONLY the JSON object.
"""


# ── Analyzer class ─────────────────────────────────────────────────────────

class ObjectAnalyzer:
    """Analyse a concept image to extract structured design information."""

    def __init__(self, vlm_client: VLMClient | None = None) -> None:
        self._vlm = vlm_client or VLMClient()

    async def analyze(self, image_path: str | Path) -> ObjectAnalysis:
        """Analyse the image at *image_path* and return an :class:`ObjectAnalysis`.

        Falls back to a minimal analysis if the VLM is unreachable or returns
        unparsable output.

        Args:
            image_path: Path to the concept image (PNG/JPEG).

        Returns:
            A validated ``ObjectAnalysis`` instance.
        """
        path = Path(image_path)
        if not path.exists():
            raise FileNotFoundError(f"Image not found: {path}")

        logger.info("Analysing image: %s", path.name)

        try:
            data: dict[str, Any] = await self._vlm.analyze_image_json(
                image_path=str(path),
                prompt=_ANALYSIS_PROMPT,
            )
            analysis = ObjectAnalysis(
                detected_type=data.get("detected_type", "unknown"),
                materials=data.get("materials", []),
                style=data.get("style", ""),
                color_palette=data.get("color_palette", []),
                structural_traits=data.get("structural_traits", {}),
                design_notes=data.get("design_notes", ""),
            )
            logger.info(
                "Analysis complete: type=%s  style=%s  materials=%s",
                analysis.detected_type, analysis.style, analysis.materials,
            )
            return analysis

        except FileNotFoundError:
            raise

        except Exception as exc:
            logger.warning("VLM analysis failed (%s), returning minimal analysis", exc)
            return ObjectAnalysis(
                detected_type="unknown",
                design_notes=f"VLM analysis unavailable: {exc}",
            )
