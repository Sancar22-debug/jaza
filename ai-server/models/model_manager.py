"""
Jaza AI Server — Sequential Model Manager
==========================================
Ensures only ONE GPU model is loaded at a time to stay within the
4 GB VRAM budget of the RTX 3050 Ti.

Usage::

    mgr = ModelManager.get_instance()
    pipe = mgr.load_sdxl()   # loads SDXL, unloads whatever was loaded before
    ...
    mgr.unload_current()      # explicit cleanup
"""

from __future__ import annotations

import gc
import logging
import threading
from typing import Any

logger = logging.getLogger(__name__)

# Lazy-import heavy libraries so the module is importable even without them
_torch = None


def _get_torch():
    """Return the ``torch`` module, importing on first call."""
    global _torch
    if _torch is None:
        import torch
        _torch = torch
    return _torch


def _vram_mb() -> float:
    """Return currently allocated GPU memory in MB (0.0 if CUDA unavailable)."""
    torch = _get_torch()
    if torch.cuda.is_available():
        return torch.cuda.memory_allocated() / (1024 * 1024)
    return 0.0


class ModelManager:
    """Thread-safe singleton that loads / unloads GPU models sequentially.

    Before loading any model the manager will unload whatever is currently
    resident, call ``torch.cuda.empty_cache()`` and ``gc.collect()``, then
    load the requested model in FP16 to the CUDA device.
    """

    _instance: ModelManager | None = None
    _init_lock = threading.Lock()

    # ── Singleton accessor ──────────────────────────────────────────────

    @classmethod
    def get_instance(cls) -> ModelManager:
        """Return (or create) the singleton ``ModelManager``."""
        if cls._instance is None:
            with cls._init_lock:
                if cls._instance is None:          # double-checked locking
                    cls._instance = cls()
        return cls._instance

    # ── Init ────────────────────────────────────────────────────────────

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._current_model_name: str | None = None
        self._current_model: Any = None
        logger.info("ModelManager initialised  |  VRAM in use: %.1f MB", _vram_mb())

    # ── Internal helpers ────────────────────────────────────────────────

    def _flush_gpu(self) -> None:
        """Aggressively free GPU memory."""
        torch = _get_torch()
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            torch.cuda.ipc_collect()
        logger.debug("GPU flush complete  |  VRAM: %.1f MB", _vram_mb())

    def _ensure_clean_slate(self) -> None:
        """Unload the current model (if any) and flush GPU memory."""
        if self._current_model is not None:
            name = self._current_model_name or "unknown"
            logger.info("⏏  Unloading model '%s' …", name)

            # Many HF pipelines expose a .to("cpu") or can simply be deleted
            try:
                if hasattr(self._current_model, "to"):
                    self._current_model.to("cpu")
            except Exception:
                pass

            del self._current_model
            self._current_model = None
            self._current_model_name = None
            self._flush_gpu()
            logger.info("✅ Model '%s' unloaded  |  VRAM: %.1f MB", name, _vram_mb())
        else:
            # Still flush in case of leaked tensors
            self._flush_gpu()

    # ── Public API ──────────────────────────────────────────────────────

    def unload_current(self) -> None:
        """Explicitly unload whatever model is currently on the GPU."""
        with self._lock:
            self._ensure_clean_slate()

    @property
    def current_model_name(self) -> str | None:
        """Name of the currently loaded model, or ``None``."""
        return self._current_model_name

    # ── SDXL Turbo ──────────────────────────────────────────────────────

    def load_sdxl(self) -> Any:
        """Load SDXL Turbo and return the ``AutoPipelineForText2Image`` pipeline.

        Returns:
            The diffusers pipeline, ready to call ``.__call__()`` for inference.
        """
        with self._lock:
            if self._current_model_name == "sdxl":
                logger.info("♻  SDXL Turbo already loaded — reusing")
                return self._current_model

            self._ensure_clean_slate()
            logger.info("⏳ Loading SDXL Turbo …")

            torch = _get_torch()
            from diffusers import StableDiffusionXLPipeline
            from config import SDXL_MODEL_ID, MODEL_CACHE_DIR

            # We use from_single_file because the user downloaded the 6.5GB single-file safetensors.
            # This completely bypasses the HuggingFace diffusers cache resolution issues.
            ckpt_path = MODEL_CACHE_DIR / "hub" / "models--stabilityai--sdxl-turbo" / "snapshots"
            # Find the actual directory (there should be only one snapshot)
            if ckpt_path.exists():
                snapshots = list(ckpt_path.iterdir())
                if snapshots:
                    ckpt_file = snapshots[0] / "sd_xl_turbo_1.0_fp16.safetensors"
                    if ckpt_file.exists():
                        pipe = StableDiffusionXLPipeline.from_single_file(
                            str(ckpt_file),
                            torch_dtype=torch.float16,
                            local_files_only=True,
                        )
                    else:
                        raise FileNotFoundError(f"Single file checkpoint not found at {ckpt_file}")
                else:
                    raise FileNotFoundError("No snapshots found in cache")
            else:
                raise FileNotFoundError("HuggingFace cache for sdxl-turbo not found")

            # Optimize for 4GB VRAM (RTX 3050 Ti)
            # enable_model_cpu_offload() still pulls the whole UNet (~3.2GB) which OOMs
            # enable_sequential_cpu_offload() offloads layer-by-layer (slower, but fits in 4GB)
            pipe.enable_sequential_cpu_offload()
            pipe.enable_vae_slicing()
            pipe.enable_vae_tiling()

            # Disable safety checker to save ~300 MB VRAM
            if hasattr(pipe, "safety_checker"):
                pipe.safety_checker = None
            if hasattr(pipe, "feature_extractor"):
                pipe.feature_extractor = None

            self._current_model = pipe
            self._current_model_name = "sdxl"
            logger.info("✅ SDXL Turbo loaded  |  VRAM: %.1f MB", _vram_mb())
            return pipe

    # ── RMBG-2.0 ────────────────────────────────────────────────────────

    def load_rmbg(self) -> Any:
        """Load RMBG-1.4 background-removal model.

        Bypasses ``AutoModelForImageSegmentation`` which is incompatible
        with the custom ``BriaRMBG`` class in newer ``transformers``.
        Instead we import ``briarmbg.py`` directly and load weights manually.

        Returns:
            A dict ``{"model": ..., "transform": ...}`` for manual inference.
        """
        with self._lock:
            if self._current_model_name == "rmbg":
                logger.info("♻  RMBG already loaded — reusing")
                return self._current_model

            self._ensure_clean_slate()
            logger.info("⏳ Loading RMBG-1.4 …")

            import sys
            import types
            import importlib.util
            from pathlib import Path

            torch = _get_torch()
            from torchvision import transforms
            from huggingface_hub import hf_hub_download
            from config import RMBG_MODEL_ID

            # Download the custom model code and weights
            briarmbg_path = hf_hub_download(RMBG_MODEL_ID, "briarmbg.py")
            myconfig_path = hf_hub_download(RMBG_MODEL_ID, "MyConfig.py")
            weights_path = hf_hub_download(RMBG_MODEL_ID, "model.safetensors")

            # Create a fake package so relative imports (from .MyConfig) work
            model_dir = str(Path(briarmbg_path).parent)
            pkg = types.ModuleType("rmbg_pkg")
            pkg.__path__ = [model_dir]
            pkg.__package__ = "rmbg_pkg"
            sys.modules["rmbg_pkg"] = pkg

            # Load MyConfig as rmbg_pkg.MyConfig
            spec_cfg = importlib.util.spec_from_file_location("rmbg_pkg.MyConfig", myconfig_path)
            mod_cfg = importlib.util.module_from_spec(spec_cfg)
            sys.modules["rmbg_pkg.MyConfig"] = mod_cfg
            spec_cfg.loader.exec_module(mod_cfg)

            # Load briarmbg as rmbg_pkg.briarmbg
            spec_model = importlib.util.spec_from_file_location("rmbg_pkg.briarmbg", briarmbg_path,
                                                                 submodule_search_locations=[])
            mod_model = importlib.util.module_from_spec(spec_model)
            mod_model.__package__ = "rmbg_pkg"
            sys.modules["rmbg_pkg.briarmbg"] = mod_model
            spec_model.loader.exec_module(mod_model)

            BriaRMBG = mod_model.BriaRMBG

            # Create model and load weights
            model = BriaRMBG()
            from safetensors.torch import load_file
            state_dict = load_file(weights_path)
            model.load_state_dict(state_dict)
            model.to("cuda").eval()

            transform = transforms.Compose([
                transforms.Resize((1024, 1024)),
                transforms.ToTensor(),
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            ])

            result = {"model": model, "transform": transform}
            self._current_model = result
            self._current_model_name = "rmbg"
            logger.info("✅ RMBG-1.4 loaded  |  VRAM: %.1f MB", _vram_mb())
            return result

    # ── TripoSR ─────────────────────────────────────────────────────────

    def load_triposr(self) -> Any:
        """Load TripoSR image-to-3D model.

        Returns:
            The TripoSR model object ready for ``run()`` calls.
        """
        with self._lock:
            if self._current_model_name == "triposr":
                logger.info("♻  TripoSR already loaded — reusing")
                return self._current_model

            self._ensure_clean_slate()
            logger.info("⏳ Loading TripoSR …")

            torch = _get_torch()
            from config import TRIPOSR_MODEL_ID, MODEL_CACHE_DIR

            # TripoSR uses its own loader from the tsr package
            try:
                from tsr.system import TSR

                model = TSR.from_pretrained(
                    TRIPOSR_MODEL_ID,
                    config_name="config.yaml",
                    weight_name="model.ckpt",
                )
                model.renderer.set_chunk_size(8192)
                model.to(torch.device("cuda"), torch.float32)
            except ImportError:
                # Fallback: try loading via huggingface_hub directly
                logger.warning(
                    "⚠️  'tsr' package not found. Install TripoSR: "
                    "pip install git+https://github.com/VAST-AI-Research/TripoSR.git"
                )
                raise

            self._current_model = model
            self._current_model_name = "triposr"
            logger.info("✅ TripoSR loaded  |  VRAM: %.1f MB", _vram_mb())
            return model
