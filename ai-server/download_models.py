#!/usr/bin/env python3
"""
Jaza Model Downloader (Fast — uses hf_transfer)
=================================================
Downloads all required model weights using parallel connections.

Usage:
    source venv/bin/activate
    export HF_TOKEN=hf_xxxxx
    python3 download_models.py
"""

import os
import sys
import time

# Enable hf_transfer for 10-100x faster downloads
os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"

def main():
    print("=" * 60)
    print("  Jaza Model Downloader (Fast Mode)")
    print("=" * 60)
    
    # Check for HF token
    token = os.environ.get("HF_TOKEN")
    if token:
        print(f"✅ HF_TOKEN set")
    else:
        print("⚠️  No HF_TOKEN set — get one at https://huggingface.co/settings/tokens")
        print()

    # Check hf_transfer
    try:
        import hf_transfer
        print("✅ hf_transfer enabled (fast parallel downloads)")
    except ImportError:
        print("⚠️  hf_transfer not installed — run: pip install hf_transfer")
        print("   Falling back to standard downloads (slower)")

    print()

    # 1. SDXL Turbo
    print("📥 [1/3] Downloading SDXL Turbo (FP16)...")
    start = time.time()
    try:
        from huggingface_hub import snapshot_download
        
        snapshot_download(
            "stabilityai/sdxl-turbo",
            allow_patterns=["*.json", "*.txt", "*fp16*", "*.model"],
            token=token,
        )
        elapsed = time.time() - start
        print(f"   ✅ SDXL Turbo downloaded in {elapsed:.0f}s")
    except Exception as e:
        print(f"   ❌ Failed: {e}")

    # 2. RMBG-2.0
    print("\n📥 [2/3] Downloading RMBG-2.0...")
    start = time.time()
    try:
        from huggingface_hub import snapshot_download
        
        snapshot_download(
            "briaai/RMBG-2.0",
            token=token,
        )
        elapsed = time.time() - start
        print(f"   ✅ RMBG-2.0 downloaded in {elapsed:.0f}s")
    except Exception as e:
        print(f"   ❌ Failed: {e}")

    # 3. TripoSR
    print("\n📥 [3/3] Downloading TripoSR...")
    start = time.time()
    try:
        from huggingface_hub import snapshot_download
        
        snapshot_download(
            "stabilityai/TripoSR",
            token=token,
        )
        elapsed = time.time() - start
        print(f"   ✅ TripoSR downloaded in {elapsed:.0f}s")
    except Exception as e:
        print(f"   ❌ Failed: {e}")

    print("\n" + "=" * 60)
    print("  Done! Start the server:")
    print("  python3 server.py")
    print("=" * 60)


if __name__ == "__main__":
    main()
