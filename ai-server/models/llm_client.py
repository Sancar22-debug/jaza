"""
Jaza AI Server — Ollama LLM Client (Qwen2.5-7B-Instruct)
=========================================================
Async HTTP client that talks to a local Ollama instance for text generation.
Does NOT consume GPU VRAM managed by :mod:`model_manager` — Ollama handles
its own memory lifecycle.

Usage::

    client = LLMClient()
    answer  = await client.generate("What colour is the sky?")
    data    = await client.generate_json("Return JSON: {answer: ...}")
"""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from config import OLLAMA_BASE_URL, OLLAMA_LLM_MODEL, OLLAMA_TIMEOUT_SECONDS

logger = logging.getLogger(__name__)


class LLMClient:
    """Async wrapper around the Ollama ``/api/generate`` endpoint for the
    Qwen2.5-7B-Instruct model.
    """

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model: str = OLLAMA_LLM_MODEL,
        timeout: int = OLLAMA_TIMEOUT_SECONDS,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout

    # ── Core generation ─────────────────────────────────────────────────

    async def generate(
        self,
        prompt: str,
        system_prompt: str = "",
    ) -> str:
        """Send a prompt to the LLM and return the full text response.

        Args:
            prompt: The user message / instruction.
            system_prompt: Optional system-level context.

        Returns:
            The model's text response.

        Raises:
            httpx.HTTPStatusError: On non-2xx responses from Ollama.
            httpx.ConnectError: If Ollama is unreachable.
        """
        payload: dict[str, Any] = {
            "model": self._model,
            "prompt": prompt,
            "stream": False,
            "keep_alive": 0,
        }
        if system_prompt:
            payload["system"] = system_prompt

        url = f"{self._base_url}/api/generate"
        logger.debug("LLM request → %s  model=%s  prompt_len=%d", url, self._model, len(prompt))

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                response_text: str = data.get("response", "")
                logger.debug("LLM response (%d chars)", len(response_text))
                return response_text

        except httpx.ConnectError:
            logger.error(
                "❌ Cannot reach Ollama at %s — is it running?  "
                "Start with: ollama serve",
                self._base_url,
            )
            raise
        except httpx.HTTPStatusError as exc:
            logger.error("❌ Ollama returned HTTP %d: %s", exc.response.status_code, exc.response.text[:300])
            raise
        except Exception as exc:
            logger.error("❌ LLM generation failed: %s", exc)
            raise

    # ── JSON-mode convenience ───────────────────────────────────────────

    async def generate_json(
        self,
        prompt: str,
        system_prompt: str = "",
    ) -> dict:
        """Generate a response and parse it as JSON.

        The method first tries ``json.loads`` on the raw response.  If that
        fails it attempts to extract the first ``{…}`` or ``[…]`` block and
        strips markdown fences, trailing commas, etc.

        Args:
            prompt: The user message — should instruct the model to emit JSON.
            system_prompt: Optional system-level context.

        Returns:
            The parsed JSON object (``dict`` or ``list``).

        Raises:
            json.JSONDecodeError: If no valid JSON can be extracted.
        """
        raw = await self.generate(prompt, system_prompt=system_prompt)
        return self._extract_json(raw)

    # ── JSON extraction helpers ─────────────────────────────────────────

    @staticmethod
    def _extract_json(text: str) -> dict:
        """Best-effort JSON extraction from possibly messy LLM output."""
        text = text.strip()

        # 1. Direct parse
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            pass

        # 2. Strip markdown code fences
        import re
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
                        # Strip trailing commas before ] or }
                        candidate = re.sub(r",(\s*[}\]])", r"\1", candidate)
                        try:
                            return json.loads(candidate)
                        except json.JSONDecodeError:
                            break

        raise json.JSONDecodeError(
            "Could not extract valid JSON from LLM response", text, 0
        )
