"""
Jaza AI Server — Parameter Collector
======================================
Determines what physical dimensions and configuration parameters are needed
for a given object type, checks which ones the user has already provided,
fills in smart defaults for the rest, and generates clarifying questions
for any still-missing critical values.

Usage::

    collector = ParameterCollector()
    status = collector.check_parameters(analysis, intent, user_params={})
    # -> status.status == 'complete' | 'needs_input'
"""

from __future__ import annotations

import logging
from typing import Any

from pydantic import BaseModel, Field

from modules.intent_parser import ParsedIntent
from modules.object_analyzer import ObjectAnalysis

logger = logging.getLogger(__name__)


# ── Default Dimensions ─────────────────────────────────────────────────────

_DEFAULTS: dict[str, dict[str, float | str]] = {
    "fence": {
        "height_m": 1.8,
        "width_m": 2.5,        # per segment
        "thickness_m": 0.12,
    },
    "wall": {
        "height_m": 2.0,
        "width_m": 3.0,        # per segment
        "thickness_m": 0.25,
    },
    "gate": {
        "width_m": 3.0,
        "height_m": 2.0,
        "thickness_m": 0.15,
    },
}

# What parameters each type requires
_REQUIRED_PARAMS: dict[str, list[str]] = {
    "fence": ["height_m", "width_m", "thickness_m"],
    "wall": ["height_m", "width_m", "thickness_m"],
    "gate": ["width_m", "height_m"],
}

# Optional parameters per type (we ask if not set but don't block on them)
_OPTIONAL_PARAMS: dict[str, list[str]] = {
    "fence": ["has_gate", "gate_width_m"],
    "wall": ["material"],
    "gate": ["style", "opening_type"],
}

# Human-friendly questions for each parameter
_QUESTIONS: dict[str, str] = {
    "height_m": "What height would you like (in metres)? Default: {default}m",
    "width_m": "What width per segment (in metres)? Default: {default}m",
    "thickness_m": "How thick should it be (in metres)? Default: {default}m",
    "has_gate": "Should the fence include a gate? (yes/no)",
    "gate_width_m": "How wide should the gate opening be (in metres)? Default: 3.0m",
    "material": "Any specific material preference? (e.g. brick, concrete, stone)",
    "style": "Any specific gate style? (e.g. sliding, swing, double)",
    "opening_type": "What opening type? (swing, sliding, bi-fold, manual)",
}


# ── Data Models ────────────────────────────────────────────────────────────

class ParameterStatus(BaseModel):
    """Current state of the parameter collection process."""

    status: str = Field(
        ...,
        description="'complete' if all required params are set, 'needs_input' otherwise.",
    )
    collected: dict[str, Any] = Field(
        default_factory=dict,
        description="All collected parameters (user-supplied + defaults).",
    )
    missing: list[str] = Field(
        default_factory=list,
        description="Names of parameters still missing (required ones only).",
    )
    questions: list[str] = Field(
        default_factory=list,
        description="User-facing questions for missing parameters.",
    )
    defaults_applied: dict[str, Any] = Field(
        default_factory=dict,
        description="Parameters that were auto-filled with default values.",
    )


# ── Collector class ────────────────────────────────────────────────────────

