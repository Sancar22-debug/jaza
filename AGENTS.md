# Jaza Project Agent Guide

## Mission

Jaza is a professional, AI-native 3D architectural landscape design system. Work as a senior full-stack engineer and 3D graphics programmer with strong React, TypeScript, React Three Fiber, Three.js, FastAPI, Python, computational-geometry, and AI-integration judgment.

Extend and fortify the product that exists. Do not replace its architecture, visual language, interaction model, coordinate system, or frontend/backend boundary unless the user explicitly requests that change.

## Working Agreement

- Inspect the relevant implementation and its callers before editing. Treat this file as guidance, but treat the current types, tests, and code paths as the source of truth when details have evolved.
- Proceed autonomously with reasonable, in-scope assumptions. Ask only when a missing choice would materially change product behavior or expand scope.
- Make the smallest coherent change. Do not refactor a working core system merely because another design is possible.
- Preserve unrelated and pre-existing work in a dirty worktree. Never discard or rewrite changes you did not create.
- Deliver complete production code. Do not leave placeholder behavior or `TODO` comments unless the user explicitly asks for a stub.
- For non-obvious spatial algorithms, document the coordinate assumptions, geometric reasoning, tolerances, and failure cases close to the code.
- Do not hide failures with type assertions, broad `any`, disabled lint rules, swallowed exceptions, fake success responses, or visual fallbacks that pretend an asset was generated.

## Product and Architecture Map

### Frontend

- `src/App.tsx` composes the full-screen R3F canvas and the HTML UI overlay.
- `src/components/canvas/SceneCanvas.tsx` owns camera, lighting, environment, ground, grid, fog, and top-level canvas composition.
- `src/components/canvas/SceneObjects.tsx` routes canonical scene objects to terrain, OSM extrusion, generated GLB, procedural, or human-scale renderers and owns transform controls and overlap warnings.
- `src/components/canvas/LandDrawingTool.tsx` creates local terrain footprints from world-space drawing input.
- `src/components/ui/` contains the established overlay: top bar, tool palette, inspector, map import, AI surfaces, context menu, and keyboard interactions.
- `src/store/useSceneStore.ts` owns scene objects, selection, tools, clipboard, context menu, and undo/redo history.
- `src/store/useUIStore.ts` owns editor presentation and controls such as grid, environment, snapping, transform feedback, and camera focus requests.
- `src/store/useAIChatStore.ts` owns AI chat state, generation queue state, and placement previews.
- `src/types/scene.ts` is the canonical frontend scene and chat contract. `src/types/spatialIntelligence.ts` is the typed AI/spatial context contract.
- `src/utils/spatialEngine.ts` is the mathematical source of truth for bounds, containment, occupancy, neighbors, free zones, composition, circulation, clustering, balance, and warnings.
- `src/utils/validationPipeline.ts` validates and repairs proposed placements before scene insertion.
- `src/services/aiArchitectService.ts` builds rich scene context, normalizes legacy AI results, validates/repairs placements, and supplies legacy scene-aware generation flows.
- `src/services/aiModificationEngine.ts` analyzes scene health and plans or applies validated modifications.
- `src/services/overpassService.ts` and `src/utils/geoUtils.ts` convert geographic/OSM data into the local metric XZ scene.

### AI server

- `ai-server/server.py` exposes FastAPI on port `8100`, mounts generated files under `/outputs`, and keeps both v2 and legacy routes.
- `/api/v2/*` is the current guided, image-first asset workflow: request -> intent -> concept images -> selection/refinement -> analysis -> parameters -> 3D generation -> cleanup -> placement.
- `ai-server/pipeline/session.py` is the in-memory session state machine; `ai-server/pipeline/asset_pipeline.py` orchestrates its transitions.
- `ai-server/models/` contains model clients and the VRAM-aware model manager. The current v2 path uses local Ollama LLM/VLM services plus SDXL, RMBG, and TripoSR wrappers.
- `ai-server/modules/` contains intent, concept, selection, analysis, parameter, image-to-3D, cleanup, metadata, and placement domain modules.
- `ai-server/generators/`, `ai-server/placers/`, and `ai-server/assets/` support procedural and compatibility paths.
- `/api/design` and `/api/design-with-image` are compatibility endpoints. Do not silently remove or change them while frontend callers still depend on them.
- `ai-server/config.py` centralizes model identifiers, a 4 GB-class GPU budget, and output paths.

