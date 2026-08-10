"""
Jaza AI Server — Central Configuration
=======================================
All model identifiers, resource budgets, and output paths live here.
Import this module to get pre-validated, ready-to-use paths.
"""

from pathlib import Path

# ── Hardware Budget ──────────────────────────────────────────────────────────
# RTX 3050 Ti = 4096 MB VRAM.  Reserve 200 MB for CUDA overhead / display.
VRAM_BUDGET_MB: int = 3800

# ── HuggingFace Cache ───────────────────────────────────────────────────────
MODEL_CACHE_DIR: Path = Path.home() / ".cache" / "huggingface"

# ── Ollama (LLM + VLM) ──────────────────────────────────────────────────────
OLLAMA_BASE_URL: str = "http://localhost:11434"
OLLAMA_LLM_MODEL: str = "qwen2.5:7b-instruct"
OLLAMA_VLM_MODEL: str = "qwen2.5vl:3b"
OLLAMA_TIMEOUT_SECONDS: int = 120

# ── Diffusion Models (HuggingFace) ──────────────────────────────────────────
SDXL_MODEL_ID: str = "stabilityai/sdxl-turbo"
RMBG_MODEL_ID: str = "briaai/RMBG-1.4"
TRIPOSR_MODEL_ID: str = "stabilityai/TripoSR"

# ── Image Generation Defaults ───────────────────────────────────────────────
CONCEPT_IMAGE_COUNT: int = 4
CONCEPT_IMAGE_SIZE: tuple[int, int] = (512, 512)

# SDXL Turbo hyper-parameters (tuned for speed on 4 GB VRAM)
SDXL_NUM_INFERENCE_STEPS: int = 4
SDXL_GUIDANCE_SCALE: float = 0.0          # Turbo variant ignores guidance

SDXL_DEFAULT_NEGATIVE_PROMPT: str = (
    "blurry, low quality, text, watermark, logo, "
    "background clutter, multiple objects, complex scene"
)

# ── TripoSR Defaults ────────────────────────────────────────────────────────
TRIPOSR_INPUT_SIZE: int = 256             # Resize input image to this square

# ── Output Directories ──────────────────────────────────────────────────────
OUTPUT_DIR: Path = Path(__file__).parent / "outputs"

OUTPUT_CONCEPTS_DIR: Path  = OUTPUT_DIR / "concepts"
OUTPUT_CLEANED_DIR: Path   = OUTPUT_DIR / "cleaned"
OUTPUT_MESHES_DIR: Path    = OUTPUT_DIR / "meshes"
OUTPUT_THUMBNAILS_DIR: Path = OUTPUT_DIR / "thumbnails"
OUTPUT_METADATA_DIR: Path  = OUTPUT_DIR / "metadata"

# Create every output sub-directory on import so callers never hit FileNotFoundError
for _d in (
    OUTPUT_DIR,
    OUTPUT_CONCEPTS_DIR,
    OUTPUT_CLEANED_DIR,
    OUTPUT_MESHES_DIR,
    OUTPUT_THUMBNAILS_DIR,
    OUTPUT_METADATA_DIR,
):
    _d.mkdir(parents=True, exist_ok=True)
