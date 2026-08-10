"""
Jaza AI Server — Gemini Concept Image Generator
=================================================
Uses Google Gemini API to generate concept images instead of local SDXL.
Zero GPU usage, zero downloads, high quality results.
"""

from __future__ import annotations

import base64
import logging
import os
import time
from pathlib import Path

logger = logging.getLogger(__name__)


class GeminiConceptGenerator:
    """Generate concept images using Gemini's image generation capabilities."""

    def __init__(self, api_key: str | None = None) -> None:
        from google import genai

        self.api_key = api_key or os.environ.get("GEMINI_API_KEY", "")
        if not self.api_key:
            raise ValueError("GEMINI_API_KEY not set")

        self.client = genai.Client(api_key=self.api_key)
        self.model = "imagen-3.0-generate-002"
        logger.info("GeminiConceptGenerator initialized")

    def generate_concepts(
        self,
        prompt: str,
        count: int = 4,
        session_id: str = "default",
        output_dir: Path | None = None,
    ) -> list[dict]:
        """Generate concept images using Gemini.

        Args:
            prompt: Description of the object to generate.
            count: Number of concept images to generate.
            session_id: Session identifier for file naming.
            output_dir: Directory to save images.

        Returns:
            List of dicts with id, image_path, prompt, index, iteration.
        """
        from google import genai
        from google.genai import types

        if output_dir is None:
            from config import OUTPUT_CONCEPTS_DIR
            output_dir = OUTPUT_CONCEPTS_DIR

        output_dir.mkdir(parents=True, exist_ok=True)

        # Build a clean concept art prompt
        enhanced_prompt = (
            f"Generate a single isolated concept image of: {prompt}. "
            f"Product photography style, centered on plain white background, "
            f"high detail, clean render, single object only, no environment, "
            f"no people, no text. Studio lighting, sharp focus."
        )

        concepts: list[dict] = []
        for idx in range(count):
            attempt = 0
            max_attempts = 3
            while attempt < max_attempts:
                try:
                    logger.info("🎨 Generating concept %d/%d (attempt %d)…", idx + 1, count, attempt + 1)

                    response = self.client.models.generate_content(
                        model=self.model,
                        contents=enhanced_prompt,
                        config=types.GenerateContentConfig(
                            response_modalities=["TEXT", "IMAGE"],
                        ),
                    )

                    # Extract image from response
                    image_saved = False
                    if response.candidates:
                        for part in response.candidates[0].content.parts:
                            if part.inline_data and part.inline_data.mime_type.startswith("image/"):
                                # Save image
                                filename = f"{session_id[:12]}_concept_{idx}.png"
                                filepath = output_dir / filename
                                filepath.write_bytes(part.inline_data.data)

                                concepts.append({
                                    "id": f"concept_{idx}",
                                    "image_path": f"/outputs/concepts/{filename}",
                                    "prompt": enhanced_prompt,
                                    "index": idx,
                                    "iteration": 0,
                                })
                                image_saved = True
                                logger.info("  ✅ Concept %d saved: %s", idx, filename)
                                break

                    if image_saved:
                        break
                    else:
                        logger.warning("  ⚠️ No image in response for concept %d", idx)
                        attempt += 1

                except Exception as exc:
                    logger.warning("  ⚠️ Concept %d attempt %d failed: %s", idx, attempt + 1, exc)
                    attempt += 1
                    if "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc):
                        wait = min(15 * (attempt + 1), 60)
                        logger.info("  ⏳ Rate limited, waiting %ds…", wait)
                        time.sleep(wait)
                    elif attempt < max_attempts:
                        time.sleep(2)

        return concepts

    def analyze_image(self, image_path: str | Path, prompt: str) -> str:
        """Analyze an image using Gemini's vision capabilities.

        Args:
            image_path: Path to the image file.
            prompt: Analysis prompt.

        Returns:
            Gemini's text response.
        """
        from google.genai import types

        image_data = Path(image_path).read_bytes()
        mime_type = "image/png" if str(image_path).endswith(".png") else "image/jpeg"

        response = self.client.models.generate_content(
            model="gemini-2.0-flash",
            contents=[
                types.Part.from_bytes(data=image_data, mime_type=mime_type),
                prompt,
            ],
        )
        return response.text

    def analyze_image_json(self, image_path: str | Path, prompt: str) -> dict:
        """Analyze an image and return structured JSON."""
        import json

        text = self.analyze_image(image_path, prompt + "\nReturn ONLY a JSON object.")

        # Clean and parse JSON
        text = text.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1] if "\n" in text else text[3:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()
        if text.startswith("json"):
            text = text[4:].strip()

        try:
            return json.loads(text)
        except json.JSONDecodeError:
            logger.warning("Failed to parse Gemini JSON response: %s", text[:200])
            return {"raw_response": text}
