"""
Jaza AI Server — Selection Manager
====================================
Manages the concept-selection and refinement loop.  When the user reviews a
batch of concept images they can:

- **Approve** one concept (e.g. "I like #2", "select the third one")
- **Refine** the batch (e.g. "make it more rustic", "add gold accents")
- Express something **unclear**, in which case we ask for clarification.

The LLM is used to interpret ambiguous natural-language selections.

Usage::

    mgr = SelectionManager()
    result = await mgr.process_selection("the second one looks great", session_id="abc123")
"""

from __future__ import annotations

import logging
import re
from typing import Any

from pydantic import BaseModel, Field

from models.llm_client import LLMClient

logger = logging.getLogger(__name__)


# ── Data Models ────────────────────────────────────────────────────────────

class SelectionResult(BaseModel):
    """Outcome of a user selection / refinement utterance."""

    action: str = Field(
        ...,
        description="One of: 'approve', 'refine', 'unclear'.",
    )
    selected_concept_id: str | None = Field(
        default=None,
        description="ID/index of the selected concept (set when action='approve').",
    )
    refinement_prompt: str | None = Field(
        default=None,
        description="Extracted refinement instruction (set when action='refine').",
    )
    message: str = Field(
        default="",
        description="Human-readable response to send back to the user.",
    )


# ── System prompt for selection parsing ────────────────────────────────────

_SYSTEM_PROMPT = """\
You are a selection-interpretation engine for a design tool.

The user is looking at concept images numbered 1 through N.
Given the user's message, determine their intent and return ONLY valid JSON:

{
  "action": "<approve | refine | unclear>",
  "selected_index": <1-based integer or null>,
  "refinement_prompt": "<string or null>",
  "message": "<friendly response to user>"
}

Rules:
- "approve": user clearly selects a specific concept.
  • Parse ordinal words: "first"=1, "second"=2, "third"=3, "fourth"=4, "last"=N.
  • Parse "#2", "number 2", "option 2", "the 2nd" → selected_index=2.
  • Set refinement_prompt to null.
- "refine": user wants changes but hasn't approved any specific concept.
  • Extract the refinement instruction into refinement_prompt.
  • Set selected_index to null.
- "unclear": not enough information to determine action.
  • Ask the user to clarify in the message field.

Return ONLY the JSON object. No markdown fences, no explanation.
"""


# ── Manager class ──────────────────────────────────────────────────────────

class SelectionManager:
    """Interpret user feedback on concept batches."""

    def __init__(self, llm_client: LLMClient | None = None) -> None:
        self._llm = llm_client or LLMClient()
        # Per-session state: maps session_id → list of concept IDs
        self._session_concepts: dict[str, list[str]] = {}

    def register_concepts(self, session_id: str, concept_ids: list[str]) -> None:
        """Register the concept IDs for a session so index→ID mapping works."""
        self._session_concepts[session_id] = list(concept_ids)
        logger.debug("Registered %d concepts for session %s", len(concept_ids), session_id)

    async def process_selection(
        self,
        user_input: str,
        session_id: str,
    ) -> SelectionResult:
        """Interpret the user's selection or refinement request.

        Args:
            user_input: The user's natural-language message.
            session_id: Current session identifier.

        Returns:
            A :class:`SelectionResult` describing the user's intent.
        """
        logger.info("Processing selection for session %s: %.100s…", session_id, user_input)

        try:
            data: dict[str, Any] = await self._llm.generate_json(
                prompt=user_input,
                system_prompt=_SYSTEM_PROMPT,
            )
            return self._build_result(data, session_id)

        except Exception as exc:
            logger.warning("LLM selection parsing failed (%s), using regex fallback", exc)
            return self._regex_fallback(user_input, session_id)

    # ── Result builder ─────────────────────────────────────────────────

    def _build_result(self, data: dict[str, Any], session_id: str) -> SelectionResult:
        """Convert raw LLM JSON into a validated :class:`SelectionResult`."""
        action = data.get("action", "unclear")
        if action not in ("approve", "refine", "unclear"):
            action = "unclear"

        selected_index: int | None = data.get("selected_index")
        selected_id: str | None = None

        if action == "approve" and selected_index is not None:
            concept_ids = self._session_concepts.get(session_id, [])
            idx = int(selected_index) - 1  # 1-based → 0-based
            if 0 <= idx < len(concept_ids):
                selected_id = concept_ids[idx]
            else:
                selected_id = f"concept_{selected_index}"

        return SelectionResult(
            action=action,
            selected_concept_id=selected_id,
            refinement_prompt=data.get("refinement_prompt"),
            message=data.get("message", ""),
        )

    # ── Regex fallback ─────────────────────────────────────────────────

    def _regex_fallback(self, user_input: str, session_id: str) -> SelectionResult:
        """Simple pattern-matching when the LLM is unavailable."""
        text = user_input.lower().strip()

        # Ordinal / number patterns
        ordinals = {
            "first": 1, "1st": 1,
            "second": 2, "2nd": 2,
            "third": 3, "3rd": 3,
            "fourth": 4, "4th": 4,
        }

        # Check ordinals
        for word, idx in ordinals.items():
            if word in text:
                return self._approve(idx, session_id)

        # Check "select N", "#N", "number N", "option N"
        match = re.search(r"(?:select|#|number|option|pick)\s*(\d+)", text)
        if match:
            return self._approve(int(match.group(1)), session_id)

        # Check "I like N" / "like #N"
        match = re.search(r"like\s*#?(\d+)", text)
        if match:
            return self._approve(int(match.group(1)), session_id)

        # Refinement keywords
        refinement_cues = [
            "make it", "add", "more", "less", "change", "try",
            "darker", "lighter", "bigger", "smaller", "different",
        ]
        if any(cue in text for cue in refinement_cues):
            return SelectionResult(
                action="refine",
                refinement_prompt=user_input,
                message="Got it — I'll refine the concepts with your feedback.",
            )

        return SelectionResult(
            action="unclear",
            message=(
                "I'm not sure which concept you'd like. Could you say something "
                "like 'I like #2' or 'make it more rustic'?"
            ),
        )

    def _approve(self, index: int, session_id: str) -> SelectionResult:
        """Build an approval result for a 1-based *index*."""
        concept_ids = self._session_concepts.get(session_id, [])
        idx = index - 1
        if 0 <= idx < len(concept_ids):
            cid = concept_ids[idx]
        else:
            cid = f"concept_{index}"

        return SelectionResult(
            action="approve",
            selected_concept_id=cid,
            message=f"Great choice! I'll proceed with concept #{index}.",
        )
