"""
Jaza AI Server — Intent Parser
===============================
Parses a user's natural-language request into a structured ``ParsedIntent``
using the local Ollama LLM.  The LLM is prompted to extract object type,
style keywords, placement semantics, repeatability, and modular parts so
downstream modules can act on a clean, typed representation.

Usage::

    parser = IntentParser()
    intent = await parser.parse("I want a wrought-iron fence around my garden")
"""

from __future__ import annotations

import logging
from typing import Any

from pydantic import BaseModel, Field

from models.llm_client import LLMClient

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class ParsedIntent(BaseModel):
    """Structured representation of what the user wants to create."""

    object_type: str = Field(
        ...,
        description="Primary object type: 'fence', 'wall', or 'gate'.",
    )
    style_keywords: list[str] = Field(
        default_factory=list,
        description="Visual / material style cues extracted from the request.",
    )
    placement_type: str = Field(
        default="standalone",
        description="How the asset will be placed: boundary | entrance | decoration | standalone.",
    )
    is_repeatable: bool = Field(
        default=False,
        description="Whether the asset should tile/repeat along a path.",
    )
    modular_parts: list[str] = Field(
        default_factory=list,
        description="Sub-components needed, e.g. ['segment', 'corner_post', 'gate'].",
    )
    raw_request: str = Field(
        ...,
        description="The original user message, preserved for context.",
    )


# ── System prompt for intent extraction ────────────────────────────────────

_SYSTEM_PROMPT = """\
You are a structured-data extraction engine for a 3D landscape design system.

Given a user's request, extract the following fields and return ONLY valid JSON
(no markdown, no explanation):

{
  "object_type": "<fence | wall | gate>",
  "style_keywords": ["keyword1", "keyword2"],
  "placement_type": "<boundary | entrance | decoration | standalone>",
  "is_repeatable": true/false,
  "modular_parts": ["segment", "corner_post", "gate"]
}

Rules:
- object_type MUST be one of: fence, wall, gate.
- style_keywords: extract ALL visual descriptors (material, colour, era, style).
  Examples: "wrought iron", "modern", "rustic", "stone", "white picket", "gold".
- placement_type:
    • "boundary" for fences/walls that surround a property or area.
    • "entrance" for gates or entryway structures.
    • "decoration" for ornamental / accent pieces.
    • "standalone" if unclear or a single free-standing object.
- is_repeatable: true for objects that tile (fence segments, wall panels). false for singular items.
- modular_parts: list the sub-components the asset should include.
    • Fences typically need: ["segment", "post", "corner_post"].
    • Walls typically need: ["segment", "end_cap"].
    • Gates typically need: ["gate_panel", "gate_post"].
    • Add "gate" to fence/wall parts if the user mentions a gate.

If the user message is ambiguous or doesn't clearly describe one of the three
object types, choose the closest match and include your best guesses.
Return ONLY the JSON object.
"""


# ── Parser class ───────────────────────────────────────────────────────────

class IntentParser:
    """Parse a user's natural-language request into a :class:`ParsedIntent`."""

    def __init__(self, llm_client: LLMClient | None = None) -> None:
        self._llm = llm_client or LLMClient()

    async def parse(self, user_message: str) -> ParsedIntent:
        """Analyse *user_message* and return a structured :class:`ParsedIntent`.

        If the LLM returns unparsable output the method falls back to simple
        keyword heuristics so the pipeline never hard-fails.

        Args:
            user_message: Free-form text from the user.

        Returns:
            A validated ``ParsedIntent`` instance.
        """
        logger.info("Parsing intent from: %.120s…", user_message)

        try:
            data: dict = await self._llm.generate_json(
                prompt=user_message,
                system_prompt=_SYSTEM_PROMPT,
            )
            intent = ParsedIntent(
                object_type=self._normalise_type(data.get("object_type", "")),
                style_keywords=data.get("style_keywords", []),
                placement_type=data.get("placement_type", "standalone"),
                is_repeatable=bool(data.get("is_repeatable", False)),
                modular_parts=data.get("modular_parts", []),
                raw_request=user_message,
            )
            logger.info("Parsed intent: type=%s  placement=%s", intent.object_type, intent.placement_type)
            return intent

        except Exception as exc:
            logger.warning("LLM intent parsing failed (%s), falling back to heuristics", exc)
            return self._heuristic_fallback(user_message)

    # ── Fallback heuristics ────────────────────────────────────────────

    @staticmethod
    def _normalise_type(raw: str) -> str:
        """Map a raw type string to one of the canonical types."""
        raw_lower = raw.strip().lower()
        for canonical in ("fence", "wall", "gate"):
            if canonical in raw_lower:
                return canonical
        return "fence"  # default

    @staticmethod
    def _heuristic_fallback(user_message: str) -> ParsedIntent:
        """Keyword-based extraction when the LLM is unavailable or fails."""
        msg = user_message.lower()

        # Determine object type
        if "gate" in msg:
            obj_type = "gate"
        elif "wall" in msg:
            obj_type = "wall"
        else:
            obj_type = "fence"

        # Determine placement
        if any(w in msg for w in ("around", "surround", "boundary", "perimeter")):
            placement = "boundary"
        elif any(w in msg for w in ("entrance", "entry", "driveway")):
            placement = "entrance"
        elif any(w in msg for w in ("decorat", "ornament", "accent")):
            placement = "decoration"
        else:
            placement = "standalone"

        # Repeatable?
        is_repeatable = obj_type in ("fence", "wall")

        # Style keywords — grab adjectives-ish tokens
        style_words: list[str] = []
        style_bank = [
            "modern", "rustic", "wrought iron", "wooden", "wood", "metal",
            "stone", "brick", "picket", "white", "black", "gold", "luxury",
            "minimalist", "industrial", "traditional", "ornate", "glass",
            "concrete", "bamboo", "classical", "victorian", "contemporary",
        ]
        for kw in style_bank:
            if kw in msg:
                style_words.append(kw)

        # Modular parts
        parts: list[str] = []
        if obj_type == "fence":
            parts = ["segment", "post", "corner_post"]
        elif obj_type == "wall":
            parts = ["segment", "end_cap"]
        elif obj_type == "gate":
            parts = ["gate_panel", "gate_post"]
        if "gate" in msg and obj_type != "gate":
            parts.append("gate")

        return ParsedIntent(
            object_type=obj_type,
            style_keywords=style_words,
            placement_type=placement,
            is_repeatable=is_repeatable,
            modular_parts=parts,
            raw_request=user_message,
        )