class ParameterCollector:
    """Collect and validate physical parameters for asset generation."""

    def check_parameters(
        self,
        analysis: ObjectAnalysis,
        intent: ParsedIntent,
        user_params: dict[str, Any] | None = None,
    ) -> ParameterStatus:
        """Check which parameters are supplied and which are missing.

        For any missing *required* parameter, a smart default is applied and
        recorded in ``defaults_applied``.  Optional parameters generate
        questions but do not block the pipeline.

        Args:
            analysis: The VLM analysis of the selected concept.
            intent: The parsed user intent.
            user_params: Parameters already provided by the user.

        Returns:
            A :class:`ParameterStatus` describing readiness.
        """
        if user_params is None:
            user_params = {}

        obj_type = intent.object_type
        defaults = dict(_DEFAULTS.get(obj_type, _DEFAULTS["fence"]))
        required = list(_REQUIRED_PARAMS.get(obj_type, _REQUIRED_PARAMS["fence"]))

        collected: dict[str, Any] = {}
        defaults_applied: dict[str, Any] = {}
        missing: list[str] = []
        questions: list[str] = []

        # Merge required parameters: user > analysis hints > defaults
        for param in required:
            if param in user_params:
                collected[param] = user_params[param]
            elif self._extract_from_analysis(analysis, param) is not None:
                collected[param] = self._extract_from_analysis(analysis, param)
            elif param in defaults:
                collected[param] = defaults[param]
                defaults_applied[param] = defaults[param]
            else:
                missing.append(param)
                q = _QUESTIONS.get(param, f"Please specify {param}.")
                questions.append(q.format(default="N/A"))

        # Handle optional parameters — include as questions but don't block
        optional = _OPTIONAL_PARAMS.get(obj_type, [])
        for param in optional:
            if param in user_params:
                collected[param] = user_params[param]
            # Don't add to missing — they're optional

        # Add analysis-derived metadata
        if analysis.materials:
            collected.setdefault("material", analysis.materials)
        collected["object_type"] = obj_type
        collected["style"] = analysis.style or " ".join(intent.style_keywords)

        status = "complete" if not missing else "needs_input"

        logger.info(
            "Parameter check: status=%s  collected=%d  missing=%d  defaults=%d",
            status, len(collected), len(missing), len(defaults_applied),
        )

        return ParameterStatus(
            status=status,
            collected=collected,
            missing=missing,
            questions=questions,
            defaults_applied=defaults_applied,
        )

    def update_parameters(
        self,
        user_input: str,
        current_params: dict[str, Any],
    ) -> ParameterStatus:
        """Parse the user's response to fill in missing parameters.

        Performs simple numeric extraction for dimension values.  Any supplied
        values are merged into *current_params*.

        Args:
            user_input: The user's response (e.g. "2 metres tall").
            current_params: Parameters collected so far.

        Returns:
            Updated :class:`ParameterStatus`.
        """
        import re

        updated = dict(current_params)
        text = user_input.lower()

        # Extract numeric values with unit context
        patterns: list[tuple[str, str]] = [
            (r"height[:\s]*(\d+(?:\.\d+)?)\s*(?:m|metre|meter)?", "height_m"),
            (r"(\d+(?:\.\d+)?)\s*(?:m|metre|meter)?\s*(?:tall|high|height)", "height_m"),
            (r"width[:\s]*(\d+(?:\.\d+)?)\s*(?:m|metre|meter)?", "width_m"),
            (r"(\d+(?:\.\d+)?)\s*(?:m|metre|meter)?\s*(?:wide|width)", "width_m"),
            (r"thick(?:ness)?[:\s]*(\d+(?:\.\d+)?)\s*(?:m|metre|meter|cm)?", "thickness_m"),
            (r"(\d+(?:\.\d+)?)\s*(?:m|metre|meter)?\s*thick", "thickness_m"),
        ]

        for pattern, param_name in patterns:
            match = re.search(pattern, text)
            if match:
                value = float(match.group(1))
                # If thickness looks like cm (>1.0), convert
                if param_name == "thickness_m" and value > 1.0:
                    value = value / 100.0
                updated[param_name] = value

        # Boolean params
        if "gate" in text:
            if any(w in text for w in ("yes", "include", "want", "add")):
                updated["has_gate"] = True
            elif any(w in text for w in ("no", "without", "don't", "none")):
                updated["has_gate"] = False

        # Re-check completeness
        obj_type = updated.get("object_type", "fence")
        required = _REQUIRED_PARAMS.get(obj_type, _REQUIRED_PARAMS["fence"])
        missing = [p for p in required if p not in updated]
        questions = []
        defaults = _DEFAULTS.get(obj_type, _DEFAULTS["fence"])

        for param in missing:
            q = _QUESTIONS.get(param, f"Please specify {param}.")
            default_val = defaults.get(param, "N/A")
            questions.append(q.format(default=default_val))

        status = "complete" if not missing else "needs_input"

        return ParameterStatus(
            status=status,
            collected=updated,
            missing=missing,
            questions=questions,
            defaults_applied={},
        )

    # ── Helpers ────────────────────────────────────────────────────────

    @staticmethod
    def _extract_from_analysis(analysis: ObjectAnalysis, param: str) -> Any:
        """Try to derive a parameter value from the VLM analysis.

        Currently a no-op that returns ``None`` — the VLM doesn't reliably
        output exact metric dimensions.  Reserved for future enhancement.
        """
        # Future: use structural_traits to infer dimensions
        return None
