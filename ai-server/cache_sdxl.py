import os
from diffusers import AutoPipelineForText2Image
import torch
from pathlib import Path

# Enable high speed transfer
os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"

print("Downloading SDXL with diffusers cache format...")
pipe = AutoPipelineForText2Image.from_pretrained(
    "stabilityai/sdxl-turbo",
    torch_dtype=torch.float16,
    variant="fp16",
    cache_dir=str(Path.home() / ".cache" / "huggingface")
)
print("Done! Model is properly cached for diffusers.")
