/**
 * Validation Pipeline — Autonomous Spatial Repair System
 * ======================================================
 * Validates AI-generated placements, detects failures, auto-repairs invalid
 * layouts, and generates structured feedback for intelligent retry.
 *
 * Rules:
 * - Spatial truth is law. No placement survives without proof.
 * - Repair must preserve design intent (type, rotation, scale).
 * - Position is the primary repair target.
 */

import type { SceneObject } from '../types/scene';
import type {
  StructuredValidationError,
  RepairResult,
  ValidationReport,
} from '../types/spatialIntelligence';
import {
  computeBoundingBox,
  isBoxInsideTerrain,
  validatePlacement,
  findOverlaps,
  calculateFreeZones,
} from './spatialEngine';

const REPAIR_MAX_ATTEMPTS = 40;
const REPAIR_STEP = 0.5; // meters per nudge
const REPAIR_MARGIN = 0.5;

// ── Intentional Grouping Detection ──

/**
 * Detect objects that are meant to be placed close together.
 * Furniture sets, garden combos, and architectural ensembles should NOT
 * be separated by the clearance validator.
 */
function isIntentionalGrouping(nameA: string, nameB: string): boolean {
  const a = nameA.toLowerCase();
  const b = nameB.toLowerCase();

  // Furniture groupings: table + chairs, bench + table
  const furnitureKeywords = ['table', 'chair', 'bench', 'seat', 'stool', 'sofa', 'lounge', 'umbrella', 'shade', 'canopy'];
  const aFurniture = furnitureKeywords.some((k) => a.includes(k));
  const bFurniture = furnitureKeywords.some((k) => b.includes(k));
  if (aFurniture && bFurniture) return true;

  // Garden groupings: flower + shrub, tree + ground cover, fountain + stones
  const gardenKeywords = ['flower', 'shrub', 'bush', 'hedge', 'garden', 'planter', 'pot', 'ground cover', 'mulch', 'stone', 'rock'];
  const aGarden = gardenKeywords.some((k) => a.includes(k));
  const bGarden = gardenKeywords.some((k) => b.includes(k));
  if (aGarden && bGarden) return true;

  // Water feature groupings: fountain + stones, pool + ladder, pond + plants
  const waterKeywords = ['fountain', 'pool', 'pond', 'water', 'cascade', 'falls'];
  const aWater = waterKeywords.some((k) => a.includes(k));
  const bWater = waterKeywords.some((k) => b.includes(k));
  if (aWater && bWater) return true;

  // Path + border elements
  const pathKeywords = ['path', 'walkway', 'driveway', 'paving', 'cobblestone'];
  const borderKeywords = ['border', 'edging', 'flower', 'lamp', 'light', 'lantern'];
  const aPath = pathKeywords.some((k) => a.includes(k));
  const bBorder = borderKeywords.some((k) => b.includes(k));
  const bPath = pathKeywords.some((k) => b.includes(k));
  const aBorder = borderKeywords.some((k) => a.includes(k));
  if ((aPath && bBorder) || (bPath && aBorder)) return true;

  // Fence + adjacent planting
  const fenceKeywords = ['fence', 'railing', 'wall', 'boundary'];
  const plantKeywords = ['hedge', 'shrub', 'flower', 'vine', 'climbing'];
  const aFence = fenceKeywords.some((k) => a.includes(k));
  const bPlant = plantKeywords.some((k) => b.includes(k));
  const bFence = fenceKeywords.some((k) => b.includes(k));
  const aPlant = plantKeywords.some((k) => a.includes(k));
  if ((aFence && bPlant) || (bFence && aPlant)) return true;

  return false;
}

// ── Structured Validation ──

interface ProposedElement {
  id?: string;
  name: string;
  type: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  modelUrl?: string;
  filename?: string;
}

/**
 * Validate a single proposed element against the entire scene with full
 * structured error reporting.
 */
