/**
 * Spatial Engine — The Jaza Spatial Brain
 * ========================================
 * Core mathematical engine for understanding 3D space.
 * Computes bounding boxes, overlaps, free zones, distances,
 * and everything the AI needs to know to place objects perfectly.
 */

import type { SceneObject } from '../types/scene';

// ── Types ──

export interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  width: number;
  height: number;
  depth: number;
}

export interface Zone2D {
  id: string;
  label: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  width: number;
  depth: number;
  area: number;
}

export interface DistanceReport {
  fromObjectId: string;
  fromObjectName: string;
  toObjectId: string;
  toObjectName: string;
  centerDistance: number;
  edgeDistance: number;
  direction: string; // e.g. "north", "northeast"
}

export interface SpatialReport {
  totalSceneObjects: number;
  terrainBoundingBox: BoundingBox | null;
  terrainArea: number;
  terrainFootprintPoints: [number, number][];
  occupiedObjects: { id: string; name: string; type: string; bbox: BoundingBox }[];
  occupiedArea: number;
  freeZones: Zone2D[];
  distances: DistanceReport[];
  warnings: string[];
}

// ── Bounding Box Calculations ──

/**
 * Compute exact world-space bounding box for any scene object,
 * taking into account position, rotation, scale, and dimensions.
 */
export function computeBoundingBox(obj: SceneObject): BoundingBox {
  const [px, py, pz] = obj.position;
  const [, ry] = obj.rotation;
  const [sx, sy, sz] = obj.scale;

  const halfW = (obj.dimensions.width * sx) / 2;
  const halfH = (obj.dimensions.height * sy) / 2;
  const halfD = (obj.dimensions.depth * sz) / 2;

  // For Y-axis rotation, we need to account for it
  const cosR = Math.cos(ry);
  const sinR = Math.sin(ry);

  // Corners of the unrotated box
  const corners = [
    [ halfW,  halfD],
    [ halfW, -halfD],
    [-halfW,  halfD],
    [-halfW, -halfD],
  ];

  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const [cx, cz] of corners) {
    // Rotate around Y axis
    const rx_corner = cx * cosR - cz * sinR;
    const rz_corner = cx * sinR + cz * cosR;
    // Add to position
    const wx = px + rx_corner;
    const wz = pz + rz_corner;
    minX = Math.min(minX, wx);
    maxX = Math.max(maxX, wx);
    minZ = Math.min(minZ, wz);
    maxZ = Math.max(maxZ, wz);
  }

  const minY = py - halfH;
  const maxY = py + halfH;

  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    centerX: px,
    centerY: py,
    centerZ: pz,
    width: maxX - minX,
    height: maxY - minY,
    depth: maxZ - minZ,
  };
}

/**
 * Compute bounding box from a terrain footprint (polygon).
 * More accurate than dimensions for custom-shaped land.
 */
export function computeFootprintBoundingBox(
  footprint: [number, number][],
  position: [number, number, number]
): BoundingBox {
  const [px, py, pz] = position;
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const [fx, fz] of footprint) {
    const wx = px + fx;
    const wz = pz + fz;
    minX = Math.min(minX, wx);
    maxX = Math.max(maxX, wx);
    minZ = Math.min(minZ, wz);
    maxZ = Math.max(maxZ, wz);
  }

  return {
    minX, maxX,
    minY: py,
    maxY: py,
    minZ, maxZ,
    centerX: (minX + maxX) / 2,
    centerY: py,
    centerZ: (minZ + maxZ) / 2,
    width: maxX - minX,
    height: 0,
    depth: maxZ - minZ,
  };
}

// ── Overlap Detection ──

/**
 * Check if two bounding boxes overlap on the XZ plane (2D overlap).
 * We only care about ground-level overlap for placement logic.
 */
export function boxesOverlap2D(a: BoundingBox, b: BoundingBox, margin: number = 0): boolean {
  return !(
    a.maxX + margin < b.minX ||
    a.minX - margin > b.maxX ||
    a.maxZ + margin < b.minZ ||
    a.minZ - margin > b.maxZ
  );
}

/**
 * Check if a proposed new object overlaps with any existing object.
 */
export function findOverlaps(
  proposed: { position: [number, number, number]; dimensions: { width: number; height: number; depth: number }; rotation: [number, number, number]; scale: [number, number, number] },
  existingObjects: SceneObject[],
  margin: number = 0.5
): SceneObject[] {
  const tempObj: SceneObject = {
    id: 'temp',
    name: 'proposed',
    type: 'building',
    position: proposed.position,
    rotation: proposed.rotation,
    scale: proposed.scale,
    dimensions: proposed.dimensions,
    material: { name: '', color: '' },
    visible: true,
  };
  const proposedBbox = computeBoundingBox(tempObj);

  return existingObjects.filter((obj) => {
    if (obj.type === 'terrain' || !obj.visible) return false;
    const bbox = computeBoundingBox(obj);
    return boxesOverlap2D(proposedBbox, bbox, margin);
  });
}

// ── Terrain Containment ──

/**
 * Check if a point is inside a 2D polygon (terrain footprint).
 * Uses ray-casting algorithm.
 */
