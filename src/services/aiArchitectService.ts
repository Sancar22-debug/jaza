/**
 * AI Architect Service — Next-Generation Autonomous Spatial Design Pipeline
 * ===========================================================================
 * Context-driven AI orchestration with full spatial awareness, autonomous
 * validation, intelligent repair, and cinematic generation prompt engineering.
 *
 * Pipeline:
 *   User Request → Ultra-Rich Scene Context → Gemini AI Brain →
 *   Strict JSON Validation → Auto-Repair Loop → Optional Retry →
 *   Procedural Generators → Validated 3D Models
 */

import type { SceneObject } from '../types/scene';
import type {
  SceneContext,
  SceneContextTerrain,
  SceneContextObject,
  SceneContextFreeZone,
  SceneContextComposition,
  StructuredValidationError,
  ValidationReport,
} from '../types/spatialIntelligence';
import {
  computeBoundingBox,
  computeFootprintBoundingBox,
  generateSpatialReport,
  calculateFreeZones,
  validatePlacement,
  directionBetween,
  computeNearestNeighbors,
  computeObjectInfluenceRadius,
  computeTerrainCentroid,
  computeDistanceToTerrainEdges,
  computeTerrainSlopeReadiness,
  computeZoneDominantAxis,
  calculateAccessibilityScore,
  calculateOpennessScore,
  suggestZoneUseAdvanced,
  calculateFocalZones,
  calculateDeadZones,
  calculateCirculationCorridors,
  clusterObjects,
  estimateVisualBalance,
  detectCrampedLayouts,
  detectBlockedCirculation,
  detectUnrealisticScaling,
  detectEdgeViolations,
  isRealisticScale,
  computeOccupancyDensity,
} from '../utils/spatialEngine';
import {
  validateElement,
  autoRepairElement,
  validateAndRepairBatch,
  buildRetryPrompt,
  generateValidationFeedback,
  logValidationReport,
  type ValidatedElement,
} from '../utils/validationPipeline';

const SERVER = 'http://localhost:8100';
const TIMEOUT_MS = 120000;

// ── Exports ──

export interface GeneratedElement {
  id?: string;
  filename?: string;
  modelUrl?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  name: string;
  type: string;
  dimensions?: { width: number; height: number; depth: number };
  material?: { name?: string; color?: string; opacity?: number };
  visible?: boolean;
  metadata?: Record<string, unknown>;
  asset_quality?: string;
  is_fallback?: boolean;
  production_ready?: boolean;
  missing_asset_reason?: string;
}

export interface DesignResult {
  success: boolean;
  message: string;
  thinking?: string;
  generated: GeneratedElement[];
  elapsed?: number;
  error?: string;
  environmentalSettings?: {
    timeOfDay: string;
    lightingVibe: string;
  };
  placementChecks?: ReturnType<typeof validatePlacement>[];
  validationReport?: ValidationReport;
  retryAttempted?: boolean;
}

export interface ServerHealth {
  status: string;
  ai_brain: boolean;
  model: string | null;
  design_available?: boolean;
  provider?: string | null;
  available_providers?: string[];
  generators: {
    fences: string[];
    garden: string[];
    paths: string[];
  };
}

export {
  validateElement,
  autoRepairElement,
  validateAndRepairBatch,
  generateValidationFeedback,
  buildRetryPrompt,
  logValidationReport,
};

export type { StructuredValidationError, ValidationReport, ValidatedElement };

type LooseRecord = Record<string, unknown>;

