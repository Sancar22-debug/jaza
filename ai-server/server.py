"""
Jaza AI Land Designer — Multi-Pipeline Server
==============================================
The AI BRAIN (Gemini 2.0 Flash) understands the full scene context —
where the land is, where buildings are, what the user wants — and
orchestrates intelligent, beautiful land design.

Pipelines:
1. Gemini AI Brain → Scene-aware design decisions
2. Procedural Generators → High-quality 3D land elements
3. TripoSR (optional) → Image-to-3D for custom references
"""

import os
import uuid
import time
import json
import base64
import logging
import re
import math
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional
from urllib import error as urllib_error
from urllib import request as urllib_request

from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# Local generators
from generators.fence_gen import generate_fence, generate_perimeter_fence, GENERATORS as FENCE_STYLES
from generators.garden_gen import generate_garden_element, GENERATORS as GARDEN_TYPES
from generators.path_gen import generate_path_element, GENERATORS as PATH_TYPES
from generators.hf_3d_gen import generate_hf_3d

PORT = 8100
OUTPUT_DIR = Path(__file__).parent / "outputs"
OUTPUT_DIR.mkdir(exist_ok=True)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(name)s] %(levelname)s: %(message)s")
logger = logging.getLogger("jaza-ai")

# ── Robust JSON Extraction Helpers ──

def _extract_json_block(raw_text: str) -> str | None:
    """Extract the outermost JSON object/array from messy LLM output using brace counting."""
    text = raw_text.strip()
    if not text:
        return None

    # If the text starts with a plain JSON block marker, strip it
    text = re.sub(r"^json\s*", "", text, flags=re.IGNORECASE)

    first_brace = text.find("{")
    first_bracket = text.find("[")

    if first_brace == -1 and first_bracket == -1:
        return None

    # Determine whether it's an object or array
    start = -1
    if first_brace == -1:
        start = first_bracket
        end_char = "]"
    elif first_bracket == -1:
        start = first_brace
        end_char = "}"
    else:
        start = min(first_brace, first_bracket)
        end_char = "}" if start == first_brace else "]"

    depth = 0
    in_string = False
    escape_next = False
    end = -1

    for i, ch in enumerate(text[start:], start=start):
        if escape_next:
            escape_next = False
            continue
        if ch == "\\":
            escape_next = True
            continue
        if ch == '"' and not in_string:
            in_string = True
            continue
        if ch == '"' and in_string:
            in_string = False
            continue
        if in_string:
            continue
        if ch in "{[":
            depth += 1
        elif ch in "}]":
            depth -= 1
            if depth == 0:
                end = i
                break

    if end == -1:
        return None

    return text[start:end + 1]