export function pointInPolygon(px: number, pz: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if (((zi > pz) !== (zj > pz)) &&
        (px < (xj - xi) * (pz - zi) / (zj - zi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Check if an entire box is within the terrain footprint.
 */
export function isBoxInsideTerrain(box: BoundingBox, terrain: SceneObject): boolean {
  if (!terrain.footprint || terrain.footprint.length < 3) {
    // Use rectangular bounds
    const tBbox = computeBoundingBox(terrain);
    return (
      box.minX >= tBbox.minX && box.maxX <= tBbox.maxX &&
      box.minZ >= tBbox.minZ && box.maxZ <= tBbox.maxZ
    );
  }

  const [terrainX, , terrainZ] = terrain.position;
  const worldFootprint = terrain.footprint.map(
    ([x, z]) => [x + terrainX, z + terrainZ] as [number, number]
  );

  // Check all 4 corners of the box
  const corners: [number, number][] = [
    [box.minX, box.minZ],
    [box.maxX, box.minZ],
    [box.maxX, box.maxZ],
    [box.minX, box.maxZ],
  ];

  // Also check center
  corners.push([box.centerX, box.centerZ]);

  for (const [cx, cz] of corners) {
    if (!pointInPolygon(cx, cz, worldFootprint)) {
      return false;
    }
  }
  return true;
}

export function computeSceneBounds(objects: SceneObject[]): BoundingBox | null {
  const visible = objects.filter((obj) => obj.visible);
  if (visible.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const obj of visible) {
    const bbox = obj.type === 'terrain' && obj.footprint && obj.footprint.length >= 3
      ? computeFootprintBoundingBox(obj.footprint, obj.position)
      : computeBoundingBox(obj);
    minX = Math.min(minX, bbox.minX);
    maxX = Math.max(maxX, bbox.maxX);
    minY = Math.min(minY, bbox.minY);
    maxY = Math.max(maxY, bbox.maxY);
    minZ = Math.min(minZ, bbox.minZ);
    maxZ = Math.max(maxZ, bbox.maxZ);
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    centerZ: (minZ + maxZ) / 2,
    width: maxX - minX,
    height: maxY - minY,
    depth: maxZ - minZ,
  };
}

// ── Free Zone Calculator ──

/**
 * Calculate "free zones" — rectangular areas inside the terrain
 * that don't overlap with any existing object.
 * Subdivides the terrain into a grid and finds contiguous free cells.
 */
export function calculateFreeZones(
  terrain: SceneObject,
  objects: SceneObject[],
  minZoneSize: number = 2.0
): Zone2D[] {
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  const occupied = objects
    .filter((o) => o.type !== 'terrain' && o.visible)
    .map((o) => computeBoundingBox(o));

  // Grid resolution — adaptive based on terrain size
  const area = tBbox.width * tBbox.depth;
  const gridSize = area > 400 ? 1.5 : area > 100 ? 1.0 : 0.5; // Adaptive resolution
  const cols = Math.ceil(tBbox.width / gridSize);
  const rows = Math.ceil(tBbox.depth / gridSize);

  const grid: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(true));

  // Mark occupied cells
  for (const bbox of occupied) {
    const startCol = Math.max(0, Math.floor((bbox.minX - tBbox.minX) / gridSize));
    const endCol = Math.min(cols - 1, Math.ceil((bbox.maxX - tBbox.minX) / gridSize));
    const startRow = Math.max(0, Math.floor((bbox.minZ - tBbox.minZ) / gridSize));
    const endRow = Math.min(rows - 1, Math.ceil((bbox.maxZ - tBbox.minZ) / gridSize));

    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        if (r >= 0 && r < rows && c >= 0 && c < cols) {
          grid[r][c] = false;
        }
      }
    }
  }

  // Find contiguous free zones using simple flood-fill
  const visited: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
  const zones: Zone2D[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!grid[r][c] || visited[r][c]) continue;

      // Flood fill from here
      const cells: { c: number; r: number }[] = [];
      const stack = [{ c, r }];
      visited[r][c] = true;

      while (stack.length > 0) {
        const cell = stack.pop()!;
        cells.push(cell);
        const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
        for (const [dc, dr] of dirs) {
          const nc = cell.c + dc;
          const nr = cell.r + dr;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] && !visited[nr][nc]) {
            visited[nr][nc] = true;
            stack.push({ c: nc, r: nr });
          }
        }
      }

      // Convert cells to world-space rectangle
      const minC = Math.min(...cells.map((cell) => cell.c));
      const maxC = Math.max(...cells.map((cell) => cell.c));
      const minR = Math.min(...cells.map((cell) => cell.r));
      const maxR = Math.max(...cells.map((cell) => cell.r));

      const xMin = tBbox.minX + minC * gridSize;
      const xMax = tBbox.minX + (maxC + 1) * gridSize;
      const zMin = tBbox.minZ + minR * gridSize;
      const zMax = tBbox.minZ + (maxR + 1) * gridSize;
      const width = xMax - xMin;
      const depth = zMax - zMin;
      const area = width * depth;

      if (width >= minZoneSize && depth >= minZoneSize) {
        zones.push({
          id: `zone-${zones.length}`,
          label: describeZone(xMin, xMax, zMin, zMax, terrain),
          xMin, xMax, zMin, zMax, width, depth, area,
        });
      }
    }
  }

  // Sort by area descending
  return zones.sort((a, b) => b.area - a.area);
}

