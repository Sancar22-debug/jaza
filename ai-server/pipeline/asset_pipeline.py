"""
Jaza AI Server — Asset Pipeline Orchestrator
==============================================
Drives the full asset-creation state machine:

    IDLE → PARSING → GENERATING_CONCEPTS → AWAITING_SELECTION
    AWAITING_SELECTION → GENERATING_CONCEPTS (refine) | → ANALYZING
    ANALYZING → COLLECTING_PARAMS
    COLLECTING_PARAMS → GENERATING_3D → CLEANING_MESH → PLACING → DONE

Each transition delegates to the appropriate model/module wrapper.
The pipeline is fully async and returns ``PipelineResponse`` at every step
so the frontend always knows what happened and what to expect next.
"""

from __future__ import annotations

import logging
import traceback
from typing import Any

from pydantic import BaseModel, Field

from pipeline.session import Session, SessionManager, SessionState

logger = logging.getLogger(__name__)


# ── Pipeline Response ──────────────────────────────────────────────────────


class PipelineResponse(BaseModel):
    """Serialisable response returned to the frontend after every pipeline step.

    Attributes:
        session_id: The session this response belongs to.
        state:      Current session state *after* this step.
        message:    Human-friendly status message.
        concepts:   If state==AWAITING_SELECTION, a list of concept dicts
                    ``{"id": ..., "image_path": ..., "prompt": ...}``.
        questions:  If state==COLLECTING_PARAMS, a list of parameter questions.
        asset:      If state==DONE, the final asset metadata dict.
        placement:  If state==DONE, the placement plan dict.
        error:      Non-``None`` when state==ERROR.
    """

    session_id: str
    state: str
    message: str
    concepts: list[dict[str, Any]] | None = None
    questions: list[str] | None = None
    asset: dict[str, Any] | None = None
    placement: dict[str, Any] | None = None
    error: str | None = None


# ── Pipeline Orchestrator ──────────────────────────────────────────────────