export function validateElement(
  element: ProposedElement,
  sceneObjects: SceneObject[],
  minClearance: number = 0.5
): StructuredValidationError[] {
  const errors: StructuredValidationError[] = [];
  const terrain = sceneObjects.find((o) => o.type === 'terrain');

  // Build temporary SceneObject for bbox computation
  const tempObj: SceneObject = {
    id: element.id || 'temp-proposed',
    name: element.name,
    type: element.type as SceneObject['type'],
    position: element.position,
    rotation: element.rotation,
    scale: element.scale,
    dimensions: element.dimensions,
    material: { name: '', color: '' },
    visible: true,
  };

  const bbox = computeBoundingBox(tempObj);

  // 1. Terrain containment
  if (terrain) {
    const inside = isBoxInsideTerrain(bbox, terrain);
    if (!inside) {
      errors.push({
        elementIndex: -1,
        elementName: element.name,
        type: 'outside-terrain',
        severity: 'critical',
        message: `Placement is outside the terrain boundary`,
        details: { outsideTerrain: true },
        suggestedFix: 'Reposition inside terrain footprint with margin from edges',
      });
    } else {
      // Check setback
      const tBbox = terrain.footprint && terrain.footprint.length >= 3
        ? computeBoundingBox(terrain)
        : computeBoundingBox(terrain);
      const setbacks = {
        north: tBbox.maxZ - bbox.maxZ,
        south: bbox.minZ - tBbox.minZ,
        east: tBbox.maxX - bbox.maxX,
        west: bbox.minX - tBbox.minX,
      };
      const minSetback = Math.min(setbacks.north, setbacks.south, setbacks.east, setbacks.west);
      if (minSetback < REPAIR_MARGIN) {
        errors.push({
          elementIndex: -1,
          elementName: element.name,
          type: 'edge-violation',
          severity: 'warning',
          message: `Object is only ${minSetback.toFixed(1)}m from terrain edge (minimum ${REPAIR_MARGIN}m)`,
          details: {},
          suggestedFix: `Move inward by ${(REPAIR_MARGIN - minSetback + 0.1).toFixed(1)}m`,
        });
      }
    }
  }

  // 2. Overlap detection
  const overlaps = findOverlaps(
    {
      position: element.position,
      dimensions: element.dimensions,
      rotation: element.rotation,
      scale: element.scale,
    },
    sceneObjects,
    minClearance
  );

  if (overlaps.length > 0) {
    // Filter out intentional groupings — furniture sets, garden combos
    const realOverlaps = overlaps.filter((o) => !isIntentionalGrouping(element.name, o.name));
    if (realOverlaps.length > 0) {
      errors.push({
        elementIndex: -1,
        elementName: element.name,
        type: 'overlap',
        severity: 'critical',
        message: `Overlaps with ${realOverlaps.map((o) => `"${o.name}"`).join(', ')}`,
        details: {
          overlaps: realOverlaps.map((o) => ({ id: o.id, name: o.name })),
        },
        suggestedFix: 'Reposition to a free zone or reduce scale',
      });
    }
  }

  // 3. Minimum clearance to all objects (skip for intentional groupings)
  for (const obj of sceneObjects) {
    if (obj.type === 'terrain' || !obj.visible) continue;
    if (isIntentionalGrouping(element.name, obj.name)) continue; // Skip clearance for grouped objects
    const otherBbox = computeBoundingBox(obj);
    const dx = Math.max(0, Math.max(bbox.minX - otherBbox.maxX, otherBbox.minX - bbox.maxX));
    const dz = Math.max(0, Math.max(bbox.minZ - otherBbox.maxZ, otherBbox.minZ - bbox.maxZ));
    const edgeDist = Math.sqrt(dx * dx + dz * dz);

    if (edgeDist < minClearance && edgeDist > 0 && !overlaps.some((o) => o.id === obj.id)) {
      errors.push({
        elementIndex: -1,
        elementName: element.name,
        type: 'minimum-clearance',
        severity: 'warning',
        message: `Only ${edgeDist.toFixed(1)}m clearance from "${obj.name}" (minimum ${minClearance}m)`,
        details: {
          clearanceViolation: { objectId: obj.id, required: minClearance, actual: edgeDist },
        },
        suggestedFix: `Increase spacing to ${minClearance}m or reposition`,
      });
    }
  }

  // 4. Scale realism
  const [sx, sy, sz] = element.scale;
  const h = element.dimensions.height * sy;
  const w = element.dimensions.width * sx;

  if (sx < 0.1 || sy < 0.1 || sz < 0.1 || sx > 50 || sy > 50 || sz > 50) {
    errors.push({
      elementIndex: -1,
      elementName: element.name,
      type: 'unrealistic-scale',
      severity: 'warning',
      message: `Unrealistic scale [${sx.toFixed(2)}, ${sy.toFixed(2)}, ${sz.toFixed(2)}]`,
      details: {
        scaleViolation: { dimension: 'all', value: Math.max(sx, sy, sz), expectedMin: 0.1, expectedMax: 50 },
      },
      suggestedFix: 'Clamp scale to [0.1, 50] or use realistic proportions',
    });
  } else {
    const typeLower = element.type.toLowerCase();
    const nameLower = element.name.toLowerCase();

    if (typeLower === 'human-scale') {
      if (h < 1.5 || h > 2.2) {
        errors.push({
          elementIndex: -1,
          elementName: element.name,
          type: 'unrealistic-scale',
          severity: 'warning',
          message: `Human-scale figure height ${h.toFixed(1)}m is unrealistic`,
          details: { scaleViolation: { dimension: 'height', value: h, expectedMin: 1.5, expectedMax: 2.2 } },
          suggestedFix: 'Set height between 1.5m and 2.2m',
        });
      }
    }

    if (nameLower.includes('tree') || nameLower.includes('palm')) {
      if (h < 2 || h > 25 || w < 1 || w > 10) {
        errors.push({
          elementIndex: -1,
          elementName: element.name,
          type: 'unrealistic-scale',
          severity: 'warning',
          message: `Tree dimensions ${w.toFixed(1)}m x ${h.toFixed(1)}m are unrealistic`,
          details: { scaleViolation: { dimension: 'width/height', value: Math.max(w, h), expectedMin: 2, expectedMax: 25 } },
          suggestedFix: 'Trees should be 2-25m tall, 1-10m wide',
        });
      }
    }

    if (nameLower.includes('fence')) {
      if (h < 0.5 || h > 3) {
        errors.push({
          elementIndex: -1,
          elementName: element.name,
          type: 'unrealistic-scale',
          severity: 'warning',
          message: `Fence height ${h.toFixed(1)}m is unrealistic`,
          details: { scaleViolation: { dimension: 'height', value: h, expectedMin: 0.5, expectedMax: 3 } },
          suggestedFix: 'Fences should be 0.5m to 3m tall',
        });
      }
    }
  }

  return errors;
}

