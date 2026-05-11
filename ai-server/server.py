"""
Jaza Local AI Server — Optimized for RTX 3050 Ti (4GB VRAM)
============================================================
Uses Shap-E in FP16 with CPU-first loading to avoid OOM.
"""

import os
import uuid
import time
import logging
from pathlib import Path
from contextlib import asynccontextmanager

# MUST be set before importing torch
os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"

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

PORT = 8100
OUTPUT_DIR = Path(__file__).parent / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("jaza-ai")

# Global model holders
shap_e_model = None
shap_e_diffusion = None


def load_shap_e():
    """Load Shap-E — CPU first, convert FP16, then move to GPU"""
    global shap_e_model, shap_e_diffusion
    if shap_e_model is not None:
        return True

    logger.info("Loading Shap-E (CPU → GPU FP16)...")
    try:
        # Clear any leftover GPU memory
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.reset_peak_memory_stats()

        from shap_e.diffusion.sample import sample_latents
        from shap_e.diffusion.gaussian_diffusion import diffusion_from_config
        from shap_e.models.download import load_model, load_config

        # Load to CPU first, then move ALL tensors (params + buffers) to GPU+FP16 in one call
        logger.info("  Loading transmitter...")
        xm = load_model('transmitter', device='cpu')
        xm = xm.to(device=DEVICE, dtype=torch.float16)
        torch.cuda.empty_cache()

        logger.info("  Loading text300M...")
        model = load_model('text300M', device='cpu')
        model = model.to(device=DEVICE, dtype=torch.float16)
        torch.cuda.empty_cache()

        diffusion = diffusion_from_config(load_config('diffusion'))

        shap_e_model = (xm, model, sample_latents)
        shap_e_diffusion = diffusion

        if torch.cuda.is_available():
            used = torch.cuda.memory_allocated() / 1024**2
            total = torch.cuda.get_device_properties(0).total_memory / 1024**2
            logger.info("✅ Shap-E loaded! VRAM: %.0f / %.0f MB (%.0f%% used)", used, total, used/total*100)
        else:
            logger.info("✅ Shap-E loaded on CPU")
        return True

    except ImportError as e:
        logger.error("❌ Missing dependency: %s", e)
        return False
    except Exception as e:
        logger.error("❌ Failed to load Shap-E: %s", e)
        # Clean up partial loads
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        return False


def generate_with_shap_e(prompt: str) -> str | None:
    """Generate GLB from text prompt"""
    if not load_shap_e():
        return None

    xm, model, sample_latents = shap_e_model

    logger.info("🎨 Generating: '%s'", prompt)
    start = time.time()

    try:
        from shap_e.util.notebooks import decode_latent_mesh

        # Generate latents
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
            karras_steps=32,
            sigma_min=1e-3,
            sigma_max=160,
            s_churn=0,
            device=torch.device(DEVICE),
        )

        # Decode mesh on CPU to save VRAM
        mesh = decode_latent_mesh(xm, latents[0]).tri_mesh()

        # Export to GLB with vertex colors
        filename = f"{uuid.uuid4().hex[:12]}.glb"
        filepath = OUTPUT_DIR / filename
        tri = trimesh.Trimesh(vertices=mesh.verts, faces=mesh.faces)

        if hasattr(mesh, 'vertex_channels') and mesh.vertex_channels:
            colors = np.stack([
                mesh.vertex_channels.get('R', np.ones(len(mesh.verts))),
                mesh.vertex_channels.get('G', np.ones(len(mesh.verts))),
                mesh.vertex_channels.get('B', np.ones(len(mesh.verts))),
                np.ones(len(mesh.verts)),
            ], axis=-1)
            tri.visual.vertex_colors = (colors * 255).astype(np.uint8)

        tri.export(str(filepath), file_type='glb')

        # Free generation memory
        del latents, mesh
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

        elapsed = time.time() - start
        logger.info("✅ Generated %s in %.1fs", filename, elapsed)
        return filename

    except Exception as e:
        logger.error("❌ Generation failed: %s", e)
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        return None


# ── FastAPI ──

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("🚀 Jaza AI Server on http://localhost:%d", PORT)
    logger.info("🖥️  Device: %s", DEVICE)
    if DEVICE == "cuda":
        logger.info("🎮 GPU: %s", torch.cuda.get_device_name(0))
        total = torch.cuda.get_device_properties(0).total_memory / 1024**2
        logger.info("💾 VRAM: %.0f MB", total)
    load_shap_e()
    yield
    logger.info("Shutting down.")

app = FastAPI(title="Jaza AI Server", lifespan=lifespan)

@app.get("/")
async def root():
    return {"message": "Jaza AI Server running", "endpoints": ["/health", "/generate/text"]}

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/models", StaticFiles(directory=str(OUTPUT_DIR)), name="models")


class TextPrompt(BaseModel):
    prompt: str


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "device": DEVICE,
        "gpu": torch.cuda.get_device_name(0) if DEVICE == "cuda" else None,
        "model_loaded": shap_e_model is not None,
    }


@app.post("/generate/text")
async def generate_text(req: TextPrompt):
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
        "error": "Generation failed. Check server logs.",
    }, status_code=500)


@app.post("/generate/image")
async def generate_image(file: UploadFile = File(...)):
    return JSONResponse({
        "success": False,
        "error": "Image-to-3D coming soon (TripoSR).",
    }, status_code=501)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