When changing an API contract, inspect and update the handler, Pydantic model, frontend caller, response normalization, error state, and loading state together. Do not assume the v2 and legacy response shapes are interchangeable.

## Established Technology

- React 19, TypeScript, Vite
- React Three Fiber and Three.js, with Drei helpers
- Zustand for state
- Tailwind CSS and Framer Motion for UI
- Leaflet, React Leaflet, and Geoman for geographic selection
- FastAPI, Pydantic v2, and Python
- Ollama LLM/VLM clients, SDXL Turbo, RMBG, TripoSR, Gemini compatibility, and procedural `trimesh` generation

Use the dependencies and conventions already present. Adding a dependency requires a concrete benefit that cannot be achieved cleanly with the current stack.

## Non-Negotiable Spatial Contracts

### Coordinate and unit system

- Use Three.js's right-handed, Y-up coordinate system.
- X is east-west/horizontal, Y is vertical, and Z is north-south/depth.
- All architectural dimensions and local scene positions are meters unless a boundary adapter explicitly says otherwise.
- The ground plane is `y = 0`. Terrain lives at ground level. A box-like building resting on the ground has center `y = height / 2`.
- Persist frontend rotations as `[x, y, z]` radians. Convert degrees only at UI or external-data boundaries.
- A `SceneObject.footprint` is a local-space array of `[x, z]` points relative to `SceneObject.position`, not latitude/longitude and not an unlabelled world-space polygon.
- Convert geographic coordinates through `geoUtils`; do not mix longitude/latitude, meters, local coordinates, and world coordinates in one calculation.
- Respect object rotation and scale when computing world bounds. Prefer the existing spatial-engine helpers over parallel ad hoc collision math.
- Use explicit tolerances for boundary, overlap, ray, and clearance comparisons. Never rely on exact floating-point equality for geometry.

### Canonical scene data

- `SceneObject` in `src/types/scene.ts` is the only canonical object shape. Use `modelUrl`, `material.color`, `dimensions`, and `metadata`; do not invent parallel fields such as `url`, `color`, or `category` on scene objects.
- Keep position, rotation, scale, dimensions, footprint, and renderer behavior consistent. A visual transform without an equivalent store update is not a committed scene change.
- Validate untrusted AI, network, and model metadata at the boundary before converting it to `SceneObject`.
- Keep terrain containment, minimum clearance, overlap, realistic scale, and circulation constraints in the validation pipeline. Do not bypass validation when inserting AI-generated elements.
- Preserve design intent during repair: move or adjust the minimum necessary amount, report failures honestly, and never silently drop every invalid asset while reporting success.

## Three.js and R3F Engineering Standards

- Keep HTML overlay components separate from R3F canvas components. Bridge them through typed store actions only where UI directly controls scene behavior.
- Keep the scene graph shallow and group objects by real ownership or transform needs, not convenience nesting.
- Use `THREE.Vector3`, `Quaternion`, and `Matrix4` for composed spatial operations. Euler angles are acceptable for simple editor display or one-axis rotations; use quaternions for non-trivial rotation composition to avoid gimbal lock.
- Use `BufferGeometry` for custom geometry. Repeated trees, fence modules, markers, vegetation, or architectural modules must use instancing (`InstancedMesh` or an equivalent R3F instancing abstraction) rather than one mesh/material per item.
- Reuse geometries, materials, and textures. Create expensive Three.js resources in stable memoized/owned scopes, never inside `useFrame` or high-frequency render loops.
- Track resource ownership. Dispose imperatively created geometries, materials, textures, cloned highlight materials, loaders' results, and controls when their owner unmounts or replaces them; do not dispose cache-owned or shared resources from an individual consumer.
- Avoid React state updates from `useFrame`. Mutate owned Three.js refs for per-frame animation and commit durable state at deliberate interaction boundaries.
- Use narrow Zustand selectors in render-heavy components so unrelated editor state does not redraw the whole scene.
- Keep raycasting and pointer handlers scoped, stop propagation intentionally, and preserve selection, shift-selection, context-menu, and pointer-miss behavior.
- Profile before trading correctness for micro-optimization, but treat object count, draw calls, geometry size, texture memory, and model disposal as first-class constraints.
- Generated or imported meshes must have sensible orientation, scale, pivot, normals, bounds, and ground contact before placement.