// ── Auto-Repair Engine ──

/**
 * Attempt to repair a single element by nudging its position within the
 * terrain while preserving design intent (rotation, scale, type).
 *
 * Strategy: spiral search from original position, then free-zone-aware
 * fallback if spiral fails.
 */
export function repairPlacement(
  element: ProposedElement,
  sceneObjects: SceneObject[],
  minClearance: number = 0.5
): { position: [number, number, number]; success: boolean; attempts: number } {
  const terrain = sceneObjects.find((o) => o.type === 'terrain');
  if (!terrain) return { position: element.position, success: false, attempts: 0 };

  const originalPos = element.position;
  const dims = element.dimensions;
  const rot = element.rotation;
  const scale = element.scale;

  // Spiral search pattern — 16 directions for better coverage
  const dirs: [number, number][] = [
    [1, 0], [0, 1], [-1, 0], [0, -1],
    [1, 1], [-1, 1], [-1, -1], [1, -1],
    [0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5],
    [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.5, -0.5],
  ];

  for (let radius = 1; radius <= REPAIR_MAX_ATTEMPTS; radius++) {
    for (const [dx, dz] of dirs) {
      const attemptPos: [number, number, number] = [
        originalPos[0] + dx * radius * REPAIR_STEP,
        originalPos[1],
        originalPos[2] + dz * radius * REPAIR_STEP,
      ];

      const check = validatePlacement(
        { position: attemptPos, dimensions: dims, rotation: rot, scale },
        sceneObjects,
        minClearance
      );

      if (check.valid) {
        return { position: attemptPos, success: true, attempts: radius };
      }
    }
  }

  // Free-zone-aware fallback: try placing in the nearest free zone
  const freeZones = calculateFreeZones(terrain, sceneObjects.filter((o) => o.type !== 'terrain'));
  if (freeZones.length > 0) {
    // Find the free zone closest to the original position
    let bestZone = freeZones[0];
    let bestDist = Infinity;
    for (const zone of freeZones) {
      const cx = (zone.xMin + zone.xMax) / 2;
      const cz = (zone.zMin + zone.zMax) / 2;
      const dist = Math.sqrt(Math.pow(cx - originalPos[0], 2) + Math.pow(cz - originalPos[2], 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestZone = zone;
      }
    }

    // Try center of the best free zone
    const zonePos: [number, number, number] = [
      (bestZone.xMin + bestZone.xMax) / 2,
      originalPos[1],
      (bestZone.zMin + bestZone.zMax) / 2,
    ];

    const zoneCheck = validatePlacement(
      { position: zonePos, dimensions: dims, rotation: rot, scale },
      sceneObjects,
      minClearance
    );

    if (zoneCheck.valid) {
      return { position: zonePos, success: true, attempts: REPAIR_MAX_ATTEMPTS + 1 };
    }
  }

  // Final fallback: try center of terrain
  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeBoundingBox(terrain)
    : computeBoundingBox(terrain);
  const centerPos: [number, number, number] = [
    tBbox.centerX,
    originalPos[1],
    tBbox.centerZ,
  ];

  const centerCheck = validatePlacement(
    { position: centerPos, dimensions: dims, rotation: rot, scale },
    sceneObjects,
    minClearance
  );

  if (centerCheck.valid) {
    return { position: centerPos, success: true, attempts: REPAIR_MAX_ATTEMPTS + 2 };
  }

  return { position: originalPos, success: false, attempts: REPAIR_MAX_ATTEMPTS + 2 };
}

/**
 * Full auto-repair for a proposed element. Validates, repairs if invalid,
 * and returns a structured result.
 */
export function autoRepairElement(
  element: ProposedElement,
  sceneObjects: SceneObject[],
  minClearance: number = 0.5
): RepairResult {
  const originalErrors = validateElement(element, sceneObjects, minClearance);

  if (originalErrors.length === 0) {
    return {
      original: element as unknown as SceneObject,
      repaired: element as unknown as SceneObject,
      success: true,
      errors: [],
      attempts: 0,
      finalPosition: element.position,
      finalRotation: element.rotation,
      finalScale: element.scale,
    };
  }

  const { position, success, attempts } = repairPlacement(element, sceneObjects, minClearance);

  const repairedElement: ProposedElement = {
    ...element,
    position,
  };

  const repairedErrors = validateElement(repairedElement, sceneObjects, minClearance);

  // Convert ProposedElement to SceneObject for the result
  const sceneObjFromProposed = (el: ProposedElement): SceneObject => ({
    id: el.id || 'repaired-' + Date.now(),
    name: el.name,
    type: (el.type as SceneObject['type']) || 'ai-mesh',
    position: el.position,
    rotation: el.rotation,
    scale: el.scale,
    dimensions: el.dimensions,
    material: { name: '', color: '' },
    visible: true,
    modelUrl: el.modelUrl,
  });

  return {
    original: sceneObjFromProposed(element),
    repaired: success ? sceneObjFromProposed(repairedElement) : null,
    success: success && repairedErrors.length === 0,
    errors: repairedErrors,
    attempts,
    finalPosition: position,
    finalRotation: element.rotation,
    finalScale: element.scale,
  };
}

// ── Batch Validation + Repair ──

export interface ValidatedElement {
  element: ProposedElement;
  valid: boolean;
  errors: StructuredValidationError[];
  repaired: boolean;
  finalPosition: [number, number, number];
}

/**
 * Validate and optionally repair a batch of proposed elements.
 * Mutates positions in-place if repair succeeds.
 */
export function validateAndRepairBatch(
  elements: ProposedElement[],
  sceneObjects: SceneObject[],
  options: { autoRepair?: boolean; minClearance?: number } = {}
): { valid: ValidatedElement[]; invalid: ValidatedElement[]; report: ValidationReport } {
  const { autoRepair = true, minClearance = 0.5 } = options;
  const valid: ValidatedElement[] = [];
  const invalid: ValidatedElement[] = [];
  let repairedCount = 0;

  // Work on a mutable copy so repairs don't cascade immediately in validation
  const mutableScene = [...sceneObjects];

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const errors = validateElement(el, mutableScene, minClearance);

    if (errors.length === 0) {
      valid.push({
        element: el,
        valid: true,
        errors: [],
        repaired: false,
        finalPosition: el.position,
      });
      // Add to mutable scene so subsequent elements respect it
      mutableScene.push({
        id: el.id || `batch-${i}`,
        name: el.name,
        type: (el.type as SceneObject['type']) || 'ai-mesh',
        position: el.position,
        rotation: el.rotation,
        scale: el.scale,
        dimensions: el.dimensions,
        material: { name: '', color: '' },
        visible: true,
        modelUrl: el.modelUrl,
      });
      continue;
    }

    if (autoRepair) {
      const repair = autoRepairElement(el, mutableScene, minClearance);
      if (repair.success && repair.repaired) {
        valid.push({
          element: { ...el, position: repair.finalPosition },
          valid: true,
          errors: [],
          repaired: true,
          finalPosition: repair.finalPosition,
        });
        repairedCount++;
        mutableScene.push(repair.repaired);
        continue;
      }
    }

    invalid.push({
      element: el,
      valid: false,
      errors,
      repaired: false,
      finalPosition: el.position,
    });
  }

  const report: ValidationReport = {
    valid: invalid.length === 0,
    passedElements: valid.length,
    failedElements: invalid.length,
    errors: invalid.flatMap((v) => v.errors),
    repairedCount,
    summary: `${valid.length} valid (${repairedCount} repaired), ${invalid.length} invalid`,
  };

  return { valid, invalid, report };
}

