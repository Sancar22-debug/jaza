"""
Jaza AI Server — Concept Image Generator
==========================================
Generates concept images for a parsed intent using SDXL Turbo via the
:class:`ModelManager`.  Produces a batch of isolated product-shot renders
that the user can browse, approve, or request refinements on.

Usage::

    gen = ConceptGenerator()
    batch = await gen.generate(intent, session_id="abc123")
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from config import (
    CONCEPT_IMAGE_COUNT,
    CONCEPT_IMAGE_SIZE,
    OUTPUT_CONCEPTS_DIR,
    SDXL_DEFAULT_NEGATIVE_PROMPT,
    SDXL_GUIDANCE_SCALE,
    SDXL_NUM_INFERENCE_STEPS,
)
from models.model_manager import ModelManager
from modules.intent_parser import ParsedIntent

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class ConceptImage(BaseModel):
    """A single generated concept image."""

    id: str = Field(..., description="Unique concept identifier.")
    path: str = Field(..., description="Absolute path to the full-size image.")
    thumbnail_path: str = Field(..., description="Absolute path to the thumbnail.")


class ConceptBatch(BaseModel):
    """A batch of concept images returned from a generation run."""

    session_id: str
    concepts: list[ConceptImage] = Field(default_factory=list)
    prompt_used: str = ""
    iteration: int = 1


# ── Generator ──────────────────────────────────────────────────────────────

class ConceptGenerator:
    """Generate concept images for a :class:`ParsedIntent` using SDXL Turbo."""

    def __init__(self) -> None:
        self._manager = ModelManager.get_instance()

    # ── Public API ─────────────────────────────────────────────────────

    async def generate(
        self,
        intent: ParsedIntent,
        session_id: str,
        refinement_context: dict[str, Any] | None = None,
    ) -> ConceptBatch:
        """Generate a batch of concept images for the given *intent*.

        Args:
            intent: The parsed user intent.
            session_id: Unique session identifier for file organisation.
            refinement_context: Optional dict with ``refinement_prompt`` and
                ``iteration`` keys when the user is refining a previous batch.

        Returns:
            A :class:`ConceptBatch` containing paths to generated images.
        """
        iteration = 1
        if refinement_context:
            iteration = refinement_context.get("iteration", 1)

        prompt = self._build_prompt(intent, refinement_context)
        negative = SDXL_DEFAULT_NEGATIVE_PROMPT

        logger.info(
            "Generating %d concepts  |  session=%s  iter=%d",
            CONCEPT_IMAGE_COUNT, session_id, iteration,
        )
        logger.debug("Prompt: %s", prompt)

        # Ensure session output directory exists
        session_dir = OUTPUT_CONCEPTS_DIR / session_id
        session_dir.mkdir(parents=True, exist_ok=True)

        try:
            pipe = self._manager.load_sdxl()
            concepts: list[ConceptImage] = []

            for idx in range(CONCEPT_IMAGE_COUNT):
                concept_id = f"concept_{iteration}_{idx + 1}_{uuid.uuid4().hex[:8]}"
                image_path = session_dir / f"{concept_id}.png"
                thumb_path = session_dir / f"{concept_id}_thumb.png"

                result = pipe(
                    prompt=prompt,
                    negative_prompt=negative,
                    num_inference_steps=SDXL_NUM_INFERENCE_STEPS,
                    guidance_scale=SDXL_GUIDANCE_SCALE,
                    width=CONCEPT_IMAGE_SIZE[0],
                    height=CONCEPT_IMAGE_SIZE[1],
                )

                image = result.images[0]
                image.save(str(image_path))

                # Generate thumbnail (256×256)
                thumb = image.copy()
                thumb.thumbnail((256, 256))
                thumb.save(str(thumb_path))

                concepts.append(ConceptImage(
                    id=concept_id,
                    path=str(image_path),
                    thumbnail_path=str(thumb_path),
                ))

                logger.info("  ✅ Generated concept %d/%d: %s", idx + 1, CONCEPT_IMAGE_COUNT, concept_id)

            return ConceptBatch(
                session_id=session_id,
                concepts=concepts,
                prompt_used=prompt,
                iteration=iteration,
            )

        except Exception as exc:
            logger.error("❌ Concept generation failed: %s", exc)
            raise

        finally:
            self._manager.unload_current()

    # ── Prompt building ────────────────────────────────────────────────

    @staticmethod
    def _build_prompt(
        intent: ParsedIntent,
        refinement_context: dict[str, Any] | None = None,
    ) -> str:
        """Build an SDXL-optimised prompt from a parsed intent.

        The prompt targets an isolated product shot on a plain white background
        — ideal for downstream background removal and 3D reconstruction.
        """
        style = " ".join(intent.style_keywords) if intent.style_keywords else ""
        obj = intent.object_type

        base = (
            f"single isolated {style} {obj}, "
            "catalog render, plain white background, product photography, "
            "centered, high detail, no environment, no people, "
            "game-ready 3d asset, clean topology, quad-friendly geometry, "
            "physically based rendering, production quality"
        )

        if refinement_context and refinement_context.get("refinement_prompt"):
            refinement = refinement_context["refinement_prompt"]
            base = f"{base}, {refinement}"

        return base