function describeZone(xMin: number, xMax: number, zMin: number, zMax: number, terrain: SceneObject): string {
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  const cx = (xMin + xMax) / 2;
  const cz = (zMin + zMax) / 2;
  const tcx = tBbox.centerX;
  const tcz = tBbox.centerZ;

  const dx = cx - tcx;
  const dz = cz - tcz;

  let dir = '';
  if (Math.abs(dz) > Math.abs(dx)) {
    dir = dz > 0 ? 'south' : 'north';
  } else {
    dir = dx > 0 ? 'east' : 'west';
  }

  const width = Math.round(xMax - xMin);
  const depth = Math.round(zMax - zMin);
  return `${dir} area (${width}x${depth}m)`;
}

// ── Distance Calculations ──

export function directionBetween(fromX: number, fromZ: number, toX: number, toZ: number): string {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const angle = Math.atan2(dz, dx) * (180 / Math.PI);

  if (angle >= -22.5 && angle < 22.5) return 'east';
  if (angle >= 22.5 && angle < 67.5) return 'northeast';
  if (angle >= 67.5 && angle < 112.5) return 'north';
  if (angle >= 112.5 && angle < 157.5) return 'northwest';
  if (angle >= 157.5 || angle < -157.5) return 'west';
  if (angle >= -157.5 && angle < -112.5) return 'southwest';
  if (angle >= -112.5 && angle < -67.5) return 'south';
  return 'southeast';
}

export function computeDistances(objects: SceneObject[]): DistanceReport[] {
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);
  const reports: DistanceReport[] = [];

  for (let i = 0; i < nonTerrain.length; i++) {
    for (let j = i + 1; j < nonTerrain.length; j++) {
      const a = nonTerrain[i];
      const b = nonTerrain[j];
      const bboxA = computeBoundingBox(a);
      const bboxB = computeBoundingBox(b);

      const centerDist = Math.sqrt(
        Math.pow(bboxA.centerX - bboxB.centerX, 2) +
        Math.pow(bboxA.centerZ - bboxB.centerZ, 2)
      );

      // Edge distance: distance between closest edges
      const dx = Math.max(0, Math.max(bboxA.minX - bboxB.maxX, bboxB.minX - bboxA.maxX));
      const dz = Math.max(0, Math.max(bboxA.minZ - bboxB.maxZ, bboxB.minZ - bboxA.maxZ));
      const edgeDist = Math.sqrt(dx * dx + dz * dz);

      reports.push({
        fromObjectId: a.id,
        fromObjectName: a.name,
        toObjectId: b.id,
        toObjectName: b.name,
        centerDistance: Math.round(centerDist * 10) / 10,
        edgeDistance: Math.round(edgeDist * 10) / 10,
        direction: directionBetween(bboxA.centerX, bboxA.centerZ, bboxB.centerX, bboxB.centerZ),
      });
    }
  }

  return reports.sort((a, b) => a.centerDistance - b.centerDistance);
}

// ── Master Spatial Report ──

export function generateSpatialReport(sceneObjects: SceneObject[]): SpatialReport {
  const terrain = sceneObjects.find((o) => o.type === 'terrain');
  const nonTerrain = sceneObjects.filter((o) => o.type !== 'terrain' && o.visible);

  const warnings: string[] = [];

  // Terrain bounding box
  let terrainBoundingBox: BoundingBox | null = null;
  let terrainArea = 0;
  let terrainFootprintPoints: [number, number][] = [];

  if (terrain) {
    if (terrain.footprint && terrain.footprint.length >= 3) {
      terrainBoundingBox = computeFootprintBoundingBox(terrain.footprint, terrain.position);
      terrainFootprintPoints = terrain.footprint;
      terrainArea = computePolygonArea(terrain.footprint);
    } else {
      terrainBoundingBox = computeBoundingBox(terrain);
      terrainArea = terrain.dimensions.width * terrain.dimensions.depth;
      terrainFootprintPoints = [
        [-terrain.dimensions.width / 2, -terrain.dimensions.depth / 2],
        [terrain.dimensions.width / 2, -terrain.dimensions.depth / 2],
        [terrain.dimensions.width / 2, terrain.dimensions.depth / 2],
        [-terrain.dimensions.width / 2, terrain.dimensions.depth / 2],
      ];
    }
  }

  // Occupied objects with their bounding boxes
  const occupiedObjects = nonTerrain.map((obj) => {
    const bbox = computeBoundingBox(obj);
    return { id: obj.id, name: obj.name, type: obj.type, bbox };
  });

  // Check for existing overlaps (warnings)
  for (let i = 0; i < occupiedObjects.length; i++) {
    for (let j = i + 1; j < occupiedObjects.length; j++) {
      const a = occupiedObjects[i].bbox;
      const b = occupiedObjects[j].bbox;
      if (boxesOverlap2D(a, b, 0)) {
        warnings.push(
          `OVERLAP: "${occupiedObjects[i].name}" overlaps with "${occupiedObjects[j].name}"`
        );
      }
    }
  }

  // Occupied area (approximate, using sum of bbox areas)
  const occupiedArea = occupiedObjects.reduce((sum, o) => sum + o.bbox.width * o.bbox.depth, 0);

  // Free zones
  const freeZones = terrain ? calculateFreeZones(terrain, nonTerrain) : [];

  // Distances between all objects
  const distances = terrain ? computeDistances(sceneObjects) : [];

  return {
    totalSceneObjects: sceneObjects.length,
    terrainBoundingBox,
    terrainArea: Math.round(terrainArea * 10) / 10,
    terrainFootprintPoints,
    occupiedObjects,
    occupiedArea: Math.round(occupiedArea * 10) / 10,
    freeZones,
    distances,
    warnings,
  };
}