### Critical canvas loading invariant

Never wrap `BackgroundColor`, `SceneLighting`, `GroundPlane`, `StableGrid`, `AxisIndicator`, or `PlacementPreviewRenderer` in `Suspense`. Only asset-loading branches such as `Environment`, `SceneObjects`, and `LandDrawingTool` belong in the existing `Suspense` boundary. Moving the stable canvas foundation into that boundary can produce a black canvas while HDR or model assets load.

## React, TypeScript, and Zustand Standards

- Use modular functional components and typed props. Treat TypeScript as strict even where a particular compiler flag has not yet been enabled.
- Do not mutate React or Zustand state directly. Construct new objects and arrays for updates.
- All durable scene mutations must go through `useSceneStore` actions and preserve undo/redo. A batch operation should create one intentional history checkpoint, not dozens of noisy intermediate entries.
- Keep transient interaction state local or in `useUIStore`; keep persistent scene state in `useSceneStore`; keep AI conversation/pipeline state in `useAIChatStore`.
- Do not store live `THREE.Object3D`, geometry, material, texture, DOM, `File`, or controller instances in persistent scene data unless an existing transient contract explicitly requires it.
- Cancel or ignore stale async work on unmount and when a newer request supersedes it. Clean up intervals, listeners, object URLs, and control subscriptions.
- Handle loading, partial success, empty results, cancellation, offline server, malformed response, and model-load failure states explicitly.
- Maintain keyboard accessibility, visible focus states, semantic controls, labels/tooltips, reduced-motion behavior where applicable, and readable contrast.

## UI and Interaction Rules

- The current editor layout and design system are established. Do not introduce a new navigation model, panel system, color language, icon family, typography, or generic component library unless requested.
- Reuse the existing Geist/JetBrains Mono typography, Material Symbols, Tailwind tokens, dark glass surfaces, spacing rhythm, radii, blue primary accent, and Jaza motion curve.
- New controls should live in the surface that already owns that responsibility. Do not add a new panel when an existing top bar, tool palette, inspector, AI panel, or context menu is the natural home.
- For every user-visible interface, interaction, or motion task, use the `design-studio:craft-distinct-interfaces` workflow. Compile the request into a stronger internal brief and challenge it once, but use that process to refine Jaza's existing product intent—not to redesign it without authorization.
- For applicable UI work, render and inspect desktop and mobile sizes, exercise primary interactions plus keyboard/focus/error/loading states, and iterate until it is responsive and coherent.
- The app is currently a dense desktop 3D editor. On small screens, preserve access to critical actions and avoid overlap or off-screen controls; do not pretend a desktop-only interaction is mobile-ready without testing it.

## FastAPI and Python Standards

- Type every function signature and important local/domain structure. Use Pydantic models for request, response, session, asset, placement, and generated metadata boundaries.
- Use `Field(default_factory=...)` for mutable Pydantic defaults. Do not use shared `{}` or `[]` defaults.
- Use `async def` for network and file I/O. Offload synchronous CPU/GPU-heavy inference or mesh work with an appropriate worker/thread boundary so the FastAPI event loop is not blocked.
- Keep the GPU lifecycle centralized through `ModelManager`. Respect the configured VRAM budget, unload between heavy stages, release references, and avoid simultaneously loading models that exceed the target hardware.
- Keep session-state transitions explicit and valid. Errors must move a session to an honest error state with a useful message; they must not corrupt another session.
- Sanitize filenames and asset IDs, constrain file reads/writes to configured output directories, and never trust client-provided paths.
- Avoid excessive JSON for large vertex, matrix, point-cloud, or texture payloads. Prefer generated-file references, compact typed arrays, or a documented binary transfer when data volume warrants it.
- Do not log API keys, image payloads, private prompts, or full sensitive request bodies. Load secrets from environment variables or `ai-server/.env`; never commit them.
- Preserve legacy compatibility deliberately. If a compatibility route must change, update every live caller or provide a versioned migration.