function isRecord(value: unknown): value is LooseRecord {
  return typeof value === 'object' && value !== null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizeRotationAngle(angle: number): number {
  return Math.abs(angle) > Math.PI * 2 ? (angle * Math.PI) / 180 : angle;
}

function normalizeVector3(
  value: unknown,
  fallback: [number, number, number]
): [number, number, number] {
  if (Array.isArray(value) && value.length >= 3) {
    const normalized = value.slice(0, 3).map((entry, index) => asNumber(entry) ?? fallback[index]);
    return normalized as [number, number, number];
  }
  return fallback;
}

function normalizeScaleVector(value: unknown): [number, number, number] {
  return normalizeVector3(value, [1, 1, 1]).map((entry) => Math.max(entry, 0.001)) as [number, number, number];
}

function normalizeRotationVector(value: unknown): [number, number, number] {
  const [x, y, z] = normalizeVector3(value, [0, 0, 0]);
  return [normalizeRotationAngle(x), normalizeRotationAngle(y), normalizeRotationAngle(z)];
}

function normalizeDimensions(value: unknown): { width: number; height: number; depth: number } | undefined {
  if (!isRecord(value)) return undefined;
  const width = asNumber(value.width);
  const height = asNumber(value.height);
  const depth = asNumber(value.depth);
  if (width !== null && height !== null && depth !== null) {
    return { width, height, depth };
  }
  return undefined;
}

function resolveModelUrl(candidate: string | null): string | undefined {
  if (!candidate) return undefined;
  if (/^https?:\/\//i.test(candidate)) return candidate;
  const normalized = candidate.replace(/\\/g, '/');
  const filename = normalized.split('/').filter(Boolean).pop();
  if (!filename) return undefined;
  return `${SERVER}/outputs/${filename}`;
}

function normalizeGeneratedElement(raw: unknown): GeneratedElement | null {
  if (!isRecord(raw)) return null;

  const placement = isRecord(raw.placement) ? raw.placement : null;
  const position = normalizeVector3(
    raw.position ?? (placement ? [placement.x, placement.y, placement.z] : null),
    [0, 0, 0]
  );
  const rotation = raw.rotation
    ? normalizeRotationVector(raw.rotation)
    : [0, normalizeRotationAngle(asNumber(raw.rotation_y ?? placement?.rotation_y) ?? 0), 0] as [number, number, number];
  const scale = normalizeScaleVector(raw.scale ?? placement?.scale);

  const filename = asString(raw.filename ?? raw.file ?? raw.output_path);
  const modelUrl = resolveModelUrl(
    asString(raw.modelUrl ?? raw.model_url ?? raw.url) ?? filename
  );

  const dimensions = normalizeDimensions(raw.dimensions);
  const material = isRecord(raw.material)
    ? {
        name: asString(raw.material.name) ?? 'AI Generated',
        color: asString(raw.material.color) ?? '#c7d8ff',
        opacity: asNumber(raw.material.opacity) ?? undefined,
      }
    : undefined;

  const name = asString(raw.name) ?? asString(raw.label) ?? filename ?? 'AI Generated Asset';
  const type = asString(raw.type) ?? 'ai-mesh';

  if (!modelUrl && !dimensions && !filename) {
    return null;
  }

  return {
    id: asString(raw.id) ?? undefined,
    filename: filename ?? undefined,
    modelUrl,
    position,
    rotation,
    scale,
    name,
    type,
    dimensions,
    material,
    visible: raw.visible === false ? false : true,
    metadata: isRecord(raw.metadata) ? raw.metadata : undefined,
  };
}

export function normalizeGeneratedElements(response: unknown): GeneratedElement[] {
  if (!isRecord(response)) return [];

  const candidateArrays = [
    response.generated,
    response.elements,
    response.generated_elements,
    response.assets,
  ];

  const rawElements: unknown[] = [];
  for (const candidate of candidateArrays) {
    if (Array.isArray(candidate)) {
      rawElements.push(...candidate);
    }
  }

  if (rawElements.length === 0 && Array.isArray(response.generation_queue)) {
    rawElements.push(...response.generation_queue);
  }

  if (rawElements.length === 0 && (response.modelUrl || response.model_url || response.url || response.filename)) {
    rawElements.push(response);
  }

  return rawElements
    .map((item) => normalizeGeneratedElement(item))
    .filter((item): item is GeneratedElement => item !== null);
}

function generateSceneObjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createSceneObjectFromGeneratedElement(element: GeneratedElement): SceneObject {
  return {
    id: generateSceneObjectId(),
    name: element.name || 'AI Generated Asset',
    type: 'ai-mesh',
    position: element.position,
    rotation: element.rotation,
    scale: element.scale,
    dimensions: element.dimensions ?? estimateElementDimensions(element),
    modelUrl: element.modelUrl,
    material: {
      name: element.material?.name || 'AI Generated',
      color: element.material?.color || '#c7d8ff',
      opacity: element.material?.opacity,
    },
    visible: element.visible !== false,
  };
}

function isRenderableGeneratedElement(element: GeneratedElement): boolean {
  return Boolean(element.modelUrl || element.filename || element.dimensions);
}

// ── Scene Context Builder (Spatial Intelligence Core) ──

/**
 * Build an ULTRA-RICH scene context that gives the AI complete spatial
 * awareness. Every object, zone, and relationship is computed and serialized
 * into a structured context object consumed by the AI brain.
 */
function buildSceneContext(objects: SceneObject[]): SceneContext {
  const terrainObjs = objects.filter((o) => o.type === 'terrain');
  const allOther = objects.filter((o) => o.type !== 'terrain');
  const spatial = generateSpatialReport(objects);

  // ── Terrain Analysis ──
  const terrainDetails: SceneContextTerrain[] = terrainObjs.map((t) => {
    const w = t.dimensions.width;
    const d = t.dimensions.depth;
    const x = t.position[0];
    const z = t.position[2];

    const boundaryWorld = t.footprint
      ? t.footprint.map(([fx, fz]) => [fx + x, fz + z] as [number, number])
      : [
          [x - w / 2, z - d / 2] as [number, number],
          [x + w / 2, z - d / 2] as [number, number],
          [x + w / 2, z + d / 2] as [number, number],
          [x - w / 2, z + d / 2] as [number, number],
        ];

    const bbox = t.footprint && t.footprint.length >= 3
      ? computeFootprintBoundingBox(t.footprint, t.position)
      : computeBoundingBox(t);

    const centroid = t.footprint && t.footprint.length >= 3
      ? computeTerrainCentroid(t.footprint.map(([fx, fz]) => [fx + x, fz + z] as [number, number]))
      : ([x, z] as [number, number]);

    const aspectRatio = w / Math.max(d, 0.001);

    return {
      id: t.id,
      name: t.name,
      world_position: t.position,
      dimensions: t.dimensions,
      area_m2: Math.round((t.dimensions.width * t.dimensions.depth) * 10) / 10,
      bounding_box: {
        min: [Math.round(bbox.minX * 100) / 100, Math.round(bbox.minY * 100) / 100, Math.round(bbox.minZ * 100) / 100],
        max: [Math.round(bbox.maxX * 100) / 100, Math.round(bbox.maxY * 100) / 100, Math.round(bbox.maxZ * 100) / 100],
        center: [Math.round(bbox.centerX * 100) / 100, Math.round(bbox.centerY * 100) / 100, Math.round(bbox.centerZ * 100) / 100],
      },
      absolute_boundary_points: boundaryWorld,
      centroid,
      edge_distances: { north: 0, south: 0, east: 0, west: 0 }, // terrain-to-itself
      slope_readiness: computeTerrainSlopeReadiness(),
      aspect_ratio: Math.round(aspectRatio * 100) / 100,
    };
  });

  // ── Existing Objects with Full Spatial Intelligence ──
  const existingDetails: SceneContextObject[] = allOther
    .filter((o) => o.visible)
    .map((o) => {
      const bbox = computeBoundingBox(o);
      const nearest = computeNearestNeighbors(o, objects, 5);
      const influenceRadius = computeObjectInfluenceRadius(o);
      const realistic = isRealisticScale(o);

      return {
        id: o.id,
        name: o.name,
        type: o.type,
        world_position: o.position,
        dimensions: o.dimensions,
        scale: o.scale,
        rotation_y_degrees: Math.round((o.rotation[1] * 180 / Math.PI) * 10) / 10,
        bounding_box: {
          min: [Math.round(bbox.minX * 100) / 100, Math.round(bbox.minY * 100) / 100, Math.round(bbox.minZ * 100) / 100],
          max: [Math.round(bbox.maxX * 100) / 100, Math.round(bbox.maxY * 100) / 100, Math.round(bbox.maxZ * 100) / 100],
          center: [Math.round(bbox.centerX * 100) / 100, Math.round(bbox.centerY * 100) / 100, Math.round(bbox.centerZ * 100) / 100],
          width: Math.round(bbox.width * 100) / 100,
          depth: Math.round(bbox.depth * 100) / 100,
          height: Math.round(bbox.height * 100) / 100,
        },
        distance_to_terrain_edges: terrainObjs[0]
          ? computeDistanceToTerrainEdges(bbox, terrainObjs[0])
          : null,
        nearest_neighbors: nearest.map((n) => ({
          name: n.name,
          direction: n.direction,
          centerDistance: n.centerDistance,
          edgeDistance: n.edgeDistance,
        })),
        influence_radius: Math.round(influenceRadius * 100) / 100,
        is_realistic_scale: realistic,
      };
    });

  // ── Free Zones with Intelligence ──
  const rawFreeZones = terrainObjs[0] ? calculateFreeZones(terrainObjs[0], allOther) : [];
  const freeZones: SceneContextFreeZone[] = rawFreeZones.map((z) => {
    const axis = computeZoneDominantAxis(z);
    const accessibility = terrainObjs[0]
      ? calculateAccessibilityScore(z, allOther, terrainObjs[0])
      : 0.5;
    const openness = calculateOpennessScore(z, allOther);

    // Distance to nearest object
    const cx = (z.xMin + z.xMax) / 2;
    const cz = (z.zMin + z.zMax) / 2;
    let nearestObjDist = Infinity;
    for (const o of allOther) {
      if (!o.visible) continue;
      const bbox = computeBoundingBox(o);
      const d = Math.sqrt(Math.pow(cx - bbox.centerX, 2) + Math.pow(cz - bbox.centerZ, 2));
      if (d < nearestObjDist) nearestObjDist = d;
    }
    if (nearestObjDist === Infinity) nearestObjDist = 0;

    // Distance to terrain edge
    let edgeDist = Infinity;
    if (terrainObjs[0]) {
      const tBbox = terrainObjs[0].footprint && terrainObjs[0].footprint.length >= 3
        ? computeFootprintBoundingBox(terrainObjs[0].footprint, terrainObjs[0].position)
        : computeBoundingBox(terrainObjs[0]);
      edgeDist = Math.min(
        cx - tBbox.minX,
        tBbox.maxX - cx,
        cz - tBbox.minZ,
        tBbox.maxZ - cz
      );
    }

    // Focal / dead classification
    const focalZones = terrainObjs[0] ? calculateFocalZones(terrainObjs[0], allOther) : [];
    const isFocal = focalZones.some((fz) => {
      const d = Math.sqrt(Math.pow(cx - fz.x, 2) + Math.pow(cz - fz.z, 2));
      return d < fz.radius;
    });
    const deadZones = terrainObjs[0] ? calculateDeadZones(terrainObjs[0], rawFreeZones) : [];
    const isDead = deadZones.some((dz) => {
      return cx >= dz.x - dz.width / 2 && cx <= dz.x + dz.width / 2 &&
             cz >= dz.z - dz.depth / 2 && cz <= dz.z + dz.depth / 2;
    });

    const enrichedZone = {
      ...z,
      dominantAxis: axis,
      suggestedUsage: '',
      accessibilityScore: accessibility,
      opennessScore: openness,
      distanceToNearestObject: nearestObjDist,
      distanceToTerrainEdge: edgeDist,
      isFocalZone: isFocal,
      isDeadZone: isDead,
    };

    return {
      id: z.id,
      label: z.label,
      bounds: {
        x_min: Math.round(z.xMin * 100) / 100,
        x_max: Math.round(z.xMax * 100) / 100,
        z_min: Math.round(z.zMin * 100) / 100,
        z_max: Math.round(z.zMax * 100) / 100,
      },
      width_m: Math.round(z.width * 100) / 100,
      depth_m: Math.round(z.depth * 100) / 100,
      area_m2: Math.round(z.area * 100) / 100,
      dominant_axis: axis,
      suggested_for: suggestZoneUseAdvanced(enrichedZone),
      accessibility_score: accessibility,
      openness_score: openness,
      distance_to_nearest_object: Math.round(nearestObjDist * 100) / 100,
      distance_to_terrain_edge: Math.round(edgeDist * 100) / 100,
      is_focal_zone: isFocal,
      is_dead_zone: isDead,
    };
  });

  // ── Object Neighbors (backward-compat) ──
  const objectNeighbors: Record<string, { name: string; direction: string; centerDistance: number; edgeDistance: number }[]> = {};
  for (const fromObj of existingDetails) {
    const fromBbox = computeBoundingBox(allOther.find((o) => o.id === fromObj.id)!);
    const neighbors: { name: string; direction: string; centerDistance: number; edgeDistance: number }[] = [];
    for (const toObj of existingDetails) {
      if (fromObj.id === toObj.id) continue;
      const toBbox = computeBoundingBox(allOther.find((o) => o.id === toObj.id)!);
      const centerDist = Math.sqrt(
        Math.pow(fromBbox.centerX - toBbox.centerX, 2) +
        Math.pow(fromBbox.centerZ - toBbox.centerZ, 2)
      );
      const dx = Math.max(0, Math.max(fromBbox.minX - toBbox.maxX, toBbox.minX - fromBbox.maxX));
      const dz = Math.max(0, Math.max(fromBbox.minZ - toBbox.maxZ, toBbox.minZ - fromBbox.maxZ));
      const edgeDist = Math.sqrt(dx * dx + dz * dz);
      neighbors.push({
        name: toObj.name,
        direction: directionBetween(fromBbox.centerX, fromBbox.centerZ, toBbox.centerX, toBbox.centerZ),
        centerDistance: Math.round(centerDist * 10) / 10,
        edgeDistance: Math.round(edgeDist * 10) / 10,
      });
    }
    objectNeighbors[fromObj.id] = neighbors.sort((a, b) => a.centerDistance - b.centerDistance);
  }

  // ── Spatial Composition ──
  const composition: SceneContextComposition = terrainObjs[0]
    ? {
        focal_zones: calculateFocalZones(terrainObjs[0], allOther).map((f) => ({
          x: Math.round(f.x * 100) / 100,
          z: Math.round(f.z * 100) / 100,
          radius: Math.round(f.radius * 100) / 100,
          reason: f.reason,
          priority: f.priority,
        })),
        dead_zones: calculateDeadZones(terrainObjs[0], rawFreeZones).map((d) => ({
          x: Math.round(d.x * 100) / 100,
          z: Math.round(d.z * 100) / 100,
          width: Math.round(d.width * 100) / 100,
          depth: Math.round(d.depth * 100) / 100,
          reason: d.reason,
        })),
        circulation_corridors: calculateCirculationCorridors(terrainObjs[0], allOther).map((c) => ({
          from_object_id: c.fromObjectId,
          to_object_id: c.toObjectId,
          from_x: Math.round(c.fromX * 100) / 100,
          from_z: Math.round(c.fromZ * 100) / 100,
          to_x: Math.round(c.toX * 100) / 100,
          to_z: Math.round(c.toZ * 100) / 100,
          width: c.width,
          clearance: Math.round(c.clearance * 100) / 100,
          is_blocked: c.isBlocked,
        })),
        clusters: clusterObjects(allOther).map((c) => ({
          ids: c.ids,
          center_x: c.centerX,
          center_z: c.centerZ,
          radius: c.radius,
          object_count: c.objectCount,
          dominant_type: c.dominantType,
        })),
        visual_balance: (() => {
          const vb = estimateVisualBalance(allOther, terrainObjs[0]);
          return {
            left_weight: vb.leftWeight,
            right_weight: vb.rightWeight,
            top_weight: vb.topWeight,
            bottom_weight: vb.bottomWeight,
            balance_score: vb.balanceScore,
            recommendation: vb.recommendation,
          };
        })(),
      }
    : {
        focal_zones: [],
        dead_zones: [],
        circulation_corridors: [],
        clusters: [],
        visual_balance: {
          left_weight: 0,
          right_weight: 0,
          top_weight: 0,
          bottom_weight: 0,
          balance_score: 0,
          recommendation: 'No terrain available',
        },
      };

  // ── Validation Warnings ──
  const structuredWarnings: NonNullable<SceneContext['structured_warnings']> = [];
  const rawWarnings: string[] = [...spatial.warnings];

  if (terrainObjs[0]) {
    structuredWarnings.push(...detectCrampedLayouts(allOther, 1.0));
    structuredWarnings.push(...detectBlockedCirculation(terrainObjs[0], allOther, 1.2));
    structuredWarnings.push(...detectEdgeViolations(terrainObjs[0], allOther, 0.5));
  }
  structuredWarnings.push(...detectUnrealisticScaling(allOther));

  for (const w of structuredWarnings) {
    rawWarnings.push(w.message);
  }

  // ── Occupancy Analysis ──
  const totalTerrainArea = spatial.terrainArea;
  const occupiedArea = spatial.occupiedArea;
  const freeArea = Math.max(0, totalTerrainArea - occupiedArea);
  const densityClassification = computeOccupancyDensity(totalTerrainArea, occupiedArea);

  const context: SceneContext = {
    summary: {
      totalObjects: objects.length,
      terrainCount: terrainObjs.length,
      objectCount: allOther.length,
      totalTerrainAreaM2: totalTerrainArea,
      occupiedAreaM2: occupiedArea,
      freeAreaM2: Math.round(freeArea * 10) / 10,
      freeAreaPercentage: totalTerrainArea > 0 ? Math.round((freeArea / totalTerrainArea) * 1000) / 10 : 0,
      density_classification: densityClassification,
    },
    terrain: terrainDetails,
    existing_objects: existingDetails,
    objects: existingDetails, // backward-compat alias
    free_zones: freeZones.slice(0, 10),
    object_neighbors: objectNeighbors,
    spatial_warnings: rawWarnings,
    structured_warnings: structuredWarnings,
    spatial_composition: composition,
    design_guidelines: {
      scale_reference_human_m: 1.75,
      recommended_setback_m: 0.5,
      minimum_clearance_m: 0.5,
      circulation_width_m: 1.2,
      prompt_quality_suffix:
        'game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality',
    },
  };

  return context;
}

// ── Generation Prompt Engineering ──

interface PromptIngredient {
  objectPurpose: string;
  styleLanguage: string;
  materialDescription: string;
  constructionLogic: string;
  physicalDimensions: string;
  lightingContext: string;
  realismModifiers: string;
  topologyConstraints: string;
}

/**
 * Build a cinematic, production-grade generation prompt for HuggingFace
 * text-to-3D. Every prompt is engineered for PBR fidelity, silhouette
 * quality, and architectural realism.
 */
export function buildGenerationPrompt(
  name: string,
  _type: string,
  ingredients: Partial<PromptIngredient> = {}
): string {
  const defaults: PromptIngredient = {
    objectPurpose: `${name} — functional architectural landscape element`,
    styleLanguage: 'modern contemporary with subtle classical proportions',
    materialDescription: 'high-fidelity PBR materials with realistic roughness and metallic maps',
    constructionLogic: 'built with correct structural logic and material layering',
    physicalDimensions: 'architecturally realistic scale, human-proportioned',
    lightingContext: 'outdoor natural daylight, soft ambient occlusion',
    realismModifiers: 'photorealistic, cinematic composition, detailed surface finish',
    topologyConstraints: 'clean manifold mesh, no Ngons, optimized UVs',
  };

  const i = { ...defaults, ...ingredients };

  const segments: string[] = [
    i.objectPurpose,
    i.styleLanguage,
    i.materialDescription,
    i.constructionLogic,
    i.physicalDimensions,
    i.lightingContext,
    i.realismModifiers,
    i.topologyConstraints,
    'game-ready 3d asset, clean topology, quad-friendly geometry, physically based rendering, production quality',
  ];

  return segments.join(', ');
}

/**
 * Derive prompt ingredients from an element name/type for automatic
 * prompt quality enhancement.
 */
export function derivePromptIngredients(name: string, _type: string): Partial<PromptIngredient> {
  const n = name.toLowerCase();

  if (n.includes('pool') || n.includes('swimming')) {
    return {
      objectPurpose: 'luxurious rectangular swimming pool with glowing turquoise water',
      materialDescription: 'white marble coping tiles, brushed stainless steel ladder, caustic water surface',
      constructionLogic: 'reinforced concrete shell with waterproof membrane and overflow channel',
      physicalDimensions: 'Olympic-style proportions, 25m x 12m x 2m depth',
    };
  }

  if (n.includes('tree') || n.includes('palm')) {
    return {
      objectPurpose: `tall ${n.includes('palm') ? 'tropical palm' : 'deciduous'} tree with lush canopy`,
      materialDescription: 'bark texture with moss detail, subsurface-scattered leaves, alpha-tested fronds',
      constructionLogic: 'organic branching structure from single trunk with radial leaf distribution',
      physicalDimensions: 'mature height 8-15m, canopy spread 4-8m, trunk diameter 0.3-0.6m',
    };
  }

  if (n.includes('fence') || n.includes('railing')) {
    return {
      objectPurpose: 'perimeter security fence with architectural elegance',
      materialDescription: 'weathered ipe hardwood with brushed steel posts, UV-resistant finish',
      constructionLogic: 'post-and-rail construction with mortise-and-tenon joinery, concrete footing anchors',
      physicalDimensions: '1.2m height panels, 2.4m post spacing, 0.15m post diameter',
    };
  }

  if (n.includes('path') || n.includes('walkway')) {
    return {
      objectPurpose: 'natural stone garden pathway with irregular flagstone pattern',
      materialDescription: 'bluestone slate with moss joints, compacted gravel bed, edge restraint',
      constructionLogic: 'dry-laid on 150mm crushed stone base with geotextile separation layer',
      physicalDimensions: '1.2m walking width, 0.05m stone thickness, 0.02m joint gap',
    };
  }

  if (n.includes('gazebo') || n.includes('pergola')) {
    return {
      objectPurpose: 'open-air garden pavilion with dappled shade canopy',
      materialDescription: 'clear-grade cedar timber with oil finish, powder-coated steel base plates',
      constructionLogic: 'post-and-beam timber frame with rafter spacing for vine growth',
      physicalDimensions: '3.5m x 3.5m footprint, 2.8m eave height, 4.2m ridge height',
    };
  }

  if (n.includes('fountain') || n.includes('water')) {
    return {
      objectPurpose: 'tiered marble water fountain with illuminated basin',
      materialDescription: 'carrara marble basin, brushed bronze spout, recirculating pump housing',
      constructionLogic: 'self-contained recirculating system with hidden reservoir and waterproofing',
      physicalDimensions: '2.5m diameter basin, 1.8m total height, 0.4m central pedestal',
    };
  }

  return {
    objectPurpose: `${name} — architectural landscape element`,
    materialDescription: 'high-resolution PBR material set with normal, roughness, and ambient occlusion maps',
    constructionLogic: 'structurally sound with realistic assembly detail',
    physicalDimensions: 'human-scale proportions, buildable dimensions',
  };
}

// ── Perimeter Fence Detection ──

function isPerimeterFence(elem: GeneratedElement): boolean {
  const type = elem.type.toLowerCase();
  const name = elem.name.toLowerCase();
  if (!type.includes('fence') && !name.includes('fence')) return false;
  if (elem.filename?.startsWith('perimeter_')) return true;
  const perimeterKeywords = ['perimeter', 'around', 'boundary', 'enclose', 'land'];
  return perimeterKeywords.some((kw) => name.includes(kw));
}

// ── Element Dimension Estimation ──

function estimateElementDimensions(elem: GeneratedElement): { width: number; height: number; depth: number } {
  // Prefer actual model dimensions if available
  if (elem.dimensions && elem.dimensions.width > 0 && elem.dimensions.height > 0 && elem.dimensions.depth > 0) {
    return elem.dimensions;
  }

  // Check server-provided dimensions in metadata
  const meta = elem.metadata as Record<string, unknown> | undefined;
  if (meta?.dimensions && typeof meta.dimensions === 'object') {
    const d = meta.dimensions as { width?: number; height?: number; depth?: number };
    if (d.width && d.height && d.depth && d.width > 0) {
      return { width: d.width, height: d.height, depth: d.depth };
    }
  }

  const type = elem.type.toLowerCase();
  const name = elem.name.toLowerCase();

  // Fences — check depth (thickness), not width (length)
  if (type.includes('fence') || name.includes('fence')) {
    return { width: 10, height: 1.5, depth: 0.2 };
  }
  // Trees
  if (type.includes('tree') || name.includes('tree') || name.includes('palm') || name.includes('oak')) {
    return { width: 2.5, height: 6, depth: 2.5 };
  }
  // Shrubs / bushes
  if (type.includes('shrub') || type.includes('bush') || name.includes('shrub') || name.includes('hedge')) {
    return { width: 1.5, height: 1.2, depth: 1.5 };
  }
  // Flower beds
  if (type.includes('flower') || name.includes('flower')) {
    return { width: 3, height: 0.3, depth: 1.5 };
  }
  // Pathways
  if (type.includes('path') || name.includes('path') || name.includes('walkway') || name.includes('driveway')) {
    return { width: 2, height: 0.1, depth: 10 };
  }
  // Garden elements
  if (type.includes('garden') || name.includes('garden')) {
    return { width: 5, height: 0.5, depth: 5 };
  }
  // Rock garden
  if (type.includes('rock') || name.includes('rock')) {
    return { width: 3, height: 0.8, depth: 3 };
  }
  // Fountain
  if (type.includes('fountain') || name.includes('fountain')) {
    return { width: 2.5, height: 1.5, depth: 2.5 };
  }
  // Pool — context-aware sizing
  if (type.includes('pool') || name.includes('pool') || name.includes('swimming')) {
    if (name.includes('small') || name.includes('plunge') || name.includes('decorative') || name.includes('kiddie')) {
      return { width: 4, height: 1.2, depth: 3 };
    }
    if (name.includes('infinity') || name.includes('luxury') || name.includes('lap')) {
      return { width: 15, height: 1.5, depth: 5 };
    }
    return { width: 8, height: 1.5, depth: 4 }; // Default pool, not Olympic
  }
  // Gazebo / pergola
  if (type.includes('gazebo') || name.includes('gazebo') || name.includes('pergola') || name.includes('pavilion')) {
    return { width: 4, height: 3.5, depth: 4 };
  }
  // House / villa
  if (type.includes('house') || name.includes('house') || name.includes('villa') || name.includes('building')) {
    return { width: 10, height: 8, depth: 12 };
  }
  // Bench / seating
  if (type.includes('bench') || name.includes('bench') || name.includes('seat') || name.includes('chair')) {
    return { width: 1.5, height: 0.8, depth: 0.6 };
  }
  // Table
  if (type.includes('table') || name.includes('table')) {
    return { width: 1.2, height: 0.75, depth: 1.2 };
  }
  // Lamp / lantern
  if (type.includes('lamp') || name.includes('lamp') || name.includes('lantern') || name.includes('light')) {
    return { width: 0.3, height: 2.5, depth: 0.3 };
  }
  // Statue / sculpture
  if (type.includes('statue') || name.includes('statue') || name.includes('sculpture')) {
    return { width: 1.0, height: 2.0, depth: 1.0 };
  }
  // Bridge
  if (type.includes('bridge') || name.includes('bridge')) {
    return { width: 3, height: 3, depth: 8 };
  }
  // Umbrella / shade
  if (name.includes('umbrella') || name.includes('shade') || name.includes('canopy')) {
    return { width: 2.5, height: 2.2, depth: 2.5 };
  }
  // Planters / pots
  if (name.includes('planter') || name.includes('pot') || name.includes('container')) {
    return { width: 0.6, height: 0.5, depth: 0.6 };
  }
  // Default
  return { width: 2, height: 1.5, depth: 2 };
}

function preserveRenderableGenerated(
  preferred: GeneratedElement[],
  original: GeneratedElement[]
): GeneratedElement[] {
  if (preferred.length > 0) return preferred;
  // Only fall back to original if ALL preferred failed — filter for renderable only
  const renderable = original.filter(isRenderableGeneratedElement);
  return renderable.length > 0 ? renderable : [];
}

// ── Placement Validation (Upgraded) ──

export function validateGeneratedElements(
  elements: GeneratedElement[],
  sceneObjects: SceneObject[]
): {
  valid: GeneratedElement[];
  invalid: { element: GeneratedElement; check: ReturnType<typeof validatePlacement> }[];
  report: ValidationReport;
} {
  const valid: GeneratedElement[] = [];
  const invalid: { element: GeneratedElement; check: ReturnType<typeof validatePlacement> }[] = [];
  const terrain = sceneObjects.find((o) => o.type === 'terrain');

  for (const elem of elements) {
    if (isPerimeterFence(elem)) {
      if (!terrain) {
        invalid.push({
          element: elem,
          check: {
            valid: false,
            overlaps: [],
            outsideTerrain: true,
            warnings: ['Cannot place perimeter fence: no terrain exists in the scene.'],
          },
        });
      } else {
        valid.push(elem);
      }
      continue;
    }

    const estimatedDims = estimateElementDimensions(elem);

    const check = validatePlacement(
      {
        position: elem.position,
        dimensions: estimatedDims,
        rotation: elem.rotation,
        scale: elem.scale,
      },
      sceneObjects,
      0.5
    );

    if (check.valid) {
      valid.push(elem);
    } else {
      invalid.push({ element: elem, check });
    }
  }

  const errors: StructuredValidationError[] = invalid.map((inv, idx) => ({
    elementIndex: idx,
    elementName: inv.element.name,
    type: inv.check.outsideTerrain ? 'outside-terrain' : 'overlap',
    severity: inv.check.outsideTerrain ? 'critical' : 'critical',
    message: inv.check.warnings.join('; ') || 'Invalid placement',
    details: {
      overlaps: inv.check.overlaps,
      outsideTerrain: inv.check.outsideTerrain,
    },
    suggestedFix: inv.check.outsideTerrain
      ? 'Move object inside terrain boundary'
      : 'Increase spacing from overlapping objects',
  }));

  const report: ValidationReport = {
    valid: invalid.length === 0,
    passedElements: valid.length,
    failedElements: invalid.length,
    errors,
    repairedCount: 0,
    summary: `${valid.length} valid, ${invalid.length} invalid`,
  };

  return { valid, invalid, report };
}

// ── Server Communication ──

export async function checkServer(): Promise<ServerHealth | null> {
  try {
    const res = await fetch(`${SERVER}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) return await res.json();
    return null;
  } catch {
    return null;
  }
}

// ── Retry Design with Feedback ──

async function retryDesignWithFeedback(
  originalPrompt: string,
  validationReport: ValidationReport,
  sceneContext: SceneContext,
  originalGenerated: any[],
  onProgress?: (msg: string) => void
): Promise<DesignResult | null> {
  if (validationReport.failedElements === 0) return null;

  onProgress?.(`🔧 Repairing ${validationReport.failedElements} invalid placements...`);

  const retryPrompt = buildRetryPrompt(originalPrompt, validationReport, sceneContext as unknown as Record<string, unknown>);

  try {
    const res = await fetch(`${SERVER}/design`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: retryPrompt,
        scene_context: sceneContext,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const data = await res.json();

    if (data.success) {
      let rawGenerated = normalizeGeneratedElements(data);
      
      // Validation Guard: Strip objects not in the original queue
      const originalNames = new Set(originalGenerated.map(el => el.name));
      rawGenerated = rawGenerated.filter(el => originalNames.has(el.name));

      const { valid, report } = validateGeneratedElements(rawGenerated, sceneContext.existing_objects as unknown as SceneObject[]);
      const preservedGenerated = preserveRenderableGenerated(valid, rawGenerated);
      if (preservedGenerated.length > 0) {
        return {
          success: true,
          message: data.message || 'Design repaired successfully!',
          thinking: data.thinking,
          generated: preservedGenerated,
          elapsed: data.elapsed,
          environmentalSettings: data.environmental_settings
            ? {
                timeOfDay: data.environmental_settings.time_of_day || '',
                lightingVibe: data.environmental_settings.lighting_vibe || '',
              }
            : undefined,
          validationReport: report,
          retryAttempted: true,
        };
      }
    }
  } catch {
    // Retry failed silently; original result will be used
  }

  return null;
}

// ── Main Entry: AI-Driven Design ──

export interface QueueUpdate {
  phase: 'connecting' | 'analyzing' | 'designing' | 'generating' | 'validating' | 'repairing' | 'retrying' | 'complete' | 'error';
  message: string;
  progress?: number; // 0-1
}

export async function designWithAI(
  prompt: string,
  sceneObjects: SceneObject[],
  onProgress?: (msg: string) => void,
  onQueueUpdate?: (update: QueueUpdate) => void,
  options: { enableRetry?: boolean; enableAutoRepair?: boolean } = {}
): Promise<DesignResult> {
  const { enableRetry = true, enableAutoRepair = true } = options;

  onQueueUpdate?.({ phase: 'connecting', message: 'Connecting to AI server...', progress: 0.05 });
  onProgress?.('Connecting to AI server...');
  const health = await checkServer();
  if (!health) {
    onQueueUpdate?.({ phase: 'error', message: 'AI server offline' });
    return {
      success: false,
      message: '⚠️ AI server is not running.\n\nStart it:\n```\ncd ai-server\npython3 server.py\n```',
      generated: [],
    };
  }

  onQueueUpdate?.({ phase: 'analyzing', message: 'Analyzing scene spatial intelligence...', progress: 0.15 });
  onProgress?.('🧠 AI is analyzing your scene...');
  const sceneContext = buildSceneContext(sceneObjects);
  let loggedGroup = false;

  try {
    onQueueUpdate?.({ phase: 'designing', message: 'AI is designing landscape layout...', progress: 0.3 });
    onProgress?.('🎨 AI is designing your landscape...');
    const res = await fetch(`${SERVER}/design`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        scene_context: sceneContext,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const data = await res.json();
    let rawGenerated = normalizeGeneratedElements(data);

    // Quality Verification Guard — filter out failed assets, proceed with valid ones
    const missingAssets = rawGenerated.filter((el) => el.asset_quality === 'missing');
    const validAssets = rawGenerated.filter((el) => el.asset_quality !== 'missing');

    if (missingAssets.length > 0 && validAssets.length === 0) {
      // ALL assets failed — report error
      onQueueUpdate?.({ phase: 'error', message: 'AI model generation failed' });
      return {
        success: false,
        message: `⚠️ ${missingAssets[0].missing_asset_reason || 'AI model generation failed or did not pass quality validation.'}`,
        generated: [],
      };
    }

    // Filter to only valid assets (non-missing)
    rawGenerated = validAssets;

    // eslint-disable-next-line no-console
    console.group('[Jaza AI Design]');
    loggedGroup = true;
    // eslint-disable-next-line no-console
    console.log('Prompt:', prompt);
    // eslint-disable-next-line no-console
    console.log('Scene context:', sceneContext);
    // eslint-disable-next-line no-console
    console.log('Backend response:', data);
    // eslint-disable-next-line no-console
    console.log('Normalized elements:', rawGenerated);

    if (data.success) {
      const count = rawGenerated.length;
      onQueueUpdate?.({ phase: 'generating', message: `Generating ${count} 3D assets...`, progress: 0.5 });
      onProgress?.(`✅ Generated ${count} element${count !== 1 ? 's' : ''} in ${data.elapsed}s`);

      // ── Auto-repair phase ──
      let finalGenerated = rawGenerated;
      let validationReport: ValidationReport | undefined;

      if (enableAutoRepair) {
        onQueueUpdate?.({ phase: 'validating', message: 'Validating spatial integrity...', progress: 0.7 });
        onProgress?.('🔍 Validating spatial integrity...');
        const proposed = rawGenerated.map((el) => ({
          id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: el.name,
          type: el.type,
          position: el.position,
          rotation: el.rotation,
          scale: el.scale,
          dimensions: estimateElementDimensions(el),
          modelUrl: el.modelUrl,
        }));

        const batch = validateAndRepairBatch(proposed, sceneObjects, { autoRepair: true, minClearance: 0.5 });
        validationReport = batch.report;
        logValidationReport(batch.report);

        if (batch.report.repairedCount > 0) {
          onQueueUpdate?.({ phase: 'repairing', message: `Auto-repaired ${batch.report.repairedCount} placements...`, progress: 0.8 });
        }

        finalGenerated = batch.valid.map((v) => ({
          filename: v.element.filename || '',
          modelUrl: v.element.modelUrl || '',
          position: v.finalPosition,
          rotation: v.element.rotation,
          scale: v.element.scale,
          name: v.element.name,
          type: v.element.type,
          dimensions: v.element.dimensions,
        }));

        if (batch.invalid.length > 0) {
          onProgress?.(`⚠️ ${batch.invalid.length} placement(s) could not be repaired`);
        }
      } else {
        const { valid, report } = validateGeneratedElements(rawGenerated, sceneObjects);
        finalGenerated = valid;
        validationReport = report;
      }

      finalGenerated = preserveRenderableGenerated(finalGenerated, rawGenerated);

      // ── Retry phase ──
      let retryResult: DesignResult | null = null;
      if (enableRetry && validationReport && validationReport.failedElements > 0 && validationReport.repairedCount < validationReport.failedElements) {
        onQueueUpdate?.({ phase: 'retrying', message: 'Retrying failed placements with feedback...', progress: 0.85 });
        retryResult = await retryDesignWithFeedback(prompt, validationReport, sceneContext, rawGenerated, onProgress);
      }

      const mergedGenerated = retryResult?.generated
        ? [...finalGenerated, ...retryResult.generated]
        : finalGenerated;

      onQueueUpdate?.({ phase: 'complete', message: 'Design complete!', progress: 1.0 });

      return {
        success: true,
        message: mergedGenerated.length > 0
          ? (data.message || 'Design complete!')
          : (data.message || 'Backend generated a response, but no valid scene objects were inserted.'),
        thinking: data.thinking,
        generated: mergedGenerated,
        elapsed: data.elapsed,
        environmentalSettings: data.environmental_settings
          ? {
              timeOfDay: data.environmental_settings.time_of_day || '',
              lightingVibe: data.environmental_settings.lighting_vibe || '',
            }
          : undefined,
        validationReport,
        retryAttempted: !!retryResult,
      };
    }

    onQueueUpdate?.({ phase: 'error', message: data.error || 'Design failed' });
    return {
      success: false,
      message: data.error || 'Design failed. Check server logs.',
      generated: [],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    onQueueUpdate?.({ phase: 'error', message: msg });
    return {
      success: false,
      message: `Server error: ${msg}`,
      generated: [],
    };
  } finally {
    if (loggedGroup) {
      // eslint-disable-next-line no-console
      console.groupEnd();
    }
  }
}

// ── Design with Reference Image ──

export async function designWithImage(
  imageFile: File,
  prompt: string,
  sceneObjects: SceneObject[],
  onProgress?: (msg: string) => void,
  onQueueUpdate?: (update: QueueUpdate) => void,
  options: { enableRetry?: boolean; enableAutoRepair?: boolean } = {}
): Promise<DesignResult> {
  const { enableRetry = true, enableAutoRepair = true } = options;

  onQueueUpdate?.({ phase: 'connecting', message: 'Connecting to AI server...', progress: 0.05 });
  onProgress?.('Connecting to AI server...');
  const health = await checkServer();
  if (!health) {
    onQueueUpdate?.({ phase: 'error', message: 'AI server offline' });
    return {
      success: false,
      message: '⚠️ AI server is not running.',
      generated: [],
    };
  }

  onQueueUpdate?.({ phase: 'analyzing', message: 'Analyzing reference image and scene...', progress: 0.15 });
  onProgress?.('🖼️ AI is analyzing your reference image...');
  const sceneContext = buildSceneContext(sceneObjects);

  try {
    const formData = new FormData();
    formData.append('file', imageFile);
    formData.append('prompt', prompt || 'Design based on this reference image');
    formData.append('scene_context', JSON.stringify(sceneContext));

    onQueueUpdate?.({ phase: 'designing', message: 'AI is creating design from image...', progress: 0.3 });
    onProgress?.('🎨 AI is creating a design to match your image...');
    const res = await fetch(`${SERVER}/design/image`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const data = await res.json();
    const rawGenerated = normalizeGeneratedElements(data);

    if (data.success) {
      onQueueUpdate?.({ phase: 'generating', message: `Generating ${rawGenerated.length} 3D assets...`, progress: 0.5 });

      let finalGenerated = rawGenerated;
      let validationReport: ValidationReport | undefined;

      if (enableAutoRepair) {
        onQueueUpdate?.({ phase: 'validating', message: 'Validating spatial integrity...', progress: 0.7 });
        onProgress?.('🔍 Validating spatial integrity...');
        const proposed = rawGenerated.map((el) => ({
          id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: el.name,
          type: el.type,
          position: el.position,
          rotation: el.rotation,
          scale: el.scale,
          dimensions: estimateElementDimensions(el),
          modelUrl: el.modelUrl,
        }));

        const batch = validateAndRepairBatch(proposed, sceneObjects, { autoRepair: true, minClearance: 0.5 });
        validationReport = batch.report;
        logValidationReport(batch.report);

        if (batch.report.repairedCount > 0) {
          onQueueUpdate?.({ phase: 'repairing', message: `Auto-repaired ${batch.report.repairedCount} placements...`, progress: 0.8 });
        }

        finalGenerated = batch.valid.map((v) => ({
          filename: v.element.filename || '',
          modelUrl: v.element.modelUrl || '',
          position: v.finalPosition,
          rotation: v.element.rotation,
          scale: v.element.scale,
          name: v.element.name,
          type: v.element.type,
          dimensions: v.element.dimensions,
        }));
      } else {
        const { valid, report } = validateGeneratedElements(rawGenerated, sceneObjects);
        finalGenerated = valid;
        validationReport = report;
      }

      finalGenerated = preserveRenderableGenerated(finalGenerated, rawGenerated);

      let retryResult: DesignResult | null = null;
      if (enableRetry && validationReport && validationReport.failedElements > 0) {
        onQueueUpdate?.({ phase: 'retrying', message: 'Retrying failed placements...', progress: 0.85 });
        retryResult = await retryDesignWithFeedback(prompt, validationReport, sceneContext, rawGenerated, onProgress);
      }

      const mergedGenerated = retryResult?.generated
        ? [...finalGenerated, ...retryResult.generated]
        : finalGenerated;

      onQueueUpdate?.({ phase: 'complete', message: 'Design complete!', progress: 1.0 });

      return {
        success: true,
        message: mergedGenerated.length > 0
          ? (data.message || 'Design from image complete!')
          : (data.message || 'Backend generated a response, but no valid scene objects were inserted.'),
        thinking: data.thinking,
        generated: mergedGenerated,
        elapsed: data.elapsed,
        environmentalSettings: data.environmental_settings
          ? {
              timeOfDay: data.environmental_settings.time_of_day || '',
              lightingVibe: data.environmental_settings.lighting_vibe || '',
            }
          : undefined,
        validationReport,
        retryAttempted: !!retryResult,
      };
    }

    onQueueUpdate?.({ phase: 'error', message: data.error || 'Image design failed' });
    return {
      success: false,
      message: data.error || 'Image design failed.',
      generated: [],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error';
    onQueueUpdate?.({ phase: 'error', message: msg });
    return {
      success: false,
      message: msg,
      generated: [],
    };
  }
}

// ── Quick Generate ──

export async function quickGenerate(
  generator: string,
  type: string,
  params: Record<string, unknown> = {}
): Promise<DesignResult> {
  try {
    const res = await fetch(`${SERVER}/generate/quick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generator, type, params }),
      signal: AbortSignal.timeout(60000),
    });

    const data = await res.json();
    if (data.success) {
      return {
        success: true,
        message: `Generated ${type}`,
        generated: normalizeGeneratedElements(data),
      };
    }
    return { success: false, message: data.error || 'Failed', generated: [] };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Error',
      generated: [],
    };
  }
}