function computePolygonArea(footprint: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < footprint.length; i++) {
    const j = (i + 1) % footprint.length;
    area += footprint[i][0] * footprint[j][1];
    area -= footprint[j][0] * footprint[i][1];
  }
  return Math.abs(area) / 2;
}

// ── Placement Validator ──

export interface PlacementCheck {
  valid: boolean;
  overlaps: { id: string; name: string }[];
  outsideTerrain: boolean;
  warnings: string[];
  suggestedPosition?: [number, number, number];
}

/**
 * Validate a proposed placement against the entire scene.
 */
export function validatePlacement(
  proposed: {
    position: [number, number, number];
    dimensions: { width: number; height: number; depth: number };
    rotation: [number, number, number];
    scale: [number, number, number];
  },
  sceneObjects: SceneObject[],
  minMargin: number = 0.5
): PlacementCheck {
  const terrain = sceneObjects.find((o) => o.type === 'terrain');
  const existing = sceneObjects.filter((o) => o.type !== 'terrain' && o.visible);

  const tempObj: SceneObject = {
    id: 'temp',
    name: 'proposed',
    type: 'building',
    position: proposed.position,
    rotation: proposed.rotation,
    scale: proposed.scale,
    dimensions: proposed.dimensions,
    material: { name: '', color: '' },
    visible: true,
  };

  const bbox = computeBoundingBox(tempObj);
  const warnings: string[] = [];

  // Check overlap with existing objects
  const overlaps = existing.filter((obj) => {
    const otherBbox = computeBoundingBox(obj);
    return boxesOverlap2D(bbox, otherBbox, minMargin);
  });

  if (overlaps.length > 0) {
    warnings.push(`Overlaps with: ${overlaps.map((o) => `"${o.name}"`).join(', ')}`);
  }

  // Check if outside terrain
  let outsideTerrain = false;
  if (terrain) {
    outsideTerrain = !isBoxInsideTerrain(bbox, terrain);
    if (outsideTerrain) {
      warnings.push('Proposed placement is outside the land boundary');
    }
  }

  return {
    valid: overlaps.length === 0 && !outsideTerrain,
    overlaps: overlaps.map((o) => ({ id: o.id, name: o.name })),
    outsideTerrain,
    warnings,
  };
}

// ── Spatial Intelligence Extensions ──