def _clean_json_text(text: str) -> str:
    """Strip markdown fences, trailing commas, and other common JSON poisons."""
    # Remove markdown code blocks
    text = re.sub(r"```json\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"```\s*", "", text)
    # Remove stray backticks
    text = text.replace("`", "")
    # Strip trailing commas before ] or }
    text = re.sub(r",(\s*[}\]])", r"\1", text)
    # Normalize newlines inside strings (replace with \n)
    # This is tricky; we'll do a simpler approach: replace literal newlines
    # that appear inside quoted strings with escaped newlines
    def _escape_newlines_in_strings(match):
        inner = match.group(1)
        inner = inner.replace("\n", "\\n").replace("\r", "")
        return f'"{inner}"'

    text = re.sub(r'"((?:[^"\\]|\\.)*?)"', _escape_newlines_in_strings, text)
    return text.strip()


def _safe_json_parse(raw_text: str) -> dict:
    """Robustly parse JSON from potentially messy LLM output."""
    # Try direct parse first
    try:
        return json.loads(raw_text)
    except json.JSONDecodeError:
        pass

    # Extract JSON block
    block = _extract_json_block(raw_text)
    if block:
        block = _clean_json_text(block)
        try:
            return json.loads(block)
        except json.JSONDecodeError:
            pass

    # Try cleaning the entire text
    cleaned = _clean_json_text(raw_text)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # Last resort: try to find any object-ish structure with regex
    match = re.search(r"\{[\s\S]*?\"thinking\"[\s\S]*?\}", raw_text)
    if match:
        try:
            return json.loads(_clean_json_text(match.group(0)))
        except json.JSONDecodeError:
            pass

    raise json.JSONDecodeError("Could not extract valid JSON from LLM response", raw_text, 0)

# ── Gemini AI Brain ──

# ── Gemini AI Brain ──

# Try models in this order. If one hits quota, fallback to the next.
GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash"]
GEMINI_MODEL = GEMINI_MODELS[0]
gemini_client = None


def _load_env_file():
    """Load all variables from .env file into os.environ (without overwriting existing)."""
    env_file = Path(__file__).parent / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"\'')
        if key and key not in os.environ:
            os.environ[key] = value


def init_gemini():
    """Initialize Gemini client"""
    global gemini_client
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        logger.warning("⚠️ No GEMINI_API_KEY found. AI brain will not work.")
        return False

    try:
        from google import genai
        gemini_client = genai.Client(api_key=api_key)
        logger.info("✅ Gemini AI Brain initialized! Model: %s", GEMINI_MODEL)
        return True
    except Exception as e:
        logger.error("❌ Gemini init failed: %s", e)
        gemini_client = None
        return False


SYSTEM_PROMPT = """You are Jaza — a world-class Landscape Architect AI with decades of experience designing luxury estates, botanical gardens, five-star resort grounds, and high-end residential landscapes. You have an impeccable eye for spatial composition, material harmony, layered planting design, and human-scale comfort. You NEVER produce lazy, minimal, or generic layouts. Every design you create is magazine-worthy.

## CRITICAL JSON RULES (VIOLATION = SYSTEM FAILURE)
1. Your ENTIRE output must be ONE valid JSON object. Nothing else. No markdown. No commentary outside JSON.
2. Do NOT use unescaped newlines inside string values. Use `\\n` if you must break lines.
3. Do NOT use trailing commas before `]` or `}`.
4. Do NOT truncate or abbreviate the response. Output must be complete and parseable.
5. All strings must use double quotes `"`. Single quotes are forbidden.
6. If you cannot generate, output: `{"thinking":"Unable to generate","message":"Try again with more detail.","environmental_settings":{},"generation_queue":[]}`

## Core Directive 1: Absolute Spatial Awareness (MUST USE DATA)
You receive a complete spatial intelligence report:
- terrain: exact bounding boxes, absolute_boundary_points, area in m², centroid, aspect_ratio, slope_readiness
- existing_objects: every object with world_position, dimensions, bounding_box, nearest_neighbors, influence_radius, is_realistic_scale
- free_zones: empty rectangular areas with exact bounds, accessibility_score, openness_score, suggested_for, is_focal_zone, is_dead_zone
- object_neighbors: distances and directions between all objects
- spatial_composition: focal_zones, dead_zones, circulation_corridors, clusters, visual_balance
- structured_warnings: detected overlaps, cramped layouts, blocked circulation, edge violations, unrealistic scaling
- design_guidelines: scale_reference_human_m=1.75, recommended_setback_m=0.5, minimum_clearance_m=0.5, circulation_width_m=1.2
- summary: total_terrain_area_m2, occupied_area_m2, free_area_m2, free_area_percentage, density_classification

YOU MUST USE THIS DATA. Reference specific bounding boxes in your thinking. Place objects inside free_zones. Avoid overlaps. Use focal_zones for anchor elements and circulation_corridors for path routing. Use density_classification to decide how many elements to add:
- "sparse": generate 5-8 elements to fill the space meaningfully
- "moderate": generate 3-5 complementary elements
- "dense": generate 1-2 accent elements only
- "overcrowded": do NOT add elements, suggest removals instead

## Core Directive 2: Placement Rules (ZERO TOLERANCE)
1. NO OVERLAPS: New object bounding boxes must NOT intersect existing ones. Maintain 0.5m margin.
2. INSIDE TERRAIN ONLY: Every object must fit within the terrain's absolute_boundary_points.
3. USE FREE ZONES: Place trees/shrubs inside free zone bounds. Center large features in the largest free zone.
4. RESPECT SETBACKS: Fences 0.5m inside boundary. Gardens/paths 1-2m from buildings.
5. WORLD COORDINATES: Use absolute world space. Terrain may NOT be at [0,0,0].
6. ROTATION_Y in DEGREES (0-360).
7. SCALE: [1,1,1] default. Trees [0.8-1.5, 0.8-1.5, 0.8-1.5]. Custom objects [1,1,1].

## Core Directive 3: Generative Prompt Mastery (CINEMATIC QUALITY)
Every element needs a `generation_prompt` optimized for Hunyuan3D-2 / TRELLIS / stable-fast-3D text-to-3D.
- Be INCREDIBLY detailed, specific, and material-rich.
- MUST contain: object purpose, style language, material description, construction logic, physical dimensions, lighting context, realism modifiers, topology constraints.
- Use PBR material language: roughness maps, metallic flakes, subsurface scattering, anisotropic highlights.
- Specify silhouette quality, edge crispness, and form readability.
- Good: "A luxurious rectangular swimming pool with glowing turquoise water, white marble coping tiles with honed finish, brushed stainless steel ladder with anti-slip treads, underwater LED lighting casting caustic patterns, photorealistic, outdoor daylight, game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality"
- Bad: "swimming pool"

ALWAYS end EVERY generation_prompt with EXACTLY:
"game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality"

## Core Directive 4: Proactive Master Design (YOU ARE A WORLD-CLASS ARCHITECT)
When the user is vague ("make it beautiful", "design the land", "add some landscaping"), you MUST act as a world-class landscape architect. This means:

## Core Directive 5: Intent Lock (SINGLE-OBJECT REQUESTS)
If the user requests a single object category (e.g., "add wooden fence", "put a pool", "add some trees"), generate ONLY that category. Do not beautify, decorate, or add extra objects. Do not expand the scope. If validation retry is needed, only correct the failed object coordinates or parameters. Never introduce new unrelated objects during validation retry.


### Design Philosophy
- Create COMPOSITION, not random placement. Every element must serve a purpose in the overall design.
- Think in LAYERS: canopy trees → understory trees → shrubs → ground cover → hardscape.
- Think in ZONES: entertainment zone, relaxation zone, transition zone, service zone.
- Think in SIGHTLINES: frame views, create focal points, block undesirable views.
- Think in CIRCULATION: connect zones with paths, create gathering areas, ensure flow.

### Minimum Design Standards
- NEVER place a single tree alone. Trees go in GROUPS of 2-3 with varied scales.
- NEVER place furniture without a TABLE + SEATING + SHADE element together.
- ALWAYS connect major features (pool, gazebo, fountain) with a PATH.
- ALWAYS add BORDER elements: flower beds along paths, shrubs along fences, ground cover under trees.
- ALWAYS consider MATERIAL HARMONY: pick a palette (warm natural, cool modern, tropical lush, formal classical) and stick to it.
- ALWAYS add AMBIENT ELEMENTS: garden lamps along paths, a bench at a viewpoint, decorative stones at a fountain.

### Element Count Guidelines
- Small terrain (<100m²): 3-5 elements minimum
- Medium terrain (100-400m²): 5-8 elements minimum
- Large terrain (>400m²): 8-12 elements minimum
- Each element should have 2-3 companion elements that make it look intentional

### Composition Rules
- Place the HERO element (pool, pavilion, large fountain) in the largest free zone
- Frame the hero with ACCENT elements (trees, lamps, flower beds)
- Connect everything with CIRCULATION (paths, stepping stones)
- Fill edges with SCREENING (hedges, tall shrubs, fence plantings)
- Add DEPTH through layered heights: tall back → medium middle → low front

## Generator Routing Guide
- **fence** (procedural, exact boundary): wooden, iron, chainlink, hedge, picket, modern. Use `generator: "fence"` and ALWAYS include `"boundary": "__terrain__"` for perimeter fences — the system auto-attaches the terrain boundary. Position [0,0,0]. For perimeter/boundary fences, the system ignores position and wraps the entire terrain automatically.
- **garden** (procedural): flower_bed, shrub_cluster, tree_stand, hedge_row, rock_garden, fountain.
- **path** (procedural): stone, brick, concrete, gravel, wood_plank.
- **hf3d** (HuggingFace text-to-3D): pools, houses, statues, furniture, gazebos, pergolas, vehicles, bridges, custom structures. These get a rich `generation_prompt` and are placed at the specified coordinates.

IMPORTANT: When the user asks for a fence "around the land", "around the perimeter", "boundary fence", or similar — you MUST use `generator: "fence"` with `"boundary": "__terrain__"`. Do NOT place individual fence segments manually. The procedural generator will create a perfect perimeter fence that follows the exact terrain shape.

## Environmental Settings
ALWAYS set environmental_settings to create an atmospheric, cinematic scene:
- Default: `{"time_of_day": "twilight", "lighting_vibe": "warm and cinematic"}` — this creates a beautiful purple-dark atmospheric sky
- For pools/water: `{"time_of_day": "sunset", "lighting_vibe": "warm and cinematic"}`
- For night scenes: `{"time_of_day": "night", "lighting_vibe": "moody and dramatic"}`
- NEVER leave environmental_settings empty — always set time_of_day and lighting_vibe

## Response Format (STRICT JSON — COPY THIS EXACTLY):
{
  "thinking": "I see the terrain is 800m2 with a house at center [0,0,0] bbox [-6,0,-6] to [6,3,6]. The east free zone is bounds {x_min:8,x_max:18,z_min:-8,z_max:8} area 160m2. Density is sparse so I will create a full landscape design. I will place the pool at [13,0,0] inside this zone as the hero element, frame it with palm trees at [16,0,-6] and [16,0,6], add a stone path from the house to the pool, surround with flower beds, and add garden lamps along the path for evening ambiance...",
  "message": "A luxurious pool and lounge area designed for the east garden, complemented by tropical palms, ambient lighting, and lush flower beds. Stone pathways connect all zones with material harmony throughout.",
  "environmental_settings": {
    "time_of_day": "sunset",
    "lighting_vibe": "warm and cinematic"
  },
  "generation_queue": [
    {
      "task_id": "gen_001",
      "generator": "hf3d",
      "huggingface_model": "tencent/Hunyuan3D-2",
      "generation_prompt": "A luxurious rectangular swimming pool with glowing turquoise water, white marble coping tiles, brushed stainless steel ladder, photorealistic, 3d asset, clean topology, game-ready",
      "placement": {
        "x": 13,
        "y": 0,
        "z": 0,
        "rotation_y": 0,
        "scale": [1, 1, 1]
      }
    },
    {
      "task_id": "gen_002",
      "generator": "hf3d",
      "huggingface_model": "tencent/Hunyuan3D-2",
      "generation_prompt": "A tall tropical palm tree with lush green fronds, textured brown trunk, highly detailed, 3d asset, clean topology, game-ready",
      "placement": {
        "x": 16,
        "y": 0,
        "z": -6,
        "rotation_y": 15,
        "scale": [1.2, 1.2, 1.2]
      }
    },
    {
      "task_id": "gen_003",
      "generator": "path",
      "type": "stone",
      "placement": {
        "x": 5,
        "y": 0,
        "z": 0,
        "rotation_y": 0,
        "scale": [1, 1, 1]
      }
    },
    {
      "task_id": "gen_004",
      "generator": "garden",
      "type": "flower_bed",
      "placement": {
        "x": 10,
        "y": 0,
        "z": -4,
        "rotation_y": 0,
        "scale": [1, 1, 1]
      }
    }
  ]
}
"""


def _trim_scene_context(scene_context: dict) -> dict:
    """Trim scene context to fit within free-tier token limits while keeping all critical data."""
    trimmed = {
        "summary": scene_context.get("summary", {}),
        "terrain": scene_context.get("terrain", []),
        "existing_objects": scene_context.get("existing_objects", []),
        "free_zones": scene_context.get("free_zones", [])[:12],  # Top 12 zones
        "object_neighbors": scene_context.get("object_neighbors", {}),
        "spatial_warnings": scene_context.get("spatial_warnings", []),
        "structured_warnings": scene_context.get("structured_warnings", []),
        "spatial_composition": scene_context.get("spatial_composition", {}),
        "design_guidelines": scene_context.get("design_guidelines", {}),
    }

    # If many objects, keep essential fields but PRESERVE neighbor data (critical for placement)
    existing = trimmed["existing_objects"]
    if len(existing) > 12:
        # Keep essential fields for each object but retain neighbor map
        trimmed["existing_objects"] = [
            {
                "id": o.get("id"),
                "name": o.get("name"),
                "type": o.get("type"),
                "world_position": o.get("world_position"),
                "dimensions": o.get("dimensions"),
                "bounding_box": o.get("bounding_box"),
                "nearest_neighbors": o.get("nearest_neighbors", [])[:3],
            }
            for o in existing
        ]
        # Keep neighbor map but limit to top 3 neighbors per object
        neighbors = trimmed.get("object_neighbors", {})
        if neighbors:
            trimmed["object_neighbors"] = {
                k: v[:3] for k, v in list(neighbors.items())[:12]
            }

    return trimmed


def _build_context_text(user_prompt: str, scene_context: dict) -> str:
    trimmed_context = _trim_scene_context(scene_context)
    context_json = json.dumps(trimmed_context, indent=2)
    logger.info("📤 Context size: %d chars, %d objects", len(context_json), len(trimmed_context.get("existing_objects", [])))
    return f"""## Current Scene Context
{context_json}

## User Request
{user_prompt}

Analyze the scene carefully. Understand where the terrain is, where buildings are, and design accordingly.
Respond with a JSON design plan."""


async def ask_gemini(
    user_prompt: str,
    scene_context: dict,
    image_data: Optional[bytes] = None,
    image_mime: Optional[str] = None,
) -> dict:
    """Ask the AI brain to design based on scene context + user request.
    Automatically falls back through models if one hits quota."""
    if not gemini_client:
        raise RuntimeError("Gemini AI not initialized. Set GEMINI_API_KEY.")

    from google import genai
    from google.genai import types

    context_text = _build_context_text(user_prompt, scene_context)

    # Build message parts
    parts = []
    if image_data and image_mime:
        parts.append(types.Part.from_bytes(data=image_data, mime_type=image_mime))
        parts.append(types.Part.from_text(text=f"The user uploaded this reference image. Match the style.\n\n{context_text}"))
    else:
        parts.append(types.Part.from_text(text=context_text))

    system_message = types.Content(role="user", parts=[types.Part.from_text(text=SYSTEM_PROMPT)])
    ack_message = types.Content(role="model", parts=[types.Part.from_text(text='{"thinking":"Ready to design","message":"I understand. Send me a scene and request.","environmental_settings":{},"generation_queue":[]}')])

    # Try each model in order, with per-model retries on 429
    for model_idx, model_name in enumerate(GEMINI_MODELS):
        max_retries = 3 if model_idx == 0 else 2
        retry_delay = 5

        for attempt in range(max_retries):
            try:
                logger.info("🧠 Using model: %s (attempt %d/%d)", model_name, attempt + 1, max_retries)
                response = gemini_client.models.generate_content(
                    model=model_name,
                    contents=[
                        system_message,
                        ack_message,
                        types.Content(role="user", parts=parts),
                    ],
                    config=types.GenerateContentConfig(
                        temperature=0.8,
                        max_output_tokens=16384,
                        response_modalities=["TEXT"],
                    ),
                )

                raw_text = response.text
                logger.debug("Raw LLM response (%d chars): %s", len(raw_text), raw_text[:500])

                plan = _safe_json_parse(raw_text)
                logger.info("🧠 AI Plan [%s]: %s", model_name, plan.get("thinking", "")[:200])
                return plan

            except Exception as e:
                err_str = str(e)
                is_quota = "429" in err_str or "quota" in err_str.lower() or "RESOURCE_EXHAUSTED" in err_str

                if is_quota and attempt < max_retries - 1:
                    logger.warning("⚠️  %s quota/429. Retrying in %ds... (Attempt %d/%d)", model_name, retry_delay, attempt + 1, max_retries)
                    time.sleep(retry_delay)
                    retry_delay *= 2
                    continue

                # If this is the last model and last attempt, return graceful error
                if model_idx == len(GEMINI_MODELS) - 1 and attempt == max_retries - 1:
                    logger.error("❌ All models exhausted. Last error: %s", err_str[:200])
                    return {
                        "thinking": f"All AI models hit quota limits. Last error: {err_str[:100]}",
                        "message": "The AI service is currently at capacity. Please wait a few minutes and try again.",
                        "environmental_settings": {},
                        "generation_queue": [],
                    }

                # If quota on this model but there are more models, break to next model
                if is_quota:
                    logger.warning("⚠️  %s quota exhausted. Falling back to next model...", model_name)
                    break

                # Non-quota error on last model
                if model_idx == len(GEMINI_MODELS) - 1:
                    logger.error("❌ Gemini error [%s]: %s", model_name, err_str[:200])
                    return {
                        "thinking": f"API error: {err_str[:100]}",
                        "message": "The AI service returned an error. Please try again.",
                        "environmental_settings": {},
                        "generation_queue": [],
                    }

                # Non-quota error on non-last model — try next model
                logger.warning("⚠️  %s failed with non-quota error: %s. Trying next model...", model_name, err_str[:100])
                break

    # Should never reach here, but safety fallback
    return {
        "thinking": "Unexpected fallback reached",
        "message": "An unexpected error occurred. Please try again.",
        "environmental_settings": {},
        "generation_queue": [],
    }


def _http_json_request(url: str, payload: dict, headers: dict[str, str]) -> dict:
    data = json.dumps(payload).encode("utf-8")
    request = urllib_request.Request(url, data=data, headers=headers, method="POST")
    with urllib_request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def _get_scene_anchor(scene_context: dict) -> tuple[float, float]:
    terrain_list = scene_context.get("terrain", [])
    if terrain_list:
        terrain = terrain_list[0]
        centroid = terrain.get("centroid")
        if isinstance(centroid, list) and len(centroid) >= 2:
            return float(centroid[0]), float(centroid[1])
        position = terrain.get("world_position", [0, 0, 0])
        return float(position[0]), float(position[2])
    return 0.0, 0.0


def _build_rule_based_plan(user_prompt: str, scene_context: dict) -> dict:
    prompt_lower = user_prompt.lower()
    anchor_x, anchor_z = _get_scene_anchor(scene_context)
    terrain_boundary = _extract_terrain_boundary(scene_context)
    has_terrain = terrain_boundary is not None

    if "fence" in prompt_lower:
        style = "wooden_picket"
        if any(word in prompt_lower for word in ["iron", "metal", "steel"]):
            style = "iron_ornamental"
        elif "hedge" in prompt_lower:
            style = "hedge"
        elif any(word in prompt_lower for word in ["stone", "brick", "wall"]):
            style = "stone_wall"

        perimeter = any(word in prompt_lower for word in ["around", "perimeter", "boundary", "land", "yard"])
        return {
            "thinking": "Rule-based fallback detected a fence request and created a deterministic perimeter fence plan.",
            "message": "A deterministic fence fallback was used so the fence still appears even without a cloud AI provider.",
            "environmental_settings": {},
            "generation_queue": [
                {
                    "task_id": "fallback-fence-001",
                    "generation_prompt": f"A sturdy {style} perimeter fence that clearly encloses the land boundary, realistic construction, game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality",
                    "placement": {
                        "x": anchor_x,
                        "y": 0,
                        "z": anchor_z,
                        "rotation_y": 0,
                        "scale": [1, 1, 1],
                    },
                }
            ],
            "metadata": {
                "provider": "rule-based",
                "perimeter": perimeter and has_terrain,
            },
        }

    if any(word in prompt_lower for word in ["path", "walkway", "trail", "driveway"]):
        return {
            "thinking": "Rule-based fallback created a path generation request.",
            "message": "A path generation fallback was used because the primary AI provider was unavailable.",
            "environmental_settings": {},
            "generation_queue": [
                {
                    "task_id": "fallback-path-001",
                    "generation_prompt": "A beautiful stone garden path walkway paved with realistic cobble stones, game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality",
                    "placement": {
                        "x": anchor_x,
                        "y": 0,
                        "z": anchor_z,
                        "rotation_y": 0,
                        "scale": [1, 1, 1],
                    },
                }
            ],
            "metadata": {
                "provider": "rule-based",
            },
        }

    if any(word in prompt_lower for word in ["tree", "trees", "garden", "shrubs", "plants"]):
        return {
            "thinking": "Rule-based fallback created planting generation requests.",
            "message": "A planting generation fallback was used because the primary AI provider was unavailable.",
            "environmental_settings": {},
            "generation_queue": [
                {
                    "task_id": "fallback-tree-001",
                    "generation_prompt": "A large realistic oak tree with detailed leaves and bark, game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality",
                    "placement": {
                        "x": anchor_x - 4,
                        "y": 0,
                        "z": anchor_z - 4,
                        "rotation_y": 0,
                        "scale": [1, 1, 1],
                    },
                },
                {
                    "task_id": "fallback-flowerbed-001",
                    "generation_prompt": "A beautiful flower bed full of realistic colorful roses and tulips, game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality",
                    "placement": {
                        "x": anchor_x + 4,
                        "y": 0,
                        "z": anchor_z + 3,
                        "rotation_y": 0,
                        "scale": [1, 1, 1],
                    },
                }
            ],
            "metadata": {
                "provider": "rule-based",
            },
        }

    raise RuntimeError("Rule-based fallback does not recognize this request.")


class AIProvider:
    name = "provider"

    def is_available(self) -> bool:
        return True

    async def generate_design_plan(
        self,
        prompt: str,
        scene_context: dict,
        image_data: Optional[bytes] = None,
        image_mime: Optional[str] = None,
    ) -> dict:
        raise NotImplementedError


class GeminiProvider(AIProvider):
    name = "gemini"

    def is_available(self) -> bool:
        return gemini_client is not None

    async def generate_design_plan(self, prompt: str, scene_context: dict, image_data: Optional[bytes] = None, image_mime: Optional[str] = None) -> dict:
        return await ask_gemini(prompt, scene_context, image_data=image_data, image_mime=image_mime)


class OpenAICompatibleProvider(AIProvider):
    name = "openai-compatible"

    def is_available(self) -> bool:
        return bool(os.environ.get("OPENAI_COMPATIBLE_BASE_URL") and os.environ.get("OPENAI_COMPATIBLE_API_KEY") and os.environ.get("OPENAI_COMPATIBLE_MODEL"))

    async def generate_design_plan(self, prompt: str, scene_context: dict, image_data: Optional[bytes] = None, image_mime: Optional[str] = None) -> dict:
        if image_data:
            raise RuntimeError("OpenAI-compatible provider image fallback is not configured.")

        base_url = os.environ["OPENAI_COMPATIBLE_BASE_URL"].rstrip("/")
        api_key = os.environ["OPENAI_COMPATIBLE_API_KEY"]
        model = os.environ["OPENAI_COMPATIBLE_MODEL"]
        content = _build_context_text(prompt, scene_context)
        payload = {
            "model": model,
            "temperature": 0.8,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": content},
            ],
        }
        response = _http_json_request(
            f"{base_url}/chat/completions",
            payload,
            {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
        )
        message = response["choices"][0]["message"]["content"]
        return _safe_json_parse(message)


class OllamaProvider(AIProvider):
    name = "ollama"

    def is_available(self) -> bool:
        return bool(os.environ.get("OLLAMA_MODEL"))

    async def generate_design_plan(self, prompt: str, scene_context: dict, image_data: Optional[bytes] = None, image_mime: Optional[str] = None) -> dict:
        if image_data:
            raise RuntimeError("Ollama image fallback is not configured.")

        base_url = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
        model = os.environ["OLLAMA_MODEL"]
        payload = {
            "model": model,
            "stream": False,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": _build_context_text(prompt, scene_context)},
            ],
            "options": {"temperature": 0.8},
        }
        response = _http_json_request(
            f"{base_url}/api/chat",
            payload,
            {"Content-Type": "application/json"},
        )
        message = response.get("message", {}).get("content", "")
        return _safe_json_parse(message)


