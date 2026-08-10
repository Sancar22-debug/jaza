"""
Jaza AI Server — Ollama VLM Client (Qwen2.5-VL-3B)
====================================================
Async HTTP client for the vision-language model running on Ollama.
Accepts an image path, base64-encodes it, and sends it alongside a text
prompt to Ollama's ``/api/generate`` endpoint.

Usage::

    client = VLMClient()
    desc   = await client.analyze_image("photo.jpg", "Describe this fence style.")
    data   = await client.analyze_image_json("photo.jpg", "Return JSON: {style: ...}")
"""

from __future__ import annotations

import base64
import json
import logging
import re
from pathlib import Path
from typing import Any

import httpx

from config import OLLAMA_BASE_URL, OLLAMA_VLM_MODEL, OLLAMA_TIMEOUT_SECONDS

logger = logging.getLogger(__name__)


class VLMClient:
    """Async wrapper around the Ollama ``/api/generate`` endpoint for the
    Qwen2.5-VL-3B vision-language model.
    """

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model: str = OLLAMA_VLM_MODEL,
        timeout: int = OLLAMA_TIMEOUT_SECONDS,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout

    # ── Helpers ─────────────────────────────────────────────────────────

    @staticmethod
    def _encode_image(image_path: str | Path) -> str:
        """Read an image file and return its base64-encoded string.

        Raises:
            FileNotFoundError: If *image_path* does not exist.
        """
        path = Path(image_path)
        if not path.exists():
            raise FileNotFoundError(f"Image not found: {path}")
        return base64.b64encode(path.read_bytes()).decode("utf-8")

    # ── Core analysis ───────────────────────────────────────────────────

    async def analyze_image(
        self,
        image_path: str | Path,
        prompt: str,
    ) -> str:
        """Send an image + text prompt to the VLM and return the text response.

        Args:
            image_path: Path to an image file (JPEG, PNG, WebP …).
            prompt: The question / instruction about the image.

        Returns:
            The model's text response.

        Raises:
            FileNotFoundError: If *image_path* doesn't exist.
            httpx.ConnectError: If Ollama is unreachable.
            httpx.HTTPStatusError: On non-2xx responses.
        """
        b64_image = self._encode_image(image_path)

        payload: dict[str, Any] = {
            "model": self._model,
            "prompt": prompt,
            "images": [b64_image],
            "stream": False,
            "keep_alive": 0,
        }

        url = f"{self._base_url}/api/generate"
        logger.debug(
            "VLM request → %s  model=%s  image=%s  prompt_len=%d",
            url,
            self._model,
            image_path,
            len(prompt),
        )

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                response_text: str = data.get("response", "")
                logger.debug("VLM response (%d chars)", len(response_text))
                return response_text

        except httpx.ConnectError:
            logger.error(
                "❌ Cannot reach Ollama at %s — is it running?  "
                "Start with: ollama serve",
                self._base_url,
            )
            raise
        except httpx.HTTPStatusError as exc:
            logger.error(
                "❌ Ollama returned HTTP %d: %s",
                exc.response.status_code,
                exc.response.text[:300],
            )
            raise
        except Exception as exc:
            logger.error("❌ VLM analysis failed: %s", exc)
            raise

    # ── JSON-mode convenience ───────────────────────────────────────────

    async def analyze_image_json(
        self,
        image_path: str | Path,
        prompt: str,
    ) -> dict:
        """Analyze an image and parse the response as JSON.

        The prompt should instruct the model to return JSON.  The method
        applies best-effort extraction (strips fences, matches braces).

        Args:
            image_path: Path to an image file.
            prompt: Instruction that requests JSON output.

        Returns:
            The parsed JSON object.

        Raises:
            json.JSONDecodeError: If no valid JSON can be extracted.
        """
        raw = await self.analyze_image(image_path, prompt)
        return self._extract_json(raw)

    # ── JSON extraction (shared with llm_client) ────────────────────────

    @staticmethod
    def _extract_json(text: str) -> dict:
        """Best-effort JSON extraction from possibly messy VLM output."""
        text = text.strip()

        # 1. Direct parse
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            pass

        # 2. Strip markdown code fences
        cleaned = re.sub(r"```(?:json)?\s*", "", text)
        cleaned = cleaned.replace("```", "").strip()
        try:
            return json.loads(cleaned)
        except json.JSONDecodeError:
            pass

        # 3. Brace-matching extraction
        for open_ch, close_ch in [("{", "}"), ("[", "]")]:
            start = cleaned.find(open_ch)
            if start == -1:
                continue
            depth = 0
            for i, ch in enumerate(cleaned[start:], start=start):
                if ch == open_ch:
                    depth += 1
                elif ch == close_ch:
                    depth -= 1
                    if depth == 0:
                        candidate = cleaned[start : i + 1]
                        candidate = re.sub(r",(\s*[}\]])", r"\1", candidate)
                        try:
                            return json.loads(candidate)
                        except json.JSONDecodeError:
                            break

        raise json.JSONDecodeError(
            "Could not extract valid JSON from VLM response", text, 0
        )