export interface TerrainEdgeDistances {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface NeighborInfo {
  id: string;
  name: string;
  direction: string;
  centerDistance: number;
  edgeDistance: number;
}

export interface DirectionalNeighbors {
  north: NeighborInfo[];
  northeast: NeighborInfo[];
  east: NeighborInfo[];
  southeast: NeighborInfo[];
  south: NeighborInfo[];
  southwest: NeighborInfo[];
  west: NeighborInfo[];
  northwest: NeighborInfo[];
}

export interface ObjectSpatialInfo {
  id: string;
  name: string;
  type: string;
  worldPosition: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  scale: [number, number, number];
  rotationYDegrees: number;
  bbox: BoundingBox;
  clearanceDistances: Record<string, number>;
  nearestNeighbors: NeighborInfo[];
  directionalNeighbors: DirectionalNeighbors;
  influenceRadius: number;
  distanceToTerrainEdges: TerrainEdgeDistances | null;
  isRealisticScale: boolean;
}

export interface FreeZoneInfo extends Zone2D {
  dominantAxis: 'horizontal' | 'vertical' | 'square';
  suggestedUsage: string;
  accessibilityScore: number;
  opennessScore: number;
  distanceToNearestObject: number;
  distanceToTerrainEdge: number;
  isFocalZone: boolean;
  isDeadZone: boolean;
}

export interface FocalZone {
  x: number;
  z: number;
  radius: number;
  reason: string;
  priority: number;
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
  balanceScore: number;
  recommendation: string;
}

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

// ── Terrain Intelligence ──

export function computeTerrainCentroid(footprint: [number, number][]): [number, number] {
  let x = 0, z = 0;
  const n = footprint.length;
  for (const [px, pz] of footprint) {
    x += px;
    z += pz;
  }
  return [x / n, z / n];
}

export function computeDistanceToTerrainEdges(
  objBbox: BoundingBox,
  terrain: SceneObject
): TerrainEdgeDistances {
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  return {
    north: Math.round((tBbox.maxZ - objBbox.maxZ) * 100) / 100,
    south: Math.round((objBbox.minZ - tBbox.minZ) * 100) / 100,
    east: Math.round((tBbox.maxX - objBbox.maxX) * 100) / 100,
    west: Math.round((objBbox.minX - tBbox.minX) * 100) / 100,
  };
}

export function computeTerrainSlopeReadiness(): 'flat' | 'gently-sloped' | 'moderate' | 'steep' | 'unknown' {
  // Abstract: until terrain elevation data is available, assume flat
  return 'flat';
}

// ── Object Intelligence ──

export function computeNearestNeighbors(
  obj: SceneObject,
  allObjects: SceneObject[],
  count: number = 3
): NeighborInfo[] {
  const fromBbox = computeBoundingBox(obj);
  const others = allObjects.filter((o) => o.id !== obj.id && o.type !== 'terrain' && o.visible);

  const neighbors: NeighborInfo[] = others.map((o) => {
    const toBbox = computeBoundingBox(o);
    const centerDist = Math.sqrt(
      Math.pow(fromBbox.centerX - toBbox.centerX, 2) +
      Math.pow(fromBbox.centerZ - toBbox.centerZ, 2)
    );
    const dx = Math.max(0, Math.max(fromBbox.minX - toBbox.maxX, toBbox.minX - fromBbox.maxX));
    const dz = Math.max(0, Math.max(fromBbox.minZ - toBbox.maxZ, toBbox.minZ - fromBbox.maxZ));
    const edgeDist = Math.sqrt(dx * dx + dz * dz);
    return {
      id: o.id,
      name: o.name,
      direction: directionBetween(fromBbox.centerX, fromBbox.centerZ, toBbox.centerX, toBbox.centerZ),
      centerDistance: Math.round(centerDist * 10) / 10,
      edgeDistance: Math.round(edgeDist * 10) / 10,
    };
  });

  return neighbors.sort((a, b) => a.centerDistance - b.centerDistance).slice(0, count);
}

export function computeDirectionalNeighbors(
  obj: SceneObject,
  allObjects: SceneObject[]
): DirectionalNeighbors {
  const neighbors = computeNearestNeighbors(obj, allObjects, 20);
  const dirs: DirectionalNeighbors = {
    north: [], northeast: [], east: [], southeast: [],
    south: [], southwest: [], west: [], northwest: [],
  };
  for (const n of neighbors) {
    const key = n.direction as keyof DirectionalNeighbors;
    if (dirs[key]) dirs[key].push(n);
  }
  return dirs;
}

export function computeObjectInfluenceRadius(obj: SceneObject): number {
  const [sx, , sz] = obj.scale;
  const w = obj.dimensions.width * sx;
  const d = obj.dimensions.depth * sz;
  // Influence = half-diagonal + margin for visual dominance
  return Math.sqrt(w * w + d * d) / 2 + 1.5;
}

export function computeClearanceDistances(
  obj: SceneObject,
  otherObjects: SceneObject[]
): Record<string, number> {
  const fromBbox = computeBoundingBox(obj);
  const result: Record<string, number> = {};
  for (const o of otherObjects) {
    if (o.id === obj.id || o.type === 'terrain' || !o.visible) continue;
    const toBbox = computeBoundingBox(o);
    const dx = Math.max(0, Math.max(fromBbox.minX - toBbox.maxX, toBbox.minX - fromBbox.maxX));
    const dz = Math.max(0, Math.max(fromBbox.minZ - toBbox.maxZ, toBbox.minZ - fromBbox.maxZ));
    result[o.id] = Math.round(Math.sqrt(dx * dx + dz * dz) * 100) / 100;
  }
  return result;
}

export function isRealisticScale(obj: SceneObject): boolean {
  const [sx, sy, sz] = obj.scale;
  const type = obj.type.toLowerCase();
  const name = obj.name.toLowerCase();

  // General sanity bounds
  if (sx < 0.1 || sy < 0.1 || sz < 0.1) return false;
  if (sx > 50 || sy > 50 || sz > 50) return false;

  const h = obj.dimensions.height * sy;
  const w = obj.dimensions.width * sx;

  // Type-specific realism checks
  if (type === 'human-scale') {
    return h >= 1.5 && h <= 2.2 && w >= 0.3 && w <= 1.0;
  }
  if (name.includes('tree') || name.includes('palm')) {
    return h >= 2 && h <= 25 && w >= 1 && w <= 10;
  }
  if (name.includes('shrub') || name.includes('bush') || name.includes('hedge')) {
    return h >= 0.3 && h <= 4 && w >= 0.3 && w <= 4;
  }
  if (name.includes('fence')) {
    // Check height (reasonable fence height) and depth (thickness, not length)
    const d = obj.dimensions.depth * sz;
    return h >= 0.5 && h <= 3 && d >= 0.05 && d <= 0.5;
  }
  if (name.includes('path') || name.includes('walkway')) {
    return h >= 0.01 && h <= 0.3 && w >= 0.5 && w <= 6;
  }
  if (name.includes('house') || name.includes('building') || name.includes('villa')) {
    return h >= 2.5 && h <= 100 && w >= 3 && w <= 100;
  }

  return true;
}

// ── Free-Zone Intelligence ──

export function computeZoneDominantAxis(zone: Zone2D): 'horizontal' | 'vertical' | 'square' {
  const ratio = zone.width / Math.max(zone.depth, 0.001);
  if (ratio > 1.5) return 'horizontal';
  if (ratio < 0.67) return 'vertical';
  return 'square';
}

export function calculateAccessibilityScore(
  zone: Zone2D,
  objects: SceneObject[],
  terrain: SceneObject
): number {
  const terrainBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  const cx = (zone.xMin + zone.xMax) / 2;
  const cz = (zone.zMin + zone.zMax) / 2;

  // Distance to nearest object (closer = more accessible for grouping)
  let nearestObjDist = Infinity;
  for (const o of objects) {
    if (o.type === 'terrain' || !o.visible) continue;
    const bbox = computeBoundingBox(o);
    const dist = Math.sqrt(Math.pow(cx - bbox.centerX, 2) + Math.pow(cz - bbox.centerZ, 2));
    if (dist < nearestObjDist) nearestObjDist = dist;
  }
  if (nearestObjDist === Infinity) nearestObjDist = 0;

  // Distance to nearest terrain edge (larger = more centered = more accessible)
  const edgeDist = Math.min(
    cx - terrainBbox.minX,
    terrainBbox.maxX - cx,
    cz - terrainBbox.minZ,
    terrainBbox.maxZ - cz
  );

  // Score: blend of centrality and object proximity
  const maxDim = Math.max(terrainBbox.width, terrainBbox.depth);
  const centrality = Math.min(1, edgeDist / (maxDim * 0.25 + 0.001));
  const proximity = Math.min(1, nearestObjDist / (maxDim * 0.3 + 0.001));
  return Math.round((centrality * 0.6 + (1 - proximity) * 0.4) * 100) / 100;
}

export function calculateOpennessScore(
  zone: Zone2D,
  objects: SceneObject[]
): number {
  const cx = (zone.xMin + zone.xMax) / 2;
  const cz = (zone.zMin + zone.zMax) / 2;

  // Sum of inverse distances to nearby objects = enclosure
  let enclosure = 0;
  for (const o of objects) {
    if (o.type === 'terrain' || !o.visible) continue;
    const bbox = computeBoundingBox(o);
    const dist = Math.sqrt(Math.pow(cx - bbox.centerX, 2) + Math.pow(cz - bbox.centerZ, 2));
    if (dist < 10) {
      enclosure += 1 / Math.max(dist, 0.5);
    }
  }

  // Higher score = more open (less enclosure)
  return Math.round(Math.max(0, Math.min(1, 1 - enclosure / 5)) * 100) / 100;
}

export function suggestZoneUseAdvanced(zone: FreeZoneInfo): string {
  const area = zone.area;
  const axis = zone.dominantAxis;
  const accessibility = zone.accessibilityScore;
  const openness = zone.opennessScore;

  if (area < 4) {
    if (openness > 0.7) return 'solar lamp post or small sculpture';
    return 'small flower bed or stepping stone cluster';
  }
  if (area < 10) {
    if (axis === 'horizontal') return 'narrow garden bed or hedge divider';
    return 'shrub cluster or ornamental planter';
  }
  if (area < 25) {
    if (accessibility > 0.7) return 'central fountain or seating nook';
    return 'garden bed with mixed perennials or small patio';
  }
  if (area < 50) {
    if (axis === 'horizontal') return 'stone pathway or driveway strip';
    if (openness > 0.6) return 'courtyard seating area or fire pit';
    return 'medium garden with layered planting';
  }
  if (area < 100) {
    if (accessibility > 0.6 && openness > 0.5) return 'swimming pool or large terrace';
    return 'lawn area with tree anchors or driveway';
  }
  if (accessibility > 0.5 && openness > 0.4) {
    return 'major landscape feature: pool, pavilion, or event lawn';
  }
  return 'large mixed-use zone: garden, patio, or recreational area';
}

// ── Composition Analysis ──

export function calculateFocalZones(
  terrain: SceneObject,
  objects: SceneObject[]
): FocalZone[] {
  const zones: FocalZone[] = [];
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  // Terrain center is always a focal zone
  zones.push({
    x: tBbox.centerX,
    z: tBbox.centerZ,
    radius: Math.min(tBbox.width, tBbox.depth) * 0.15,
    reason: 'Terrain centroid — natural visual anchor',
    priority: 1,
  });

  // Large objects become focal points
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);
  for (const o of nonTerrain) {
    const bbox = computeBoundingBox(o);
    const footprint = bbox.width * bbox.depth;
    if (footprint > 20) {
      zones.push({
        x: bbox.centerX,
        z: bbox.centerZ,
        radius: Math.sqrt(footprint) / 2,
        reason: `Large object "${o.name}" dominates this zone`,
        priority: footprint > 100 ? 2 : 3,
      });
    }
  }