// ── Response Message Builder ──

export function buildResponseMessage(result: DesignResult): string {
  if (!result.success) {
    return result.message;
  }

  let msg = '';
  if (result.thinking) {
    msg += `💭 *${result.thinking}*\n\n`;
  }

  msg += result.message + '\n\n';

  if (result.environmentalSettings) {
    const { timeOfDay, lightingVibe } = result.environmentalSettings;
    if (timeOfDay || lightingVibe) {
      msg += `🌍 **Environment:** ${timeOfDay}${timeOfDay && lightingVibe ? ' — ' : ''}${lightingVibe}\n\n`;
    }
  }

  if (result.generated.length > 0) {
    msg += `🏗️ **Generated ${result.generated.length} element${result.generated.length !== 1 ? 's' : ''}:**\n`;
    for (const elem of result.generated) {
      msg += `  • ${elem.name}\n`;
    }
    msg += '\n';
  }

  // Validation report
  if (result.validationReport) {
    const r = result.validationReport;
    if (r.repairedCount > 0) {
      msg += `🔧 **Auto-repaired ${r.repairedCount} placement${r.repairedCount !== 1 ? 's' : ''}**\n\n`;
    }
    if (r.failedElements > 0) {
      msg += `⚠️ **${r.failedElements} placement${r.failedElements !== 1 ? 's' : ''} filtered** (spatial violation):\n`;
      for (const err of r.errors.slice(0, 6)) {
        msg += `  • ${err.message}\n`;
      }
      if (r.errors.length > 6) {
        msg += `  • ...and ${r.errors.length - 6} more\n`;
      }
      msg += '\n';
    }
  }

  if (result.retryAttempted) {
    msg += `🔄 AI retry was attempted to fix invalid placements.\n\n`;
  }

  if (result.elapsed) {
    msg += `⏱️ Completed in ${result.elapsed}s\n`;
  }

  msg += '\n💡 Select any element → Inspector panel to adjust position, scale, rotation.';
  return msg;
}
