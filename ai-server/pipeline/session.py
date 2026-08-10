"""
Jaza AI Server — Pipeline Session State Machine
=================================================
Tracks user conversations through the guided asset-creation pipeline.

Each session progresses through states:

    IDLE → PARSING → GENERATING_CONCEPTS → AWAITING_SELECTION
    AWAITING_SELECTION → GENERATING_CONCEPTS (refine) or → ANALYZING
    ANALYZING → COLLECTING_PARAMS
    COLLECTING_PARAMS → GENERATING_3D → CLEANING_MESH → PLACING → DONE

Storage is in-memory (dict).  Swap for Redis / DB later.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from enum import StrEnum
from threading import Lock
from typing import Any

from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)


# ── Session States ──────────────────────────────────────────────────────────


class SessionState(StrEnum):
    """Every state a pipeline session can be in."""

    IDLE = "idle"
    PARSING = "parsing"
    GENERATING_CONCEPTS = "generating_concepts"
    AWAITING_SELECTION = "awaiting_selection"
    ANALYZING = "analyzing"
    COLLECTING_PARAMS = "collecting_params"
    GENERATING_3D = "generating_3d"
    CLEANING_MESH = "cleaning_mesh"
    PLACING = "placing"
    DONE = "done"
    ERROR = "error"


# ── Session Model ──────────────────────────────────────────────────────────


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Session(BaseModel):
    """Immutable-ish snapshot of a pipeline session.

    Attributes:
        id:                  Unique session identifier (UUID4).
        state:               Current pipeline state.
        created_at:          ISO-8601 timestamp of creation.
        updated_at:          ISO-8601 timestamp of last mutation.
        intent:              Parsed user intent (from the LLM).
        concepts:            List of generated concept images (dicts with path, prompt, etc.).
        selected_concept:    The concept the user chose.
        cleaned_image_path:  Path to the background-removed version of the selected concept.
        analysis:            VLM analysis of the selected concept image.
        parameters:          Collected generation parameters (dimensions, style, material …).
        mesh_result:         Result of the 3D mesh generation step.
        asset_metadata:      Final asset metadata for the scene.
        placement_plan:      Where & how the asset will be placed in the scene.
        error:               Human-readable error message (set when state == ERROR).
        iteration:           How many concept-generation rounds have occurred (starts at 0).
    """

    id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    state: SessionState = SessionState.IDLE
    created_at: str = Field(default_factory=_utcnow_iso)
    updated_at: str = Field(default_factory=_utcnow_iso)
    intent: dict[str, Any] | None = None
    concepts: list[dict[str, Any]] = Field(default_factory=list)
    selected_concept: dict[str, Any] | None = None
    cleaned_image_path: str | None = None
    analysis: dict[str, Any] | None = None
    parameters: dict[str, Any] = Field(default_factory=dict)
    mesh_result: dict[str, Any] | None = None
    asset_metadata: dict[str, Any] | None = None
    placement_plan: dict[str, Any] | None = None
    error: str | None = None
    iteration: int = 0


# ── Session Manager ────────────────────────────────────────────────────────


class SessionManager:
    """Thread-safe, in-memory session store."""

    def __init__(self) -> None:
        self._sessions: dict[str, Session] = {}
        self._lock = Lock()

    # ── CRUD ────────────────────────────────────────────────────────────

    def create_session(self) -> Session:
        """Create a brand-new session in IDLE state and return it."""
        session = Session()
        with self._lock:
            self._sessions[session.id] = session
        logger.info("📋 Session created: %s", session.id[:12])
        return session

    def get_session(self, session_id: str) -> Session | None:
        """Return the session or ``None`` if it doesn't exist."""
        with self._lock:
            return self._sessions.get(session_id)

    def update_session(self, session_id: str, **kwargs: Any) -> Session:
        """Apply arbitrary field updates to an existing session.

        Args:
            session_id: The session to update.
            **kwargs: Field names → new values.

        Returns:
            The updated ``Session``.

        Raises:
            KeyError: If no session with *session_id* exists.
        """
        with self._lock:
            session = self._sessions.get(session_id)
            if session is None:
                raise KeyError(f"Session not found: {session_id}")

            # Build an updated copy
            data = session.model_dump()
            data.update(kwargs)
            data["updated_at"] = _utcnow_iso()
            updated = Session(**data)
            self._sessions[session_id] = updated
            return updated

    def list_sessions(self) -> list[Session]:
        """Return all sessions (most-recently-updated first)."""
        with self._lock:
            return sorted(
                self._sessions.values(),
                key=lambda s: s.updated_at,
                reverse=True,
            )

    def delete_session(self, session_id: str) -> bool:
        """Delete a session.  Returns ``True`` if it existed."""
        with self._lock:
            return self._sessions.pop(session_id, None) is not None