  return zones.sort((a, b) => a.priority - b.priority);
}

export function calculateDeadZones(
  terrain: SceneObject,
  freeZones: Zone2D[]
): DeadZone[] {
  const dead: DeadZone[] = [];
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  for (const zone of freeZones) {
    const cx = (zone.xMin + zone.xMax) / 2;
    const cz = (zone.zMin + zone.zMax) / 2;
    const edgeDist = Math.min(
      cx - tBbox.minX,
      tBbox.maxX - cx,
      cz - tBbox.minZ,
      tBbox.maxZ - cz
    );
    const maxDim = Math.max(tBbox.width, tBbox.depth);

    // Far from edges and large = underutilized
    if (edgeDist > maxDim * 0.25 && zone.area > 10) {
      dead.push({
        x: cx,
        z: cz,
        width: zone.width,
        depth: zone.depth,
        reason: `Underutilized interior space (${Math.round(zone.area)}m²)`,
      });
    }
  }

  return dead;
}

export function calculateCirculationCorridors(
  terrain: SceneObject,
  objects: SceneObject[],
  minWidth: number = 1.2
): CirculationCorridor[] {
  const corridors: CirculationCorridor[] = [];
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);

  for (let i = 0; i < nonTerrain.length; i++) {
    for (let j = i + 1; j < nonTerrain.length; j++) {
      const a = nonTerrain[i];
      const b = nonTerrain[j];
      const bboxA = computeBoundingBox(a);
      const bboxB = computeBoundingBox(b);

      // Only connect objects within reasonable distance
      const centerDist = Math.sqrt(
        Math.pow(bboxA.centerX - bboxB.centerX, 2) +
        Math.pow(bboxA.centerZ - bboxB.centerZ, 2)
      );
      if (centerDist > 30) continue;

      // Check if direct line is blocked by other objects
      const midX = (bboxA.centerX + bboxB.centerX) / 2;
      const midZ = (bboxA.centerZ + bboxB.centerZ) / 2;
      const corridorBbox: BoundingBox = {
        minX: Math.min(bboxA.centerX, bboxB.centerX) - minWidth / 2,
        maxX: Math.max(bboxA.centerX, bboxB.centerX) + minWidth / 2,
        minY: 0,
        maxY: 0,
        minZ: Math.min(bboxA.centerZ, bboxB.centerZ) - minWidth / 2,
        maxZ: Math.max(bboxA.centerZ, bboxB.centerZ) + minWidth / 2,
        centerX: midX,
        centerY: 0,
        centerZ: midZ,
        width: Math.abs(bboxB.centerX - bboxA.centerX) + minWidth,
        height: 0,
        depth: Math.abs(bboxB.centerZ - bboxA.centerZ) + minWidth,
      };

      let blocked = false;
      for (const o of nonTerrain) {
        if (o.id === a.id || o.id === b.id) continue;
        const oBbox = computeBoundingBox(o);
        if (boxesOverlap2D(corridorBbox, oBbox, 0.3)) {
          blocked = true;
          break;
        }
      }

      // Verify inside terrain
      if (!isBoxInsideTerrain(corridorBbox, terrain)) {
        blocked = true;
      }

      corridors.push({
        fromObjectId: a.id,
        toObjectId: b.id,
        fromX: bboxA.centerX,
        fromZ: bboxA.centerZ,
        toX: bboxB.centerX,
        toZ: bboxB.centerZ,
        width: minWidth,
        clearance: centerDist,
        isBlocked: blocked,
      });
    }
  }

  return corridors.sort((a, b) => a.clearance - b.clearance);
}

