"""
Jaza Local AI Server
====================
Local 3D generation server using Shap-E (text→3D) and TripoSR (image→3D).
Runs on localhost:8100, outputs GLB files served as static assets.

Requirements:
  pip install fastapi uvicorn torch torchvision trimesh numpy pillow

For text-to-3D (Shap-E):
  pip install shap-e

For image-to-3D (TripoSR):
  pip install tsr
"""

import os
import uuid
import time
import logging
from pathlib import Path
from contextlib import asynccontextmanager

import torch
import numpy as np
import trimesh
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from PIL import Image
import io

# ── Config ──
PORT = 8100
OUTPUT_DIR = Path(__file__).parent / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("jaza-ai")

# ── Global model holders ──
shap_e_model = None
shap_e_diffusion = None
triposr_model = None


def load_shap_e():
    """Load Shap-E text-to-3D model"""
    global shap_e_model, shap_e_diffusion
    if shap_e_model is not None:
        return

    logger.info("Loading Shap-E model (first time may download ~1GB)...")
    try:
        from shap_e.diffusion.sample import sample_latents
        from shap_e.diffusion.gaussian_diffusion import diffusion_from_config
        from shap_e.models.download import load_model, load_config

        xm = load_model('transmitter', device=DEVICE)
        model = load_model('text300M', device=DEVICE)
        diffusion = diffusion_from_config(load_config('diffusion'))

        shap_e_model = (xm, model, sample_latents)
        shap_e_diffusion = diffusion
        logger.info("✅ Shap-E loaded successfully on %s", DEVICE)
    except ImportError:
        logger.warning("⚠️ shap-e not installed. Run: pip install shap-e")
    except Exception as e:
        logger.error("❌ Failed to load Shap-E: %s", e)


def generate_with_shap_e(prompt: str) -> str | None:
    """Generate GLB from text prompt using Shap-E"""
    if shap_e_model is None:
        load_shap_e()
    if shap_e_model is None:
        return None

    xm, model, sample_latents = shap_e_model

    logger.info("Generating 3D from prompt: '%s'", prompt)
    start = time.time()

    try:
        from shap_e.util.notebooks import decode_latent_mesh

        latents = sample_latents(
            batch_size=1,
            model=model,
            diffusion=shap_e_diffusion,
            guidance_scale=15.0,
            model_kwargs=dict(texts=[prompt]),
            progress=True,
            clip_denoised=True,
            use_fp16=True,
            use_karras=True,
            karras_steps=32,  # Fewer steps for speed on 4GB
            sigma_min=1e-3,
            sigma_max=160,
            s_churn=0,
        )

        mesh = decode_latent_mesh(xm, latents[0]).tri_mesh()

        # Export to GLB
        filename = f"{uuid.uuid4().hex[:12]}.glb"
        filepath = OUTPUT_DIR / filename
        tri = trimesh.Trimesh(vertices=mesh.verts, faces=mesh.faces)

        # Apply vertex colors if available
        if hasattr(mesh, 'vertex_channels') and mesh.vertex_channels:
            colors = np.stack([
                mesh.vertex_channels.get('R', np.ones(len(mesh.verts))),
                mesh.vertex_channels.get('G', np.ones(len(mesh.verts))),
                mesh.vertex_channels.get('B', np.ones(len(mesh.verts))),
                np.ones(len(mesh.verts)),
            ], axis=-1)
            tri.visual.vertex_colors = (colors * 255).astype(np.uint8)

        tri.export(str(filepath), file_type='glb')

        elapsed = time.time() - start
        logger.info("✅ Generated %s in %.1fs", filename, elapsed)
        return filename

    except Exception as e:
        logger.error("❌ Shap-E generation failed: %s", e)
        return None


# ── FastAPI App ──

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("🚀 Jaza AI Server starting on http://localhost:%d", PORT)
    logger.info("🖥️ Device: %s", DEVICE)
    if DEVICE == "cuda":
        logger.info("🎮 GPU: %s", torch.cuda.get_device_name(0))
        logger.info("💾 VRAM: %.0f MB", torch.cuda.get_device_properties(0).total_mem / 1024**2)
    # Preload Shap-E on startup
    load_shap_e()
    yield
    logger.info("Server shutting down.")

app = FastAPI(title="Jaza AI Server", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve generated GLB files as static
app.mount("/models", StaticFiles(directory=str(OUTPUT_DIR)), name="models")


class TextPrompt(BaseModel):
    prompt: str


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "device": DEVICE,
        "gpu": torch.cuda.get_device_name(0) if DEVICE == "cuda" else None,
        "shap_e_loaded": shap_e_model is not None,
    }


@app.post("/generate/text")
async def generate_text(req: TextPrompt):
    """Generate 3D model from text prompt"""
    if not req.prompt.strip():
        return JSONResponse({"success": False, "error": "Empty prompt"}, status_code=400)

    filename = generate_with_shap_e(req.prompt.strip())
    if filename:
        return {
            "success": True,
            "modelUrl": f"http://localhost:{PORT}/models/{filename}",
            "model": "shap-e",
        }
    return JSONResponse({
        "success": False,
        "error": "Generation failed. Model may not be loaded.",
    }, status_code=500)


@app.post("/generate/image")
async def generate_image(file: UploadFile = File(...)):
    """Generate 3D model from reference image (placeholder for TripoSR)"""
    # TripoSR integration can be added later
    # For now, read the image and return an error
    return JSONResponse({
        "success": False,
        "error": "Image-to-3D (TripoSR) not yet installed. Use text prompts for now.",
    }, status_code=501)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