class AssetPipeline:
    """Main pipeline orchestrator.

    Instantiated once at server startup with references to all module
    wrappers (LLM, VLM, SDXL, RMBG, TripoSR …).  Call
    :meth:`process_message` to advance a session through the state machine.

    Args:
        session_manager: Shared ``SessionManager`` instance.
        llm_client:      ``models.llm_client.LLMClient`` instance.
        vlm_client:      ``models.vlm_client.VLMClient`` instance.
        model_manager:   ``models.model_manager.ModelManager`` singleton.
    """

    def __init__(
        self,
        session_manager: SessionManager,
        llm_client: Any,
        vlm_client: Any,
        model_manager: Any,
    ) -> None:
        self.sessions = session_manager
        self.llm = llm_client
        self.vlm = vlm_client
        self.model_mgr = model_manager

    # ── Public entry point ──────────────────────────────────────────────

    async def process_message(
        self,
        session_id: str,
        message: str,
        image_data: bytes | None = None,
    ) -> PipelineResponse:
        """Advance the session through the state machine.

        Depending on the current session state, this method calls the
        appropriate transition handler and returns a ``PipelineResponse``.

        Args:
            session_id: Active session ID.
            message:    User message / command.
            image_data: Optional raw image bytes (for image-first flow).

        Returns:
            A ``PipelineResponse`` reflecting the new state.
        """
        session = self.sessions.get_session(session_id)
        if session is None:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="Session not found.",
                error=f"No session with id '{session_id}'.",
            )

        try:
            match session.state:
                case SessionState.IDLE:
                    return await self._handle_idle(session, message, image_data)
                case SessionState.AWAITING_SELECTION:
                    return await self._handle_awaiting_selection(session, message)
                case SessionState.COLLECTING_PARAMS:
                    return await self._handle_collecting_params(session, message)
                case SessionState.DONE | SessionState.ERROR:
                    # Reset to IDLE and start fresh
                    self.sessions.update_session(session_id, state=SessionState.IDLE)
                    return await self._handle_idle(
                        self.sessions.get_session(session_id), message, image_data  # type: ignore[arg-type]
                    )
                case _:
                    return PipelineResponse(
                        session_id=session_id,
                        state=session.state,
                        message=f"Pipeline is busy (state: {session.state}). Please wait.",
                    )
        except Exception as exc:
            logger.error("Pipeline error (session %s): %s\n%s", session_id[:12], exc, traceback.format_exc())
            self.sessions.update_session(session_id, state=SessionState.ERROR, error=str(exc))
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="An error occurred during processing.",
                error=str(exc),
            )

    # ── Concept selection / refinement (called from API, not process_message) ──

    async def select_concept(self, session_id: str, concept_id: str) -> PipelineResponse:
        """User selected a concept image.  Move to ANALYZING."""
        session = self.sessions.get_session(session_id)
        if session is None or session.state != SessionState.AWAITING_SELECTION:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR if session is None else session.state,
                message="Cannot select a concept in the current state.",
                error="Invalid state for concept selection.",
            )

        # Find the chosen concept
        chosen = next((c for c in session.concepts if c.get("id") == concept_id), None)
        if chosen is None:
            return PipelineResponse(
                session_id=session_id,
                state=session.state,
                message=f"Concept '{concept_id}' not found. Please choose from the available concepts.",
            )

        self.sessions.update_session(
            session_id, selected_concept=chosen, state=SessionState.ANALYZING,
        )
        return await self._run_analysis(session_id)

    async def refine_concepts(self, session_id: str, refinement: str) -> PipelineResponse:
        """User requested concept refinement.  Re-generate concepts."""
        session = self.sessions.get_session(session_id)
        if session is None or session.state != SessionState.AWAITING_SELECTION:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR if session is None else session.state,
                message="Cannot refine concepts in the current state.",
                error="Invalid state for refinement.",
            )

        # Append refinement to original intent prompt
        original_prompt = (session.intent or {}).get("prompt", "")
        refined_prompt = f"{original_prompt}. Refinement: {refinement}"

        iteration = session.iteration + 1
        self.sessions.update_session(
            session_id,
            state=SessionState.GENERATING_CONCEPTS,
            iteration=iteration,
        )
        return await self._generate_concepts(session_id, refined_prompt)

    async def submit_parameters(self, session_id: str, parameters: dict[str, Any]) -> PipelineResponse:
        """User submitted collected parameters."""
        session = self.sessions.get_session(session_id)
        if session is None or session.state != SessionState.COLLECTING_PARAMS:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR if session is None else session.state,
                message="Cannot submit parameters in the current state.",
                error="Invalid state for parameter submission.",
            )

        merged = {**session.parameters, **parameters}
        self.sessions.update_session(session_id, parameters=merged)

        # Check if we have all required parameters
        missing = self._check_required_params(merged)
        if missing:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.COLLECTING_PARAMS,
                message="Some parameters are still needed.",
                questions=missing,
            )

        # All params collected — proceed to 3D generation
        return await self._run_3d_generation(session_id)

    async def trigger_3d_generation(self, session_id: str) -> PipelineResponse:
        """Explicitly trigger 3D generation (called from dedicated endpoint)."""
        session = self.sessions.get_session(session_id)
        if session is None:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="Session not found.",
                error=f"No session with id '{session_id}'.",
            )
        if session.state not in (SessionState.COLLECTING_PARAMS, SessionState.ANALYZING):
            return PipelineResponse(
                session_id=session_id,
                state=session.state,
                message=f"Cannot start 3D generation from state '{session.state}'.",
                error="Invalid state for 3D generation.",
            )
        return await self._run_3d_generation(session_id)

    # ── State transition handlers ───────────────────────────────────────

    async def _handle_idle(
        self,
        session: Session,
        message: str,
        image_data: bytes | None = None,
    ) -> PipelineResponse:
        """IDLE → PARSING → GENERATING_CONCEPTS → AWAITING_SELECTION."""
        sid = session.id

        # ── Step 1: Parse intent ────────────────────────────────────────
        self.sessions.update_session(sid, state=SessionState.PARSING)
        logger.info("🔍 Parsing intent for session %s: '%s'", sid[:12], message[:80])

        intent = await self._parse_intent(message, image_data)
        self.sessions.update_session(sid, intent=intent)

        prompt = intent.get("prompt", message)
        logger.info("🧠 Parsed intent: %s", {k: str(v)[:80] for k, v in intent.items()})

        # ── Step 2: Generate concepts ───────────────────────────────────
        self.sessions.update_session(sid, state=SessionState.GENERATING_CONCEPTS)
        return await self._generate_concepts(sid, prompt)

    async def _handle_awaiting_selection(
        self, session: Session, message: str,
    ) -> PipelineResponse:
        """If user sends a text message while awaiting selection, treat as refinement."""
        return await self.refine_concepts(session.id, message)

    async def _handle_collecting_params(
        self, session: Session, message: str,
    ) -> PipelineResponse:
        """Interpret free-text answers as parameter values via the LLM."""
        sid = session.id
        logger.info("📝 Interpreting parameter response for session %s", sid[:12])

        # Ask the LLM to extract parameter values from the user's message
        extraction_prompt = (
            f"The user is describing parameters for a 3D asset.  "
            f"Current parameters so far: {session.parameters}.  "
            f"The user said: \"{message}\".  "
            f"Extract any new parameter key-value pairs as JSON.  "
            f"Return ONLY a JSON object with the extracted parameters."
        )
        try:
            extracted = await self.llm.generate_json(extraction_prompt)
        except Exception:
            # Treat the whole message as a single-value answer to the first open question
            extracted = {"user_input": message}

        merged = {**session.parameters, **extracted}
        self.sessions.update_session(sid, parameters=merged)

        missing = self._check_required_params(merged)
        if missing:
            return PipelineResponse(
                session_id=sid,
                state=SessionState.COLLECTING_PARAMS,
                message="Got it! A few more details needed.",
                questions=missing,
            )

        return await self._run_3d_generation(sid)

    # ── Internal pipeline stages ────────────────────────────────────────

    async def _parse_intent(
        self, message: str, image_data: bytes | None = None,
    ) -> dict[str, Any]:
        """Use the LLM to extract structured intent from the user's message.

        Returns a dict with at least ``{"prompt": ..., "category": ..., "style": ...}``.
        """
        system = (
            "You are a design intent parser for a landscape architecture AI.  "
            "Extract the following from the user's message:\n"
            "- prompt: a clean, detailed text-to-image prompt for generating concept images\n"
            "- category: one of fence, wall, gate, tree, garden, path, pool, gazebo, furniture, custom\n"
            "- style: descriptive style keywords (e.g. 'modern wooden', 'ornate iron')\n"
            "- constraints: any size, color, material constraints mentioned\n"
            "Return ONLY a JSON object."
        )
        try:
            intent = await self.llm.generate_json(
                f"User message: \"{message}\"",
                system_prompt=system,
            )
        except Exception as exc:
            logger.warning("Intent parsing via LLM failed (%s), using fallback", exc)
            intent = {
                "prompt": message,
                "category": "custom",
                "style": "",
                "constraints": {},
            }

        # Guarantee required keys
        intent.setdefault("prompt", message)
        intent.setdefault("category", "custom")
        intent.setdefault("style", "")
        return intent

    async def _generate_concepts(self, session_id: str, prompt: str) -> PipelineResponse:
        """Generate concept images with SDXL Turbo (local) or Gemini API fallback.

        Returns an AWAITING_SELECTION response with a list of concepts.
        """
        from config import (
            CONCEPT_IMAGE_COUNT,
            CONCEPT_IMAGE_SIZE,
            OUTPUT_CONCEPTS_DIR,
            SDXL_DEFAULT_NEGATIVE_PROMPT,
            SDXL_GUIDANCE_SCALE,
            SDXL_NUM_INFERENCE_STEPS,
        )

        session = self.sessions.get_session(session_id)
        iteration = session.iteration if session else 0

        logger.info("🎨 Generating %d concepts (iteration %d) …", CONCEPT_IMAGE_COUNT, iteration)

        concepts: list[dict[str, Any]] = []
        try:
            pipe = self.model_mgr.load_sdxl()

            enhanced_prompt = (
                f"{prompt}, full view, complete structure visible, "
                f"3D perspective view, architectural visualization, "
                f"outdoor landscape setting, eye-level camera angle, "
                f"realistic proportions, natural lighting, "
                f"game-ready 3d asset, clean topology, quad-friendly geometry, "
                f"physically based rendering, production quality"
            )

            for idx in range(CONCEPT_IMAGE_COUNT):
                import torch

                image = pipe(
                    prompt=enhanced_prompt,
                    negative_prompt=SDXL_DEFAULT_NEGATIVE_PROMPT,
                    num_inference_steps=SDXL_NUM_INFERENCE_STEPS,
                    guidance_scale=SDXL_GUIDANCE_SCALE,
                    width=CONCEPT_IMAGE_SIZE[0],
                    height=CONCEPT_IMAGE_SIZE[1],
                    generator=torch.Generator(device="cuda").manual_seed(42 + idx + iteration * 100),
                ).images[0]

                filename = f"{session_id[:12]}_iter{iteration}_{idx}.png"
                path = OUTPUT_CONCEPTS_DIR / filename
                image.save(str(path))

                concepts.append({
                    "id": f"concept_{idx}",
                    "image_path": f"/outputs/concepts/{filename}",
                    "prompt": enhanced_prompt,
                    "index": idx,
                    "iteration": iteration,
                })
                logger.info("  ✅ Concept %d saved: %s", idx, filename)

        except Exception as exc:
            logger.error("SDXL concept generation failed: %s — trying Gemini fallback", exc)
            # Fallback to Gemini API
            try:
                from models.gemini_generator import GeminiConceptGenerator
                generator = GeminiConceptGenerator()
                concepts = generator.generate_concepts(
                    prompt=prompt,
                    count=CONCEPT_IMAGE_COUNT,
                    session_id=session_id,
                    output_dir=OUTPUT_CONCEPTS_DIR,
                )
                if not concepts:
                    raise RuntimeError("Gemini also returned no images")
            except Exception as fallback_exc:
                logger.error("Gemini fallback also failed: %s", fallback_exc)
                self.sessions.update_session(
                    session_id, state=SessionState.ERROR,
                    error=f"Concept generation failed: SDXL={exc}, Gemini={fallback_exc}",
                )
                return PipelineResponse(
                    session_id=session_id,
                    state=SessionState.ERROR,
                    message="Failed to generate concept images.",
                    error=str(exc),
                )
        finally:
            try:
                self.model_mgr.unload_current()
            except Exception:
                pass

        self.sessions.update_session(
            session_id, concepts=concepts, state=SessionState.AWAITING_SELECTION,
        )

        return PipelineResponse(
            session_id=session_id,
            state=SessionState.AWAITING_SELECTION,
            message=f"Here are {len(concepts)} concept images. Pick one or ask for refinement.",
            concepts=concepts,
        )

    async def _run_analysis(self, session_id: str) -> PipelineResponse:
        """ANALYZING: Use the VLM to analyse the selected concept image."""
        session = self.sessions.get_session(session_id)
        if session is None or session.selected_concept is None:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="No concept selected for analysis.",
                error="Missing selected concept.",
            )

        concept = session.selected_concept
        image_rel_path = concept.get("image_path", "")

        # Resolve to absolute path
        from config import OUTPUT_DIR
        abs_path = str(OUTPUT_DIR.parent / image_rel_path.lstrip("/"))

        logger.info("🔬 Analyzing selected concept: %s", image_rel_path)

        # ── Background removal first ────────────────────────────────────
        cleaned_path: str | None = None
        try:
            from config import OUTPUT_CLEANED_DIR
            from PIL import Image
            import torch

            rmbg = self.model_mgr.load_rmbg()
            rmbg_model = rmbg["model"]
            rmbg_transform = rmbg["transform"]

            original = Image.open(abs_path).convert("RGB")
            orig_size = original.size

            # Preprocess
            input_tensor = rmbg_transform(original).unsqueeze(0).to("cuda")

            # Forward pass — BriaRMBG returns (masks_list, features_list)
            with torch.no_grad():
                output = rmbg_model(input_tensor)
                # masks_list[-1] is the finest-resolution mask
                preds = output[0][-1].sigmoid()

            # Post-process: resize mask back to original size
            pred_mask = preds[0].squeeze()
            mask_pil = Image.fromarray((pred_mask.cpu().numpy() * 255).astype("uint8"))
            mask_pil = mask_pil.resize(orig_size, Image.LANCZOS)

            # Create RGBA with transparent background
            rgba = original.convert("RGBA")
            rgba.putalpha(mask_pil)

            cleaned_filename = f"{session_id[:12]}_cleaned.png"
            cleaned_full = OUTPUT_CLEANED_DIR / cleaned_filename
            rgba.save(str(cleaned_full))
            cleaned_path = f"/outputs/cleaned/{cleaned_filename}"
            logger.info("  ✅ Background removed: %s", cleaned_filename)
        except Exception as exc:
            logger.warning("Background removal failed (non-fatal): %s", exc)
        finally:
            try:
                self.model_mgr.unload_current()
            except Exception:
                pass

        # ── VLM analysis ────────────────────────────────────────────────
        analysis: dict[str, Any] = {}
        try:
            analysis_prompt = (
                "Analyze this 3D asset concept image.  Return a JSON object with:\n"
                '- "description": one-sentence description\n'
                '- "materials": list of materials visible\n'
                '- "style": design style (modern, rustic, classical, etc.)\n'
                '- "dimensions_estimate": {"width_m": ..., "height_m": ..., "depth_m": ...}\n'
                '- "suggested_params": any generation parameters you can infer\n'
                "Return ONLY JSON."
            )
            analysis = await self.vlm.analyze_image_json(abs_path, analysis_prompt)
            logger.info("  🧠 VLM analysis: %s", {k: str(v)[:60] for k, v in analysis.items()})
        except Exception as exc:
            logger.warning("VLM analysis failed (non-fatal): %s", exc)
            analysis = {"description": "Analysis unavailable", "materials": [], "style": "unknown"}

        self.sessions.update_session(
            session_id,
            cleaned_image_path=cleaned_path,
            analysis=analysis,
            state=SessionState.COLLECTING_PARAMS,
        )

        # ── Determine what params we still need ─────────────────────────
        auto_params = analysis.get("suggested_params", {})
        if isinstance(auto_params, dict):
            existing_params = {**session.parameters, **auto_params}
            self.sessions.update_session(session_id, parameters=existing_params)
        else:
            existing_params = session.parameters

        missing = self._check_required_params(existing_params)

        if not missing:
            # We already have everything — skip to 3D generation
            return await self._run_3d_generation(session_id)

        return PipelineResponse(
            session_id=session_id,
            state=SessionState.COLLECTING_PARAMS,
            message="Great choice! I need a few more details before generating the 3D model.",
            questions=missing,
        )

    async def _run_3d_generation(self, session_id: str) -> PipelineResponse:
        """GENERATING_3D → CLEANING_MESH → PLACING → DONE."""
        session = self.sessions.get_session(session_id)
        if session is None:
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="Session not found.",
                error="Session vanished.",
            )

        self.sessions.update_session(session_id, state=SessionState.GENERATING_3D)
        logger.info("🏗️  Starting 3D generation for session %s", session_id[:12])

        # Determine input image (prefer cleaned, fallback to concept)
        input_image = session.cleaned_image_path
        if not input_image and session.selected_concept:
            input_image = session.selected_concept.get("image_path")

        if not input_image:
            self.sessions.update_session(
                session_id, state=SessionState.ERROR, error="No input image for 3D generation.",
            )
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="No input image available for 3D generation.",
                error="Missing input image.",
            )

        # Resolve to absolute path
        from config import OUTPUT_DIR, OUTPUT_MESHES_DIR
        abs_image = str(OUTPUT_DIR.parent / input_image.lstrip("/"))

        # ── TripoSR generation ──────────────────────────────────────────
        mesh_result: dict[str, Any] = {}
        try:
            from PIL import Image

            model = self.model_mgr.load_triposr()
            img = Image.open(abs_image).convert("RGB")

            # Resize to TripoSR expected input size
            from config import TRIPOSR_INPUT_SIZE
            img = img.resize((TRIPOSR_INPUT_SIZE, TRIPOSR_INPUT_SIZE))

            # Run TripoSR: forward() returns scene codes, extract_mesh() returns trimesh
            import torch

            device = "cuda" if torch.cuda.is_available() else "cpu"
            with torch.no_grad():
                scene_codes = model(img, device=device)
                meshes = model.extract_mesh(
                    scene_codes, has_vertex_color=True, resolution=256, threshold=25.0
                )

            if not meshes:
                raise RuntimeError("TripoSR returned no meshes")

            # Export first mesh as GLB
            mesh = meshes[0]
            mesh_filename = f"{session_id[:12]}_mesh.glb"
            mesh_path = OUTPUT_MESHES_DIR / mesh_filename
            mesh.export(str(mesh_path))

            mesh_result = {
                "mesh_path": f"/outputs/meshes/{mesh_filename}",
                "mesh_abs_path": str(mesh_path),
                "format": "glb",
                "vertices": len(mesh.vertices),
                "faces": len(mesh.faces),
            }
            logger.info("  ✅ 3D mesh generated: %s (%d verts, %d faces)",
                         mesh_filename, len(mesh.vertices), len(mesh.faces))

        except Exception as exc:
            logger.error("3D generation failed: %s", exc)
            self.sessions.update_session(
                session_id, state=SessionState.ERROR, error=f"3D generation failed: {exc}",
            )
            return PipelineResponse(
                session_id=session_id,
                state=SessionState.ERROR,
                message="3D model generation failed.",
                error=str(exc),
            )
        finally:
            try:
                self.model_mgr.unload_current()
            except Exception:
                pass

        self.sessions.update_session(session_id, mesh_result=mesh_result)

        # ── Mesh cleaning (CLEANING_MESH) ───────────────────────────────
        self.sessions.update_session(session_id, state=SessionState.CLEANING_MESH)
        logger.info("🧹 Cleaning mesh for session %s", session_id[:12])

        try:
            import trimesh

            mesh = trimesh.load(mesh_result["mesh_abs_path"])
            if hasattr(mesh, "remove_degenerate_faces"):
                mesh.remove_degenerate_faces()
            if hasattr(mesh, "remove_unreferenced_vertices"):
                mesh.remove_unreferenced_vertices()
            if hasattr(mesh, "fill_holes"):
                mesh.fill_holes()

            # Re-export the cleaned mesh
            mesh.export(mesh_result["mesh_abs_path"])
            logger.info("  ✅ Mesh cleaned")
        except Exception as exc:
            logger.warning("Mesh cleaning failed (non-fatal): %s", exc)

        # ── Placement (PLACING) ─────────────────────────────────────────
        self.sessions.update_session(session_id, state=SessionState.PLACING)

        intent = session.intent or {}
        analysis = session.analysis or {}
        params = session.parameters

        # Derive dimensions from analysis or parameters
        dims = analysis.get("dimensions_estimate", {})
        width = params.get("width", dims.get("width_m", 2.0))
        height = params.get("height", dims.get("height_m", 2.0))
        depth = params.get("depth", dims.get("depth_m", 2.0))

        asset_metadata = {
            "id": session_id[:12],
            "name": intent.get("prompt", "Generated Asset")[:60],
            "category": intent.get("category", "custom"),
            "style": intent.get("style", ""),
            "mesh_path": mesh_result.get("mesh_path"),
            "model_url": f"http://localhost:8100{mesh_result.get('mesh_path', '')}",
            "dimensions": {"width": width, "height": height, "depth": depth},
            "materials": analysis.get("materials", []),
        }

        placement_plan = {
            "position": params.get("position", [0, 0, 0]),
            "rotation_y": params.get("rotation_y", 0),
            "scale": params.get("scale", [1, 1, 1]),
            "snap_to_ground": True,
        }

        self.sessions.update_session(
            session_id,
            asset_metadata=asset_metadata,
            placement_plan=placement_plan,
            state=SessionState.DONE,
        )

        logger.info("✅ Pipeline complete for session %s", session_id[:12])
        return PipelineResponse(
            session_id=session_id,
            state=SessionState.DONE,
            message="Asset generated and ready for placement!",
            asset=asset_metadata,
            placement=placement_plan,
        )

    # ── Helpers ─────────────────────────────────────────────────────────

    @staticmethod
    def _check_required_params(params: dict[str, Any]) -> list[str]:
        """Return a list of missing-parameter questions.

        For the streamlined flow we auto-infer dimensions from VLM analysis
        and scene context.  We never block the pipeline to ask the user
        for basic dimensions — sensible defaults are used instead.
        """
        # Always return empty — let the pipeline auto-infer everything
        return []