export function clusterObjects(
  objects: SceneObject[],
  maxDistance: number = 8
): ObjectCluster[] {
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);
  const visited = new Set<string>();
  const clusters: ObjectCluster[] = [];

  for (const seed of nonTerrain) {
    if (visited.has(seed.id)) continue;
    const clusterIds: string[] = [];
    const queue = [seed];
    visited.add(seed.id);

    while (queue.length > 0) {
      const current = queue.pop()!;
      clusterIds.push(current.id);
      const currentBbox = computeBoundingBox(current);

      for (const other of nonTerrain) {
        if (visited.has(other.id)) continue;
        const otherBbox = computeBoundingBox(other);
        const dist = Math.sqrt(
          Math.pow(currentBbox.centerX - otherBbox.centerX, 2) +
          Math.pow(currentBbox.centerZ - otherBbox.centerZ, 2)
        );
        if (dist <= maxDistance) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    if (clusterIds.length >= 2) {
      let sumX = 0, sumZ = 0;
      const typeCounts: Record<string, number> = {};
      for (const id of clusterIds) {
        const o = nonTerrain.find((obj) => obj.id === id)!;
        const bbox = computeBoundingBox(o);
        sumX += bbox.centerX;
        sumZ += bbox.centerZ;
        typeCounts[o.type] = (typeCounts[o.type] || 0) + 1;
      }
      const centerX = sumX / clusterIds.length;
      const centerZ = sumZ / clusterIds.length;

      // Dominant type
      let dominantType = '';
      let maxCount = 0;
      for (const [t, c] of Object.entries(typeCounts)) {
        if (c > maxCount) {
          maxCount = c;
          dominantType = t;
        }
      }

      // Radius = max distance from center
      let radius = 0;
      for (const id of clusterIds) {
        const o = nonTerrain.find((obj) => obj.id === id)!;
        const bbox = computeBoundingBox(o);
        const d = Math.sqrt(Math.pow(bbox.centerX - centerX, 2) + Math.pow(bbox.centerZ - centerZ, 2));
        if (d > radius) radius = d;
      }

      clusters.push({
        ids: clusterIds,
        centerX: Math.round(centerX * 100) / 100,
        centerZ: Math.round(centerZ * 100) / 100,
        radius: Math.round(radius * 100) / 100,
        objectCount: clusterIds.length,
        dominantType,
      });
    }
  }

  return clusters.sort((a, b) => b.objectCount - a.objectCount);
}

export function estimateVisualBalance(
  objects: SceneObject[],
  terrain: SceneObject
): VisualBalance {
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  const tcx = tBbox.centerX;
  const tcz = tBbox.centerZ;

  let leftWeight = 0, rightWeight = 0, topWeight = 0, bottomWeight = 0;

  for (const o of objects) {
    if (o.type === 'terrain' || !o.visible) continue;
    const bbox = computeBoundingBox(o);
    const area = bbox.width * bbox.depth;
    const dx = bbox.centerX - tcx;
    const dz = bbox.centerZ - tcz;

    if (dx < 0) leftWeight += area;
    else rightWeight += area;
    if (dz < 0) topWeight += area; // North (negative Z in some systems, but here we treat negative as "top"/north)
    else bottomWeight += area;
  }

  const total = leftWeight + rightWeight + topWeight + bottomWeight || 1;
  const hBalance = Math.abs(leftWeight - rightWeight) / total;
  const vBalance = Math.abs(topWeight - bottomWeight) / total;
  const score = Math.round((hBalance + vBalance) / 2 * 100) / 100;

  let recommendation = 'Well balanced';
  if (score > 0.3) {
    if (leftWeight > rightWeight * 1.5) recommendation = 'Consider anchoring the east side with a feature element';
    else if (rightWeight > leftWeight * 1.5) recommendation = 'Consider anchoring the west side with a feature element';
    else if (topWeight > bottomWeight * 1.5) recommendation = 'Consider anchoring the south side with a feature element';
    else if (bottomWeight > topWeight * 1.5) recommendation = 'Consider anchoring the north side with a feature element';
    else recommendation = 'Slight imbalance — introduce subtle counterweight';
  }

  return {
    leftWeight: Math.round(leftWeight * 10) / 10,
    rightWeight: Math.round(rightWeight * 10) / 10,
    topWeight: Math.round(topWeight * 10) / 10,
    bottomWeight: Math.round(bottomWeight * 10) / 10,
    balanceScore: score,
    recommendation,
  };
}

// ── Validation Detectors ──

export function detectCrampedLayouts(
  objects: SceneObject[],
  minClearance: number = 1.0
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);

  for (let i = 0; i < nonTerrain.length; i++) {
    for (let j = i + 1; j < nonTerrain.length; j++) {
      const a = nonTerrain[i];
      const b = nonTerrain[j];
      const bboxA = computeBoundingBox(a);
      const bboxB = computeBoundingBox(b);
      const dx = Math.max(0, Math.max(bboxA.minX - bboxB.maxX, bboxB.minX - bboxA.maxX));
      const dz = Math.max(0, Math.max(bboxA.minZ - bboxB.maxZ, bboxB.minZ - bboxA.maxZ));
      const edgeDist = Math.sqrt(dx * dx + dz * dz);

      if (edgeDist < minClearance && edgeDist > 0) {
        warnings.push({
          type: 'cramped-layout',
          severity: 'warning',
          message: `"${a.name}" and "${b.name}" are only ${edgeDist.toFixed(1)}m apart (minimum ${minClearance}m recommended)`,
          objectIds: [a.id, b.id],
          suggestedFix: `Increase spacing to at least ${minClearance}m or reposition one element`,
        });
      }
    }
  }

  return warnings;
}