// ── Feedback Generation for AI Retry ──

/**
 * Convert validation errors into a concise, structured feedback string
 * that can be sent back to the AI server for correction.
 */
export function generateValidationFeedback(
  errors: StructuredValidationError[],
  _sceneContext: Record<string, unknown>
): string {
  if (errors.length === 0) return '';

  const lines: string[] = [
    '## VALIDATION FAILURES — CORRECT THESE PLACEMENTS',
    `Total failures: ${errors.length}`,
    '',
  ];

  const grouped = new Map<string, StructuredValidationError[]>();
  for (const err of errors) {
    const key = err.elementName || 'Unknown';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(err);
  }

  for (const [name, errs] of grouped) {
    lines.push(`### "${name}"`);
    for (const err of errs) {
      lines.push(`- [${err.severity.toUpperCase()}] ${err.type}: ${err.message}`);
      if (err.suggestedFix) {
        lines.push(`  Fix: ${err.suggestedFix}`);
      }
    }
    lines.push('');
  }

  lines.push('## CORRECTION RULES');
  lines.push('1. Every new object MUST fit inside terrain absolute_boundary_points.');
  lines.push('2. Maintain 0.5m minimum clearance from ALL existing objects.');
  lines.push('3. Use free_zones data for placement — do not guess.');
  lines.push('4. Respect rotation_y_degrees and realistic scale ranges.');
  lines.push('');

  return lines.join('\n');
}