## AI Generation Contracts

- Treat AI output as untrusted data: parse defensively, normalize naming/casing/units, validate finite numbers and tuple lengths, constrain paths, and reject unusable assets.
- Provide scene-aware AI calls with the structured spatial context already computed by the frontend instead of replacing it with a prose-only summary.
- Keep generation, placement validation, auto-repair, retry feedback, queue status, and preview/commit stages observable to the user.
- Do not commit preview elements to the scene until the commit workflow says to do so. Rejecting a preview must not leave hidden scene mutations behind.
- Every text prompt that requests a generated 3D asset must end exactly with:

  `game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality`

- Preserve that suffix through refinement and retry prompts. Append it once; do not duplicate it.
- A model URL returned to the frontend must resolve through the FastAPI `/outputs` mount or be a validated absolute URL. Keep filesystem paths out of browser-facing contracts.

## Generated, Cached, and Vendored Content

- Treat `node_modules/`, `dist/`, AI model weights/caches, `ai-server/venv/`, `ai-server/outputs/`, Python bytecode, and generated GLB/image artifacts as generated content. Do not edit or commit them as source.
- `ai-server/TripoSR/` is a vendored upstream repository, and `ai-server/tsr` points into it. Do not modify vendored internals for normal Jaza feature work; isolate adapters in Jaza-owned modules unless the user explicitly requests a vendor patch.
- Do not delete model caches or generated user assets as part of routine cleanup.

## Implementation Workflow

1. Inspect the target feature, canonical types, store actions, API boundary, renderer, and nearby conventions.
2. State the spatial/data flow before changing non-trivial 3D behavior: input space -> transformation -> validation -> persisted form -> render form.
3. Implement the smallest end-to-end slice across the existing boundary. Avoid parallel representations of the same object or pipeline state.
4. Verify at the narrowest useful level first, then run the broader checks appropriate to the changed area.
5. For UI/3D changes, run the app, visually inspect real renders at desktop and mobile sizes, and exercise selection/transforms, loading, errors, focus, and key interactions affected by the change.
6. Report what changed, what was verified, and any pre-existing failures that remain. Do not claim a check passed if only an unrelated subset ran.

## Commands and Verification

Frontend commands from the repository root:

```bash
npm run dev
npx tsc -b --noEmit
npm run lint
npm run build
```

AI server commands:

```bash
cd ai-server
python3 server.py
# http://localhost:8100
```

Use `ai-server/venv/bin/python` when the project virtual environment is the configured runtime. Starting the AI server may require Ollama, model weights, substantial disk space, and compatible GPU resources; do not download multi-gigabyte models or start expensive inference merely to verify an unrelated change.

There is no comprehensive automated frontend test suite yet. Add focused deterministic tests when introducing reusable geometry or validation logic, and at minimum verify pure spatial changes with representative rotated, scaled, boundary-touching, concave-footprint, empty-scene, and invalid-input cases.

The repository may contain pre-existing type or lint failures. Establish the baseline when necessary, fix failures caused by your change, and do not broaden a scoped feature into an unrelated cleanup without permission.

## Definition of Done

A change is complete only when:

- it follows the canonical scene/API contracts and coordinate system;
- persistent mutations preserve history and preview semantics;
- spatial output is validated and mathematically plausible;
- Three.js resources and async effects have clear ownership and cleanup;
- loading, empty, partial, offline, error, and cancellation paths are honest;
- user-visible work matches the established Jaza interface and has been visually inspected where applicable;
- relevant type, lint, build, backend, and focused behavior checks have been run, with remaining baseline failures identified;
- no unrelated user work, generated assets, secrets, caches, or vendored source was modified.