export function detectBlockedCirculation(
  terrain: SceneObject,
  objects: SceneObject[],
  minPathWidth: number = 1.2
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  const corridors = calculateCirculationCorridors(terrain, objects, minPathWidth);
  const blocked = corridors.filter((c) => c.isBlocked);

  for (const c of blocked) {
    warnings.push({
      type: 'blocked-circulation',
      severity: 'warning',
      message: `Circulation between "${c.fromObjectId}" and "${c.toObjectId}" is blocked (path width ${minPathWidth}m)`,
      objectIds: [c.fromObjectId, c.toObjectId],
      suggestedFix: 'Reposition blocking objects or create a dedicated pathway',
    });
  }

  return warnings;
}

export function detectUnrealisticScaling(objects: SceneObject[]): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  for (const o of objects) {
    if (o.type === 'terrain' || !o.visible) continue;
    if (!isRealisticScale(o)) {
      warnings.push({
        type: 'unrealistic-scale',
        severity: 'warning',
        message: `"${o.name}" has unrealistic scale [${o.scale.join(', ')}] or dimensions`,
        objectIds: [o.id],
        suggestedFix: 'Review object scale against real-world reference (human = 1.75m)',
      });
    }
  }
  return warnings;
}

export function detectEdgeViolations(
  terrain: SceneObject,
  objects: SceneObject[],
  setback: number = 0.5
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeFootprintBoundingBox(terrain.footprint, terrain.position)
    : computeBoundingBox(terrain);

  for (const o of objects) {
    if (o.type === 'terrain' || !o.visible) continue;
    const bbox = computeBoundingBox(o);
    const distN = tBbox.maxZ - bbox.maxZ;
    const distS = bbox.minZ - tBbox.minZ;
    const distE = tBbox.maxX - bbox.maxX;
    const distW = bbox.minX - tBbox.minX;

    if (distN < setback || distS < setback || distE < setback || distW < setback) {
      const violations: string[] = [];
      if (distN < setback) violations.push(`north: ${distN.toFixed(1)}m`);
      if (distS < setback) violations.push(`south: ${distS.toFixed(1)}m`);
      if (distE < setback) violations.push(`east: ${distE.toFixed(1)}m`);
      if (distW < setback) violations.push(`west: ${distW.toFixed(1)}m`);

      warnings.push({
        type: 'edge-violation',
        severity: distN < 0 || distS < 0 || distE < 0 || distW < 0 ? 'critical' : 'warning',
        message: `"${o.name}" violates ${setback}m setback: ${violations.join(', ')}`,
        objectIds: [o.id],
        suggestedFix: `Move object inward by at least ${setback}m from terrain boundary`,
      });
    }
  }

  return warnings;
}

export function computeOccupancyDensity(
  terrainArea: number,
  occupiedArea: number
): 'sparse' | 'moderate' | 'dense' | 'overcrowded' {
  if (terrainArea <= 0) return 'sparse';
  const ratio = occupiedArea / terrainArea;
  if (ratio < 0.15) return 'sparse';
  if (ratio < 0.35) return 'moderate';
  if (ratio < 0.6) return 'dense';
  return 'overcrowded';
}