/**
 * Build a retry prompt that preserves design intent while instructing
 * the AI to fix specific spatial violations.
 */
export function buildRetryPrompt(
  originalPrompt: string,
  validationReport: ValidationReport,
  sceneContext: Record<string, unknown>
): string {
  const feedback = generateValidationFeedback(validationReport.errors, sceneContext);
  return [
    `ORIGINAL REQUEST: "${originalPrompt}"`,
    '',
    feedback,
    `The previous design had ${validationReport.failedElements} invalid placements.`,
    'Regenerate ONLY the failed elements with corrected coordinates.',
    'Preserve the original design intent: same materials, same style, same types.',
    'Fix ONLY the positions to satisfy all spatial constraints.',
  ].join('\n');
}

// ── Logging / Debugging ──

export function logValidationReport(report: ValidationReport): void {
  // eslint-disable-next-line no-console
  console.group('[JAZA OMEGA] Validation Report');
  // eslint-disable-next-line no-console
  console.log(`Valid: ${report.valid} | Passed: ${report.passedElements} | Failed: ${report.failedElements} | Repaired: ${report.repairedCount}`);
  for (const err of report.errors) {
    // eslint-disable-next-line no-console
    console.log(`  [${err.severity}] ${err.type}: ${err.message}`);
  }
  // eslint-disable-next-line no-console
  console.groupEnd();
}