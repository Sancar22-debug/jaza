"""
Jaza AI Server — Image-First Guided Asset Creation
====================================================
FastAPI server for the new Jaza pipeline:

    User Request → Concept Images → Selection/Refinement → Analysis
    → Parameters → 3D Generation → Mesh Cleanup → Placement

v2 API endpoints coexist with legacy /api/design for backward compat.
"""

import os
import json
import re
import logging
import time
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional, Any

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# ── Configuration ───────────────────────────────────────────────────────────

PORT = 8100
OUTPUT_DIR = Path(__file__).parent / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
logger = logging.getLogger("jaza-ai")

# ── Env Loading ─────────────────────────────────────────────────────────────


def _load_env_file() -> None:
    """Load variables from .env file into os.environ (without overwriting)."""
    env_file = Path(__file__).parent / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip("\"'")
        if key and key not in os.environ:
            os.environ[key] = value


# ── Robust JSON Extraction (reused from legacy server) ──────────────────────


def _extract_json_block(raw_text: str) -> str | None:
    """Extract the outermost JSON object/array using brace counting."""
    text = raw_text.strip()
    if not text:
        return None
    text = re.sub(r"^json\s*", "", text, flags=re.IGNORECASE)

    first_brace = text.find("{")
    first_bracket = text.find("[")

    if first_brace == -1 and first_bracket == -1:
        return None

    if first_brace == -1:
        start = first_bracket
    elif first_bracket == -1:
        start = first_brace
    else:
        start = min(first_brace, first_bracket)

    depth = 0
    in_string = False
    escape_next = False
    end = -1

    for i, ch in enumerate(text[start:], start=start):
        if escape_next:
            escape_next = False
            continue
        if ch == "\\":
            escape_next = True
            continue
        if ch == '"' and not in_string:
            in_string = True
            continue
        if ch == '"' and in_string:
            in_string = False
            continue
        if in_string:
            continue
        if ch in "{[":
            depth += 1
        elif ch in "}]":
            depth -= 1
            if depth == 0:
                end = i
                break

    if end == -1:
        return None
    return text[start : end + 1]


