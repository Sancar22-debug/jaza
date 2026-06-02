# Jaza — AI-Native 3D Landscape Operating System

## Architecture Overview

Jaza is a professional AI-native 3D architectural landscape design system.

### Stack
- React 19 + TypeScript (strict mode)
- Vite (build tool)
- React Three Fiber (R3F) + Three.js
- Zustand (state management)
- Tailwind CSS + Framer Motion (UI)
- FastAPI (Python AI server)
- Gemini AI Brain (scene-aware design)
- HuggingFace text-to-3D (tencent/Hunyuan3D-2, TRELLIS, stable-fast-3D)

### Build Commands
```bash
# Type check
npx tsc -b --noEmit

# Development
npm run dev

# Production build
npm run build

# Lint
npm run lint
```

### AI Server
```bash
cd ai-server
python3 server.py
# Server runs on http://localhost:8100
```

## Core Systems

### 1. Spatial Engine (`src/utils/spatialEngine.ts`)
Core mathematical engine for 3D space understanding.
- Bounding box computation (rotation-aware)
- 2D overlap detection
- Terrain containment (ray-casting polygon test)
- Free zone calculation (grid-based flood-fill)
- Distance and direction analysis
- Placement validation

### 2. Spatial Intelligence Extensions
Extended spatial analysis added to `spatialEngine.ts`:
- `computeNearestNeighbors()` — top-K nearest objects
- `computeDirectionalNeighbors()` — 8-directional neighbor bins
- `computeObjectInfluenceRadius()` — visual dominance radius
- `computeClearanceDistances()` — per-object edge clearance
- `isRealisticScale()` — human-scale realism validation
- `calculateAccessibilityScore()` — zone centrality + proximity
- `calculateOpennessScore()` — enclosure analysis
- `calculateFocalZones()` — visual anchor detection
- `calculateDeadZones()` — underutilized interior space
- `calculateCirculationCorridors()` — path connectivity with blockage detection
- `clusterObjects()` — DBSCAN-like spatial clustering
- `estimateVisualBalance()` — left/right/top/bottom weight analysis
- `detectCrampedLayouts()` — minimum clearance violations
- `detectBlockedCirculation()` — blocked path detection
- `detectUnrealisticScaling()` — scale realism violations
- `detectEdgeViolations()` — setback enforcement

### 3. AI Architect Service (`src/services/aiArchitectService.ts`)
Context-driven AI design orchestration.
- `buildSceneContext()` — ultra-rich spatial intelligence context for AI
- `designWithAI()` — main design pipeline with auto-repair + retry
- `designWithImage()` — image-based design with spatial awareness
- `validateGeneratedElements()` — batch validation with `ValidationReport`
- `buildGenerationPrompt()` / `derivePromptIngredients()` — cinematic PBR prompt engineering
- `retryDesignWithFeedback()` — intelligent retry with structured error feedback

### 4. Validation Pipeline (`src/utils/validationPipeline.ts`)
Autonomous spatial repair system.
- `validateElement()` — structured error reporting per placement
- `repairPlacement()` — spiral-search position repair preserving design intent
- `autoRepairElement()` — full repair loop with attempt tracking
- `validateAndRepairBatch()` — cascading batch validation
- `generateValidationFeedback()` — AI-readable retry feedback
- `buildRetryPrompt()` — structured retry prompt generation

### 5. AI Modification Engine (`src/services/aiModificationEngine.ts`)
Intelligent scene redesign system.
- `analyzeSceneHealth()` — comprehensive scene health scoring
- `generateModificationPlan()` — auto-detect issues and suggest fixes
- `applyModifications()` — validate-then-apply with overlap checks
- `computeSmartRelocation()` — free-zone-aware spiral search relocation

### 6. Generation Queue & Preview
Added to `useAIChatStore`:
- Generation queue with task status tracking
- Placement preview with commit/reject workflow
- Preview ghost renderer (`PlacementPreviewRenderer.tsx`)

### 7. AI Panel Upgrades (`src/components/ui/AIArchitectPanel.tsx`)
- Streaming response display with cursor
- Generation queue visualization with progress bar
- Placement preview commit/reject controls
- Scene health awareness for modification mode

### 8. Server Prompt Upgrades (`ai-server/server.py`)
- Enhanced `SYSTEM_PROMPT` with spatial composition directives
- Cinematic generation prompt quality requirements
- `_trim_scene_context()` now propagates `spatial_composition`, `structured_warnings`, `design_guidelines`

## Type System

### Core Types (`src/types/scene.ts`)
- `SceneObject` — unified 3D object representation
- `ChatMessage` — chat with streaming status support
- `GenerationTask` / `GenerationQueue` — generation pipeline tracking
- `PreviewElement` / `PlacementPreview` — pre-commit visualization

### Spatial Intelligence Types (`src/types/spatialIntelligence.ts`)
- `SceneContext` — full structured context sent to AI server
- `SceneContextTerrain` / `SceneContextObject` / `SceneContextFreeZone`
- `SceneContextComposition` — focal zones, dead zones, circulation, clusters, balance
- `StructuredValidationError` — typed validation failures
- `ValidationReport` — batch validation summary

## Coordinate System
- X = horizontal (east-west)
- Z = depth (north-south)
- Y = vertical
- Ground plane: y = 0
- Buildings positioned at y = height / 2
- Human reference: 1.75m

## Scene Canvas Architecture
**Critical:** Do NOT wrap `BackgroundColor`, `SceneLighting`, `GroundPlane`, `StableGrid`, `AxisIndicator`, or `PlacementPreviewRenderer` inside `Suspense`. Only `Environment`, `SceneObjects`, and `LandDrawingTool` should be inside `Suspense` because they load external assets. Wrapping everything in `Suspense` causes the canvas to render pure black while HDR textures load.

## Zustand Stores
- `useSceneStore` — objects, selection, tool mode, history (undo/redo)
- `useUIStore` — inspector mode, grid toggle, environment presets, snap settings
- `useAIChatStore` — messages, generation queue, placement preview, AI context

## Important Notes
- `useSceneStore` uses `saveHistory()` for undo/redo. All mutations must preserve history.
- AI server requires `GEMINI_API_KEY` or `GOOGLE_API_KEY` environment variable.
- The `.env` file in `ai-server/.env` is checked for API keys on startup.
- All generation prompts MUST end with: `"game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality"`