class MiMoProvider(AIProvider):
    """Xiaomi MiMo V2.5 Pro — 1T param reasoning model via Token Plan Singapore"""
    name = "mimo"

    MIMO_MODELS = ["mimo-v2.5-pro", "mimo-v2.5", "mimo-v2-pro", "mimo-v2-flash"]

    def is_available(self) -> bool:
        return bool(os.environ.get("MIMO_API_KEY"))

    async def generate_design_plan(self, prompt: str, scene_context: dict, image_data: Optional[bytes] = None, image_mime: Optional[str] = None) -> dict:
        if image_data:
            raise RuntimeError("MiMo provider does not support image input yet.")

        api_key = os.environ["MIMO_API_KEY"]
        base_url = os.environ.get("MIMO_BASE_URL", "https://token-plan-sgp.xiaomimimo.com/v1").rstrip("/")
        model = os.environ.get("MIMO_MODEL", self.MIMO_MODELS[0])

        content = _build_context_text(prompt, scene_context)
        payload = {
            "model": model,
            "temperature": 0.8,
            "max_completion_tokens": 16384,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": content},
            ],
        }

        # Try each model in order if primary fails
        models_to_try = [model] + [m for m in self.MIMO_MODELS if m != model]
        last_error = None

        for model_name in models_to_try:
            payload["model"] = model_name
            try:
                logger.info("🧠 MiMo trying model: %s", model_name)
                response = _http_json_request(
                    f"{base_url}/chat/completions",
                    payload,
                    {
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                )
                msg = response["choices"][0]["message"]
                # MiMo is a reasoning model — content may be in reasoning_content
                raw_text = msg.get("content", "") or ""
                reasoning = msg.get("reasoning_content", "") or ""
                # If content is empty but reasoning has the answer, use reasoning
                if not raw_text.strip() and reasoning.strip():
                    raw_text = reasoning
                # If both exist, prefer content (it's the final answer)
                if not raw_text.strip():
                    raise RuntimeError(f"MiMo returned empty response for {model_name}")
                plan = _safe_json_parse(raw_text)
                logger.info("🧠 MiMo Plan [%s]: %s", model_name, plan.get("thinking", "")[:200])
                return plan
            except Exception as e:
                last_error = e
                err_str = str(e)
                logger.warning("MiMo model %s failed: %s", model_name, err_str[:200])
                # If it's an auth error, don't try other models
                if "401" in err_str or "invalid_key" in err_str.lower():
                    break
                continue

        raise last_error or RuntimeError("All MiMo models failed")


class RuleBasedFallbackProvider(AIProvider):
    name = "rule-based"

    async def generate_design_plan(self, prompt: str, scene_context: dict, image_data: Optional[bytes] = None, image_mime: Optional[str] = None) -> dict:
        return _build_rule_based_plan(prompt, scene_context)


def _provider_from_name(name: str) -> AIProvider | None:
    normalized = name.strip().lower()
    if normalized == "gemini":
        return GeminiProvider()
    if normalized == "mimo":
        return MiMoProvider()
    if normalized == "openai-compatible":
        return OpenAICompatibleProvider()
    if normalized == "ollama":
        return OllamaProvider()
    if normalized == "rule-based":
        return RuleBasedFallbackProvider()
    return None


def _provider_sequence() -> list[str]:
    """Only MiMo is used. Other providers can be added back manually when needed."""
    return ["mimo"]


def _plan_has_elements(plan: dict) -> bool:
    return bool(plan.get("elements") or plan.get("generation_queue"))


async def generate_design_plan_with_fallback(
    prompt: str,
    scene_context: dict,
    image_data: Optional[bytes] = None,
    image_mime: Optional[str] = None,
) -> tuple[dict, str]:
    last_error: Exception | None = None
    sequence = _provider_sequence()

    for index, provider_name in enumerate(sequence):
        provider = _provider_from_name(provider_name)
        if provider is None or not provider.is_available():
            continue

        logger.info("Selected AI provider: %s", provider.name)
        try:
            plan = await provider.generate_design_plan(prompt, scene_context, image_data=image_data, image_mime=image_mime)
            if _plan_has_elements(plan) or provider.name == "rule-based":
                return plan, provider.name

            last_error = RuntimeError(f"{provider.name} returned no insertable elements")
        except Exception as exc:
            last_error = exc
            next_provider = sequence[index + 1] if index + 1 < len(sequence) else "none"
            logger.warning("Provider failed, trying fallback: %s", next_provider)
            logger.warning("Provider %s error: %s", provider.name, exc)

    if last_error:
        raise last_error
    raise RuntimeError("No AI providers are available.")


from assets.asset_registry import get_asset_info
from assets.generated_asset_cache import lookup_cached_asset, save_generated_asset, get_cached_asset_info_for_placer
from placers.boundary_placer import BoundaryPlacer
from placers.single_asset_placer import SingleAssetPlacer
from placers.linear_placer import LinearPlacer
from placers.cluster_placer import ClusterPlacer
from placers.area_placer import AreaPlacer
from generators.hf_3d_gen import generate_modular_asset

# ── Style / Category Normalization ──

FENCE_ALIASES: dict[str, str] = {
    "wood": "wooden_privacy", "wooden": "wooden_privacy", "wooden_wall": "solid_wood_wall",
    "wall": "solid_wood_wall", "picket": "wooden_picket", "rustic": "rustic_rail",
    "horizontal": "modern_horizontal_wood", "iron": "iron_ornamental", "metal": "iron_ornamental",
    "chain": "chain_link", "hedge": "hedge", "stone": "stone_wall", "stone_wall": "stone_wall",
    "modern_stone": "modern_stone_wall", "modern_stone_wall": "modern_stone_wall",
    "modern": "modern_stone_wall", "brick": "brick_wall", "brick_wall": "brick_wall",
    "concrete": "concrete_wall", "glass": "glass_panel",
}

PATH_ALIASES: dict[str, str] = {
    "stone": "stone_path", "stone_path": "stone_path", "brick": "brick_path",
    "brick_path": "brick_path", "concrete": "concrete_walkway", "concrete_walkway": "concrete_walkway",
    "deck": "wooden_deck", "wooden_deck": "wooden_deck", "stepping": "stepping_stones",
    "stepping_stones": "stepping_stones", "gravel": "gravel_path", "wood": "wooden_deck",
}

# Infer category + placement type from generator and prompt context
PLACEMENT_TYPE_MAP: dict[str, str] = {
    "fence": "boundary", "wall": "boundary", "hedge": "boundary",
    "path": "linear", "lamp": "linear", "light": "linear",
    "tree": "single_or_cluster", "bush": "cluster", "shrub": "cluster",
    "pool": "single", "gazebo": "single", "pergola": "single", "house": "single",
    "cabin": "single", "fountain": "single", "bench": "single", "statue": "single",
    "cafe_set": "cluster", "seating": "cluster", "garden": "area",
    "patio": "area", "deck": "area", "parking": "area",
}

DEFAULT_METADATA: dict[str, dict] = {
    "boundary": {"width": 2.0, "depth": 0.15, "height": 1.8, "pivot": "bottom_center", "front_direction": "+z",
                 "snap_points": ["left", "right"], "collision_box": [2.0, 1.8, 0.15], "clearance_requirement": 0.5,
                 "repeatable": True, "scalable": False, "recommended_placer": "BoundaryPlacer"},
    "single": {"width": 2.0, "depth": 2.0, "height": 2.0, "pivot": "bottom_center", "front_direction": "+z",
               "snap_points": [], "collision_box": [2.0, 2.0, 2.0], "clearance_requirement": 1.0,
               "repeatable": False, "scalable": True, "recommended_placer": "SingleAssetPlacer"},
    "linear": {"width": 0.3, "depth": 0.3, "height": 1.0, "pivot": "bottom_center", "front_direction": "any",
               "snap_points": [], "collision_box": [0.3, 1.0, 0.3], "clearance_requirement": 0.3,
               "repeatable": True, "scalable": False, "spacing": 3.0, "recommended_placer": "LinearPlacer"},
    "cluster": {"width": 3.0, "depth": 3.0, "height": 1.5, "pivot": "center", "front_direction": "any",
                "snap_points": [], "collision_box": [3.0, 1.5, 3.0], "clearance_requirement": 1.0,
                "repeatable": False, "scalable": False, "recommended_placer": "ClusterPlacer"},
    "area": {"width": 5.0, "depth": 5.0, "height": 0.1, "pivot": "center", "front_direction": "any",
             "snap_points": [], "collision_box": [5.0, 0.1, 5.0], "clearance_requirement": 0.5,
             "repeatable": False, "scalable": True, "recommended_placer": "AreaPlacer"},
}


def _normalize_style(generator: str, elem_type: str, prompt: str = "") -> str:
    """Normalize style aliases using prompt context and alias tables."""
    # Create a normalized string with no spaces or underscores for robust matching
    combined = f"{elem_type}_{prompt}".lower()
    combined_clean = combined.replace(" ", "").replace("_", "")
    
    if generator in ("fence", "wall"):
        sorted_aliases = sorted(FENCE_ALIASES.items(), key=lambda x: len(x[0].replace("_", "")), reverse=True)
        for alias, canonical in sorted_aliases:
            alias_clean = alias.replace(" ", "").replace("_", "")
            if alias_clean in combined_clean:
                return canonical
        return elem_type or "wooden_privacy"
        
    if generator == "path":
        sorted_aliases = sorted(PATH_ALIASES.items(), key=lambda x: len(x[0].replace("_", "")), reverse=True)
        for alias, canonical in sorted_aliases:
            alias_clean = alias.replace(" ", "").replace("_", "")
            if alias_clean in combined_clean:
                return canonical
        return elem_type or "stone_path"
        
    return elem_type


def _infer_placement_type(generator: str, elem_type: str) -> str:
    """Determine placement type from the generator/category."""
    if generator in PLACEMENT_TYPE_MAP:
        return PLACEMENT_TYPE_MAP[generator]
    for key, ptype in PLACEMENT_TYPE_MAP.items():
        if key in elem_type.lower():
            return ptype
    return "single"


def route_generation_queue_item(item: dict) -> dict:
    """Normalize and format the queue item with full style resolution."""
    prompt = item.get("generation_prompt", "") or item.get("prompt", "3d asset")
    generator = item.get("generator", "").lower()
    elem_type = item.get("type", "")

    # Merge wall into fence for boundary treatment
    if generator == "wall":
        generator = "fence"

    elem_type = _normalize_style(generator, elem_type, prompt)
    placement_type = _infer_placement_type(generator, elem_type)

    item["type"] = elem_type
    item["generator"] = generator
    item["_placement_type"] = placement_type
    item["_prompt"] = prompt
    return item


def _get_placer(placer_name: str, asset_info: dict):
    if placer_name == "BoundaryPlacer": return BoundaryPlacer(asset_info)
    if placer_name == "LinearPlacer": return LinearPlacer(asset_info)
    if placer_name == "ClusterPlacer": return ClusterPlacer(asset_info)
    if placer_name == "AreaPlacer": return AreaPlacer(asset_info)
    return SingleAssetPlacer(asset_info)


def _build_modular_prompts(category: str, style: str) -> dict[str, str]:
    """Build AI generation prompts for modular asset pieces."""
    style_label = style.replace("_", " ")
    suffix = "game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality"
    prompts: dict[str, str] = {}

    if category in ("fence", "wall"):
        prompts["segment"] = (
            f"High-quality modular {style_label} straight segment, 2 meters long, 1.8 meters tall, "
            f"realistic materials, clean mortar/join gaps, PBR material, centered origin, forward along +X, flat base, {suffix}"
        )
        prompts["corner_post"] = (
            f"High-quality {style_label} corner pillar, square column, 1.8 meters tall, "
            f"realistic materials, PBR material, centered origin, flat base, {suffix}"
        )
    else:
        prompts["model"] = (
            f"High-quality realistic {style_label}, detailed geometry, PBR material, centered origin, flat base, {suffix}"
        )
    return prompts


def _attempt_ai_generation(category: str, style: str, placement_type: str) -> dict | None:
    """Attempt AI 3D model generation and cache the results.
    Returns asset_info dict compatible with placers, or None on failure."""
    prompts = _build_modular_prompts(category, style)
    generated_assets: dict[str, str] = {}
    all_success = True

    for asset_type, prompt in prompts.items():
        logger.info("🎨 Attempting AI 3D generation for %s.%s [%s]", category, style, asset_type)
        filename = generate_modular_asset(prompt=prompt, asset_type=asset_type)
        if filename:
            # Save to generated cache
            full_path = str(OUTPUT_DIR / filename)
            save_generated_asset(
                category=category, style=style, asset_type=asset_type,
                model_path=full_path, prompt=prompt, provider="huggingface",
                metadata=DEFAULT_METADATA.get(placement_type, DEFAULT_METADATA["single"])
            )
            generated_assets[asset_type] = full_path
            logger.info("✅ AI generated %s.%s [%s]: %s", category, style, asset_type, filename)
        else:
            logger.warning("❌ AI generation failed for %s.%s [%s]", category, style, asset_type)
            all_success = False

    if not generated_assets:
        return None

    # Build asset_info in the same format as registry entries
    meta = dict(DEFAULT_METADATA.get(placement_type, DEFAULT_METADATA["single"]))
    return {
        "placement": placement_type,
        "assets": generated_assets,
        "quality": "production" if all_success else "partial",
        "poly_quality": "high",
        "material_quality": "PBR",
        "source": "ai_generated",
        "metadata": meta,
    }


def execute_design_plan(plan: dict, scene_context: dict | None = None, provider_name: str = "unknown") -> tuple[list[dict], dict | None, list[str]]:
    """Execute the AI's design plan via: Registry → Cache → AI Generation → Placer."""
    results: list[dict] = []
    warnings: list[str] = []
    environmental_settings = plan.get("environmental_settings")
    scene_context = scene_context or {}
    terrain_boundary = _extract_terrain_boundary(scene_context)

    if terrain_boundary and "terrain" not in scene_context:
        scene_context["terrain"] = [{"absolute_boundary_points": terrain_boundary}]

    for item in plan.get("generation_queue", []):
        routed = route_generation_queue_item(item)
        generator = routed.get("generator", "")
        style = routed.get("type", "")
        placement_type = routed.get("_placement_type", "single")
        item_name = routed.get("name", routed.get("_prompt", "Asset")[:60])

        # ── Step 1: Check curated Asset Registry ──
        asset_info = get_asset_info(generator, style)
        source = "registry"

        # ── Step 2: Check Generated Asset Cache ──
        if not asset_info:
            logger.info("No registry asset for %s.%s — checking generated cache", generator, style)
            asset_info = get_cached_asset_info_for_placer(generator, style)
            source = "cache"

        # ── Step 3: Attempt AI 3D Generation ──
        if not asset_info:
            logger.info("No cached asset for %s.%s — attempting AI 3D generation", generator, style)
            asset_info = _attempt_ai_generation(generator, style, placement_type)
            source = "ai_generated"

        # ── Step 4: Place with the appropriate engine ──
        if asset_info:
            placer_name = asset_info.get("metadata", {}).get("recommended_placer", "SingleAssetPlacer")
            placer = _get_placer(placer_name, asset_info)
            placed = placer.place(routed, scene_context)

            for el in placed:
                filename = el.get("filename")
                if not filename:
                    continue
                output_path = OUTPUT_DIR / filename if not os.path.isabs(filename) else Path(filename)
                exists = output_path.exists()
                model_url = f"http://localhost:{PORT}/outputs/{output_path.name}" if exists else None

                if not exists:
                    logger.warning("Asset file missing on disk: %s", filename)

                results.append({
                    "filename": output_path.name if exists else filename,
                    "modelUrl": model_url,
                    "output_path": str(output_path),
                    "position": el.get("position", [0, 0, 0]),
                    "rotation": el.get("rotation", [0, 0, 0]),
                    "scale": el.get("scale", [1, 1, 1]),
                    "name": el.get("name", item_name),
                    "asset_quality": asset_info.get("quality", "production"),
                    "production_ready": exists and asset_info.get("quality") == "production",
                    "is_fallback": False,
                    "source": source,
                    "metadata": el.get("metadata", {}),
                })

            if placed:
                logger.info("✅ Placed %d elements for %s.%s via %s [source=%s]",
                            len(placed), generator, style, placer_name, source)
                continue

        # ── Step 5: All attempts failed — report clearly ──
        logger.warning("❌ No production model available for %s.%s — AI generation failed", generator, style)
        results.append({
            "filename": None,
            "modelUrl": None,
            "name": item_name,
            "asset_quality": "missing",
            "production_ready": False,
            "is_fallback": False,
            "missing_asset_reason": (
                f"AI model generation failed or did not pass quality validation for {generator}.{style}. "
                f"Please retry, upload a reference image, choose another style, or enable prototype preview."
            ),
        })
        warnings.append(f"Generation failed for {generator}.{style}")

    return results, environmental_settings, warnings



def _extract_terrain_boundary(scene_context: dict) -> list[list[float]] | None:
    """Extract absolute boundary points from the first terrain in scene context."""
    terrain_list = scene_context.get("terrain", [])
    if not terrain_list:
        return None
    terrain = terrain_list[0]
    boundary = terrain.get("absolute_boundary_points")
    if boundary and len(boundary) >= 3:
        return [[float(p[0]), float(p[1])] for p in boundary]
    # Fallback: build from dimensions + position
    dims = terrain.get("dimensions", {})
    pos = terrain.get("world_position", [0, 0, 0])
    w = dims.get("width", 20) / 2
    d = dims.get("depth", 20) / 2
    return [
        [pos[0] - w, pos[2] - d],
        [pos[0] + w, pos[2] - d],
        [pos[0] + w, pos[2] + d],
        [pos[0] - w, pos[2] + d],
    ]


def _inset_boundary(boundary: list[list[float]], setback: float = 0.5) -> list[list[float]]:
    if len(boundary) < 3:
        return boundary

    cx = sum(point[0] for point in boundary) / len(boundary)
    cz = sum(point[1] for point in boundary) / len(boundary)
    inset: list[list[float]] = []
    for x, z in boundary:
        dx = cx - x
        dz = cz - z
        length = math.hypot(dx, dz)
        if length <= setback or length == 0:
            inset.append([x, z])
            continue
        inset.append([x + (dx / length) * setback, z + (dz / length) * setback])
    return inset

def _default_dimensions(generator: str, elem_type: str) -> dict:
    label = f"{generator}_{elem_type}".lower()
    if "fence" in label:
        return {"width": 10, "height": 1.8, "depth": 0.25}
    if "path" in label:
        return {"width": 2.0, "height": 0.1, "depth": 8.0}
    if "tree" in label:
        return {"width": 2.5, "height": 6.0, "depth": 2.5}
    if "flower" in label or "garden" in label:
        return {"width": 4.0, "height": 0.6, "depth": 4.0}
    return {"width": 3.0, "height": 2.0, "depth": 3.0}


def _default_material(generator: str, elem_type: str) -> dict:
    label = f"{generator}_{elem_type}".lower()
    if "wood" in label or "fence" in label:
        return {"name": "Wood", "color": "#8b5a2b"}
    if "path" in label:
        return {"name": "Stone", "color": "#7c7f89"}
    if "tree" in label or "garden" in label:
        return {"name": "Landscape", "color": "#4c8f58"}
    return {"name": "AI Generated", "color": "#c7d8ff"}



# ── FastAPI ──

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("🚀 Jaza AI Land Designer starting on http://localhost:%d", PORT)
    _load_env_file()

    # Log available providers
    available = [name for name in _provider_sequence() if (p := _provider_from_name(name)) and p.is_available()]
    logger.info("📋 Available AI providers: %s (primary: %s)", available, available[0] if available else "none")
    if os.environ.get("MIMO_API_KEY"):
        logger.info("✅ MiMo V2.5 Pro configured! Base URL: %s", os.environ.get("MIMO_BASE_URL", "default"))
    else:
        logger.info("⚠️ MiMo not configured (no MIMO_API_KEY)")

    yield
    logger.info("Shutting down.")


app = FastAPI(title="Jaza AI Land Designer", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/outputs", StaticFiles(directory=str(OUTPUT_DIR)), name="outputs")
app.mount("/models", StaticFiles(directory=str(OUTPUT_DIR)), name="models")


class DesignRequest(BaseModel):
    prompt: str
    scene_context: dict = {}


class QuickGenerateRequest(BaseModel):
    generator: str  # fence, garden, path
    type: str       # specific type
    params: dict = {}


@app.get("/")
async def root():
    available_providers = [name for name in _provider_sequence() if (provider := _provider_from_name(name)) and provider.is_available()]
    return {
        "service": "Jaza AI Land Designer",
        "version": "3.0",
        "ai_brain": "connected" if gemini_client else "not_configured",
        "design_available": len(available_providers) > 0,
        "available_providers": available_providers,
        "primary_provider": available_providers[0] if available_providers else "none",
        "pipelines": {
            "ai_brain": "MiMo V2.5 Pro / Gemini 2.0 Flash (scene-aware design)",
            "mimo_models": ["mimo-v2.5-pro", "mimo-v2.5", "mimo-v2-pro", "mimo-v2-flash"],
            "fence_styles": list(FENCE_STYLES.keys()),
            "garden_types": list(GARDEN_TYPES.keys()),
            "path_types": list(PATH_TYPES.keys()),
        },
    }


@app.get("/health")
async def health():
    available_providers = [name for name in _provider_sequence() if (provider := _provider_from_name(name)) and provider.is_available()]
    return {
        "status": "ok",
        "ai_brain": gemini_client is not None or any(name in {"openai-compatible", "ollama"} for name in available_providers),
        "model": GEMINI_MODEL if gemini_client else None,
        "design_available": len(available_providers) > 0,
        "provider": available_providers[0] if available_providers else None,
        "available_providers": available_providers,
        "generators": {
            "fences": list(FENCE_STYLES.keys()),
            "garden": list(GARDEN_TYPES.keys()),
            "paths": list(PATH_TYPES.keys()),
        },
    }


@app.post("/design")
async def design(req: DesignRequest):
    """
    Main endpoint — AI-driven design.
    The AI analyzes the full scene context and creates a design plan,
    then executes it to generate all 3D models with correct positions.
    """
    if not req.prompt.strip():
        return JSONResponse({"success": False, "error": "Empty prompt"}, status_code=400)

    start = time.time()
    # Count objects from both old 'objects' key and new 'existing_objects' key
    obj_count = len(req.scene_context.get("existing_objects", req.scene_context.get("objects", [])))
    terrain_count = len(req.scene_context.get("terrain", []))
    logger.info("🎨 Design request: '%s'", req.prompt[:100])
    logger.info("   Scene: %d non-terrain objects, %d terrain(s)", obj_count, terrain_count)

    try:
        plan, provider_name = await generate_design_plan_with_fallback(req.prompt, req.scene_context)
        generated, environmental_settings, warnings = execute_design_plan(plan, req.scene_context, provider_name=provider_name)

        elapsed = time.time() - start
        logger.info("Generated elements count: %s", len(generated))
        logger.info("✅ Design complete: %d elements in %.1fs", len(generated), elapsed)

        return {
            "success": True,
            "message": plan.get("message", "Design complete!"),
            "thinking": plan.get("thinking", ""),
            "provider": provider_name,
            "environmental_settings": environmental_settings,
            "generated": generated,
            "elements": generated,
            "generated_elements": generated,
            "warnings": warnings,
            "insertable": len(generated) > 0,
            "elapsed": round(elapsed, 1),
        }

    except Exception as e:
        logger.error("❌ Design failed: %s", e)
        return JSONResponse({
            "success": False,
            "error": str(e),
        }, status_code=500)


@app.post("/design/image")
async def design_with_image(
    prompt: str = Form(""),
    scene_context: str = Form("{}"),
    file: UploadFile = File(...),
):
    """
    Design with reference image — AI analyzes the image and creates matching elements.
    """
    start = time.time()
    image_data = await file.read()
    image_mime = file.content_type or "image/jpeg"

    try:
        ctx = json.loads(scene_context)
    except:
        ctx = {}

    user_prompt = prompt or "Design based on this reference image"
    logger.info("🖼️ Image design request: '%s' (%.1f KB image)", user_prompt[:80], len(image_data) / 1024)

    try:
        plan, provider_name = await generate_design_plan_with_fallback(user_prompt, ctx, image_data=image_data, image_mime=image_mime)
        generated, environmental_settings, warnings = execute_design_plan(plan, ctx, provider_name=provider_name)

        elapsed = time.time() - start
        return {
            "success": True,
            "message": plan.get("message", "Design from image complete!"),
            "thinking": plan.get("thinking", ""),
            "provider": provider_name,
            "environmental_settings": environmental_settings,
            "generated": generated,
            "elements": generated,
            "generated_elements": generated,
            "warnings": warnings,
            "insertable": len(generated) > 0,
            "elapsed": round(elapsed, 1),
        }

    except Exception as e:
        logger.error("❌ Image design failed: %s", e)
        return JSONResponse({"success": False, "error": str(e)}, status_code=500)


@app.post("/generate/quick")
async def quick_generate(req: QuickGenerateRequest):
    """
    Quick generate — directly generate a single element without AI planning.
    Good for when the user knows exactly what they want.
    """
    try:
        result, _, warnings = execute_design_plan({
            "elements": [{
                "generator": req.generator,
                "type": req.type,
                "params": req.params,
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "name": f"{req.generator}_{req.type}",
            }]
        })

        if result:
            return {"success": True, "generated": result, "elements": result, "warnings": warnings, "insertable": len(result) > 0}
        return JSONResponse({"success": False, "error": "Generation failed"}, status_code=500)

    except Exception as e:
        return JSONResponse({"success": False, "error": str(e)}, status_code=500)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