def _clean_json_text(text: str) -> str:
    """Strip markdown fences, trailing commas, and other JSON poisons."""
    text = re.sub(r"```json\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"```\s*", "", text)
    text = text.replace("`", "")
    text = re.sub(r",(\s*[}\]])", r"\1", text)
    return text.strip()


def _safe_json_parse(raw_text: str) -> dict:
    """Robustly parse JSON from potentially messy LLM output."""
    try:
        return json.loads(raw_text)
    except json.JSONDecodeError:
        pass

    block = _extract_json_block(raw_text)
    if block:
        block = _clean_json_text(block)
        try:
            return json.loads(block)
        except json.JSONDecodeError:
            pass

    cleaned = _clean_json_text(raw_text)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    raise json.JSONDecodeError(
        "Could not extract valid JSON from LLM response", raw_text, 0
    )


# ── Pipeline Singletons ────────────────────────────────────────────────────

# These are initialized in the lifespan context manager
_pipeline = None
_session_manager = None
_model_manager = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize all AI modules on startup, clean up on shutdown."""
    global _pipeline, _session_manager, _model_manager

    _load_env_file()
    logger.info("🚀 Jaza AI Server starting up...")

    # Import modules (deferred to avoid import errors before deps installed)
    from models.llm_client import LLMClient
    from models.vlm_client import VLMClient
    from models.model_manager import ModelManager
    from pipeline.session import SessionManager
    from pipeline.asset_pipeline import AssetPipeline

    # Create singletons
    _session_manager = SessionManager()
    _model_manager = ModelManager.get_instance()

    llm = LLMClient()
    vlm = VLMClient()

    _pipeline = AssetPipeline(
        session_manager=_session_manager,
        llm_client=llm,
        vlm_client=vlm,
        model_manager=_model_manager,
    )

    logger.info("✅ Jaza AI Server ready on port %d", PORT)
    logger.info("   Pipeline modules loaded: LLM, VLM, ModelManager")
    logger.info("   Output directory: %s", OUTPUT_DIR)

    yield

    # Shutdown
    logger.info("🛑 Jaza AI Server shutting down...")
    if _model_manager:
        _model_manager.unload_current()


# ── FastAPI App ─────────────────────────────────────────────────────────────

app = FastAPI(
    title="Jaza AI Land Designer",
    description="Image-first guided asset creation for landscape design",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve generated outputs as static files
app.mount("/outputs", StaticFiles(directory=str(OUTPUT_DIR)), name="outputs")


# ── Request / Response Models ───────────────────────────────────────────────


class ChatRequest(BaseModel):
    session_id: str | None = None
    message: str


class ConceptSelectRequest(BaseModel):
    session_id: str
    concept_id: str


class ConceptRefineRequest(BaseModel):
    session_id: str
    refinement: str


class ParameterSubmitRequest(BaseModel):
    session_id: str
    parameters: dict[str, Any]


class GenerateRequest(BaseModel):
    session_id: str


class LegacyDesignRequest(BaseModel):
    prompt: str
    scene_context: dict = {}


class LegacyDesignImageRequest(BaseModel):
    prompt: str
    scene_context: dict = {}


# ── v2 API Endpoints ───────────────────────────────────────────────────────


@app.get("/api/v2/health")
async def health_v2():
    """System health check with GPU and model info."""
    import torch

    gpu_info = {}
    if torch.cuda.is_available():
        gpu_info = {
            "name": torch.cuda.get_device_name(0),
            "vram_total_mb": round(
                torch.cuda.get_device_properties(0).total_memory / 1024**2
            ),
            "vram_used_mb": round(torch.cuda.memory_allocated(0) / 1024**2),
            "vram_cached_mb": round(torch.cuda.memory_reserved(0) / 1024**2),
        }

    # Check Ollama connectivity
    ollama_status = "unknown"
    try:
        import httpx

        async with httpx.AsyncClient(timeout=5) as client:
            r = await client.get("http://localhost:11434/api/tags")
            if r.status_code == 200:
                models = [m["name"] for m in r.json().get("models", [])]
                ollama_status = f"online ({len(models)} models: {', '.join(models[:5])})"
            else:
                ollama_status = f"error (status {r.status_code})"
    except Exception as e:
        ollama_status = f"offline ({e})"

    return {
        "status": "healthy",
        "version": "2.0.0",
        "gpu": gpu_info,
        "cuda_available": torch.cuda.is_available(),
        "ollama": ollama_status,
        "active_sessions": len(_session_manager.list_sessions()) if _session_manager else 0,
        "loaded_model": _model_manager._current_model_name if _model_manager else None,
    }


@app.post("/api/v2/session/create")
async def create_session():
    """Create a new pipeline session."""
    if not _session_manager:
        raise HTTPException(500, "Server not initialized")
    session = _session_manager.create_session()
    return {"session_id": session.id, "state": session.state}


@app.get("/api/v2/session/{session_id}")
async def get_session(session_id: str):
    """Get current session state."""
    if not _session_manager:
        raise HTTPException(500, "Server not initialized")
    session = _session_manager.get_session(session_id)
    if session is None:
        raise HTTPException(404, f"Session '{session_id}' not found")
    return session.model_dump()


@app.post("/api/v2/chat")
async def chat(request: ChatRequest):
    """Main chat endpoint — routes through the pipeline state machine."""
    if not _pipeline or not _session_manager:
        raise HTTPException(500, "Server not initialized")

    # Create session if not provided
    session_id = request.session_id
    if not session_id:
        session = _session_manager.create_session()
        session_id = session.id

    # Verify session exists
    if _session_manager.get_session(session_id) is None:
        session = _session_manager.create_session()
        session_id = session.id

    start = time.time()
    response = await _pipeline.process_message(session_id, request.message)
    elapsed = time.time() - start

    logger.info(
        "💬 Chat response (%.1fs): session=%s state=%s",
        elapsed,
        session_id[:12],
        response.state,
    )

    return response.model_dump()


@app.post("/api/v2/concepts/select")
async def select_concept(request: ConceptSelectRequest):
    """Select a concept image and proceed to analysis."""
    if not _pipeline:
        raise HTTPException(500, "Server not initialized")

    response = await _pipeline.select_concept(request.session_id, request.concept_id)
    return response.model_dump()


@app.post("/api/v2/concepts/refine")
async def refine_concepts(request: ConceptRefineRequest):
    """Request concept refinement with new instructions."""
    if not _pipeline:
        raise HTTPException(500, "Server not initialized")

    response = await _pipeline.refine_concepts(request.session_id, request.refinement)
    return response.model_dump()


@app.post("/api/v2/parameters")
async def submit_parameters(request: ParameterSubmitRequest):
    """Submit collected parameters for 3D generation."""
    if not _pipeline:
        raise HTTPException(500, "Server not initialized")

    response = await _pipeline.submit_parameters(
        request.session_id, request.parameters
    )
    return response.model_dump()


@app.post("/api/v2/generate-3d")
async def generate_3d(request: GenerateRequest):
    """Trigger 3D generation explicitly."""
    if not _pipeline:
        raise HTTPException(500, "Server not initialized")

    response = await _pipeline.trigger_3d_generation(request.session_id)
    return response.model_dump()


@app.get("/api/v2/assets")
async def list_assets():
    """List all generated assets."""
    from config import OUTPUT_METADATA_DIR

    assets = []
    if OUTPUT_METADATA_DIR.exists():
        for f in OUTPUT_METADATA_DIR.glob("*.json"):
            try:
                assets.append(json.loads(f.read_text()))
            except Exception:
                pass
    return {"assets": assets, "count": len(assets)}


@app.get("/api/v2/assets/{asset_id}")
async def get_asset(asset_id: str):
    """Get specific asset metadata."""
    from config import OUTPUT_METADATA_DIR

    path = OUTPUT_METADATA_DIR / f"{asset_id}.json"
    if not path.exists():
        raise HTTPException(404, f"Asset '{asset_id}' not found")
    return json.loads(path.read_text())


# ── Legacy API Endpoints (backward compat) ─────────────────────────────────


@app.get("/api/health")
async def health_legacy():
    """Legacy health endpoint."""
    return await health_v2()


@app.post("/api/design")
async def design_legacy(request: LegacyDesignRequest):
    """Legacy design endpoint — maps to the new pipeline.

    For backward compatibility with the old frontend.
    Starts a new session, processes the message, and returns the result.
    """
    if not _pipeline or not _session_manager:
        raise HTTPException(500, "Server not initialized")

    session = _session_manager.create_session()
    response = await _pipeline.process_message(session.id, request.prompt)

    # Map to legacy response format
    return {
        "thinking": f"Pipeline state: {response.state}",
        "message": response.message,
        "environmental_settings": {},
        "generation_queue": [],
        "session_id": response.session_id,
        "pipeline_response": response.model_dump(),
    }


@app.post("/api/design-with-image")
async def design_with_image_legacy(
    prompt: str = Form(""),
    scene_context: str = Form("{}"),
    image: UploadFile = File(None),
):
    """Legacy image design endpoint."""
    if not _pipeline or not _session_manager:
        raise HTTPException(500, "Server not initialized")

    session = _session_manager.create_session()
    image_data = None
    if image:
        image_data = await image.read()

    response = await _pipeline.process_message(
        session.id, prompt or "Design based on this image", image_data=image_data
    )

    return {
        "thinking": f"Pipeline state: {response.state}",
        "message": response.message,
        "environmental_settings": {},
        "generation_queue": [],
        "session_id": response.session_id,
        "pipeline_response": response.model_dump(),
    }


# ── Main ────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "server:app",
        host="0.0.0.0",
        port=PORT,
        reload=False,
        log_level="info",
    )
