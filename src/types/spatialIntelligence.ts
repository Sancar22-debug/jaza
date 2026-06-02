/**
 * Spatial Intelligence Types — JAZA OMEGA CORE
 * ==============================================
 * Production-grade type system for autonomous spatial design.
 * Strongly typed, defensive, and architecturally coherent.
 */

import type { SceneObject } from './scene';
import type { BoundingBox, Zone2D } from '../utils/spatialEngine';

// ── Terrain Analysis ──

export interface TerrainEdgeDistances {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface TerrainAnalysis {
  id: string;
  name: string;
  worldPosition: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  areaM2: number;
  polygonBoundary: [number, number][];
  centroid: [number, number];
  bbox: BoundingBox;
  edgeDistances: TerrainEdgeDistances;
  slopeReadiness: 'flat' | 'gently-sloped' | 'moderate' | 'steep' | 'unknown';
  aspectRatio: number; // width / depth
}

// ── Occupancy Analysis ──

export type OccupancyDensity = 'sparse' | 'moderate' | 'dense' | 'overcrowded';

export interface OccupancyAnalysis {
  totalTerrainAreaM2: number;
  occupiedAreaM2: number;
  freeAreaM2: number;
  occupancyPercentage: number;
  densityClassification: OccupancyDensity;
  objectCount: number;
}

// ── Object Spatial Context ──

export interface NeighborContext {
  id: string;
  name: string;
  direction: string;
  centerDistance: number;
  edgeDistance: number;
}

export interface DirectionalNeighbors {
  north: NeighborContext[];
  northeast: NeighborContext[];
  east: NeighborContext[];
  southeast: NeighborContext[];
  south: NeighborContext[];
  southwest: NeighborContext[];
  west: NeighborContext[];
  northwest: NeighborContext[];
}

export interface ObjectSpatialContext {
  id: string;
  name: string;
  type: string;
  worldPosition: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  scale: [number, number, number];
  rotationYDegrees: number;
  bbox: BoundingBox;
  clearanceDistances: Record<string, number>; // objectId -> edge distance
  nearestNeighbors: NeighborContext[];
  directionalNeighbors: DirectionalNeighbors;
  influenceRadius: number; // meters
  distanceToTerrainEdges: TerrainEdgeDistances | null;
  isRealisticScale: boolean;
}

// ── Free-Zone Intelligence ──

export interface FreeZoneContext extends Zone2D {
  dominantAxis: 'horizontal' | 'vertical' | 'square';
  suggestedUsage: string;
  accessibilityScore: number; // 0-1, higher = more accessible
  opennessScore: number; // 0-1, higher = more open
  distanceToNearestObject: number;
  distanceToTerrainEdge: number;
  isFocalZone: boolean;
  isDeadZone: boolean;
}

// ── Spatial Composition ──

export interface FocalZone {
  x: number;
  z: number;
  radius: number;
  reason: string;
  priority: number; // 1 = highest
}

export interface DeadZone {
  x: number;
  z: number;
  width: number;
  depth: number;
  reason: string;
}

export interface CirculationCorridor {
  fromObjectId: string;
  toObjectId: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  width: number;
  clearance: number;
  isBlocked: boolean;
}

export interface ObjectCluster {
  ids: string[];
  centerX: number;
  centerZ: number;
  radius: number;
  objectCount: number;
  dominantType: string;
}

export interface VisualBalance {
  leftWeight: number;
  rightWeight: number;
  topWeight: number;
  bottomWeight: number;
  balanceScore: number; // 0 = perfectly balanced, higher = more imbalanced
  recommendation: string;
}

export interface SpatialComposition {
  focalZones: FocalZone[];
  deadZones: DeadZone[];
  circulationCorridors: CirculationCorridor[];
  clusters: ObjectCluster[];
  visualBalance: VisualBalance;
}

// ── Validation Warnings ──

export type ValidationSeverity = 'info' | 'warning' | 'critical';
export type ValidationType =
  | 'overlap'
  | 'outside-terrain'
  | 'cramped-layout'
  | 'blocked-circulation'
  | 'edge-violation'
  | 'unrealistic-scale'
  | 'minimum-clearance'
  | 'navigation-flow';

export interface ValidationWarning {
  type: ValidationType;
  severity: ValidationSeverity;
  message: string;
  objectIds: string[];
  suggestedFix?: string;
}

// ── Full Scene Context (sent to AI server) ──

export interface SceneContextSummary {
  totalObjects: number;
  terrainCount: number;
  objectCount: number;
  totalTerrainAreaM2: number;
  occupiedAreaM2: number;
  freeAreaM2: number;
  freeAreaPercentage: number;
  density_classification?: 'sparse' | 'moderate' | 'dense' | 'overcrowded';
}

export interface SceneContextTerrain {
  id: string;
  name: string;
  world_position: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  area_m2: number;
  bounding_box: {
    min: [number, number, number];
    max: [number, number, number];
    center: [number, number, number];
  };
  absolute_boundary_points: [number, number][];
  centroid: [number, number];
  edge_distances: TerrainEdgeDistances;
  slope_readiness: string;
  aspect_ratio: number;
}

export interface SceneContextObject {
  id: string;
  name: string;
  type: string;
  world_position: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  scale: [number, number, number];
  rotation_y_degrees: number;
  bounding_box: {
    min: [number, number, number];
    max: [number, number, number];
    center: [number, number, number];
    width: number;
    depth: number;
    height: number;
  };
  distance_to_terrain_edges: TerrainEdgeDistances | null;
  nearest_neighbors: { name: string; direction: string; centerDistance: number; edgeDistance: number }[];
  influence_radius: number;
  is_realistic_scale: boolean;
}

export interface SceneContextFreeZone {
  id: string;
  label: string;
  bounds: {
    x_min: number;
    x_max: number;
    z_min: number;
    z_max: number;
  };
  width_m: number;
  depth_m: number;
  area_m2: number;
  dominant_axis: string;
  suggested_for: string;
  accessibility_score: number;
  openness_score: number;
  distance_to_nearest_object: number;
  distance_to_terrain_edge: number;
  is_focal_zone: boolean;
  is_dead_zone: boolean;
}

export interface SceneContextComposition {
  focal_zones: { x: number; z: number; radius: number; reason: string; priority: number }[];
  dead_zones: { x: number; z: number; width: number; depth: number; reason: string }[];
  circulation_corridors: { from_object_id: string; to_object_id: string; from_x: number; from_z: number; to_x: number; to_z: number; width: number; clearance: number; is_blocked: boolean }[];
  clusters: { ids: string[]; center_x: number; center_z: number; radius: number; object_count: number; dominant_type: string }[];
  visual_balance: {
    left_weight: number;
    right_weight: number;
    top_weight: number;
    bottom_weight: number;
    balance_score: number;
    recommendation: string;
  };
}

export interface SceneContext {
  summary: SceneContextSummary;
  terrain: SceneContextTerrain[];
  existing_objects: SceneContextObject[];
  objects: SceneContextObject[]; // backward-compat alias
  free_zones: SceneContextFreeZone[];
  object_neighbors: Record<string, { name: string; direction: string; centerDistance: number; edgeDistance: number }[]>;
  spatial_warnings: string[];
  structured_warnings: ValidationWarning[];
  spatial_composition: SceneContextComposition;
  design_guidelines: {
    scale_reference_human_m: number;
    recommended_setback_m: number;
    minimum_clearance_m: number;
    circulation_width_m: number;
    prompt_quality_suffix: string;
  };
}

// ── Validation Pipeline ──

export interface StructuredValidationError {
  elementIndex: number;
  elementName: string;
  type: ValidationType;
  severity: ValidationSeverity;
  message: string;
  details: {
    overlaps?: { id: string; name: string }[];
    outsideTerrain?: boolean;
    clearanceViolation?: { objectId: string; required: number; actual: number };
    scaleViolation?: { dimension: string; value: number; expectedMin: number; expectedMax: number };
  };
  suggestedFix: string;
}

export interface RepairResult {
  original: SceneObject;
  repaired: SceneObject | null;
  success: boolean;
  errors: StructuredValidationError[];
  attempts: number;
  finalPosition: [number, number, number];
  finalRotation: [number, number, number];
  finalScale: [number, number, number];
}

export interface ValidationReport {
  valid: boolean;
  passedElements: number;
  failedElements: number;
  errors: StructuredValidationError[];
  repairedCount: number;
  summary: string;
}

// ── AI Orchestration ──

export interface GenerationPromptContext {
  objectPurpose: string;
  styleLanguage: string;
  materialDescription: string;
  constructionLogic: string;
  physicalDimensions: string;
  lightingContext: string;
  realismModifiers: string;
  topologyConstraints: string;
  suffix: string;
}

export interface AIDesignFeedback {
  originalPrompt: string;
  validationErrors: StructuredValidationError[];
  sceneContext: SceneContext;
  repairAttempts: number;
  designIntent: string;
}

export interface RetryConfig {
  maxAttempts: number;
  autoRepairEnabled: boolean;
  fallbackToRepair: boolean;
  preserveDesignIntent: boolean;
}
