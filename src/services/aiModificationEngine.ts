/**
 * AI Modification Engine — Intelligent Scene Redesign System
 * ===========================================================
 * Enables the AI to modify existing scenes: relocate objects,
 * improve composition, add missing elements, remove clutter,
 * enhance realism, and preserve user intent.
 *
 * Pipeline:
 *   Scene Analysis → Identify Problems → Generate Modifications →
 *   Validate Changes → Apply with History Preservation
 */

import type { SceneObject } from '../types/scene';
import {
  computeBoundingBox,
  estimateVisualBalance,
  calculateDeadZones,
  calculateFreeZones,
  clusterObjects,
  isRealisticScale,
  boxesOverlap2D,
  isBoxInsideTerrain,
} from '../utils/spatialEngine';

export interface ModificationSuggestion {
  type: 'relocate' | 'add' | 'remove' | 'rescale' | 'recompose' | 'clear-clutter';
  targetObjectIds: string[];
  reason: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  proposedChanges: Partial<SceneObject>;
  estimatedImprovement: string;
}

export interface ModificationPlan {
  originalSceneSummary: string;
  detectedIssues: string[];
  suggestions: ModificationSuggestion[];
  estimatedFreeAreaAfter: number;
  visualBalanceAfter: {
    score: number;
    recommendation: string;
  };
}

export interface RelocateResult {
  objectId: string;
  originalPosition: [number, number, number];
  newPosition: [number, number, number];
  reason: string;
  distanceMoved: number;
}

// ── Scene Analysis for Modification ──

export interface SceneHealthReport {
  overlapCount: number;
  objectsOutsideTerrain: number;
  crampedPairs: number;
  unrealisticScaleCount: number;
  edgeViolationCount: number;
  deadZoneCount: number;
  visualBalanceScore: number;
  clutterClusterCount: number;
  overallHealth: 'excellent' | 'good' | 'fair' | 'poor' | 'critical';
}

export function analyzeSceneHealth(
  objects: SceneObject[],
  terrain: SceneObject | undefined
): SceneHealthReport {
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);

  // Overlaps
  let overlapCount = 0;
  for (let i = 0; i < nonTerrain.length; i++) {
    for (let j = i + 1; j < nonTerrain.length; j++) {
      const bboxA = computeBoundingBox(nonTerrain[i]);
      const bboxB = computeBoundingBox(nonTerrain[j]);
      if (boxesOverlap2D(bboxA, bboxB, 0)) overlapCount++;
    }
  }

  // Outside terrain
  let objectsOutsideTerrain = 0;
  if (terrain) {
    const tBbox = terrain.footprint && terrain.footprint.length >= 3
      ? computeBoundingBox(terrain)
      : computeBoundingBox(terrain);
    for (const obj of nonTerrain) {
      const bbox = computeBoundingBox(obj);
      if (bbox.minX < tBbox.minX || bbox.maxX > tBbox.maxX || bbox.minZ < tBbox.minZ || bbox.maxZ > tBbox.maxZ) {
        objectsOutsideTerrain++;
      }
    }
  }

  // Cramped layouts
  let crampedPairs = 0;
  for (let i = 0; i < nonTerrain.length; i++) {
    for (let j = i + 1; j < nonTerrain.length; j++) {
      const bboxA = computeBoundingBox(nonTerrain[i]);
      const bboxB = computeBoundingBox(nonTerrain[j]);
      const dx = Math.max(0, Math.max(bboxA.minX - bboxB.maxX, bboxB.minX - bboxA.maxX));
      const dz = Math.max(0, Math.max(bboxA.minZ - bboxB.maxZ, bboxB.minZ - bboxA.maxZ));
      const edgeDist = Math.sqrt(dx * dx + dz * dz);
      if (edgeDist < 1.0 && edgeDist > 0) crampedPairs++;
    }
  }

  // Unrealistic scale
  const unrealisticScaleCount = nonTerrain.filter((o) => !isRealisticScale(o)).length;

  // Edge violations
  let edgeViolationCount = 0;
  if (terrain) {
    const tBbox = terrain.footprint && terrain.footprint.length >= 3
      ? computeBoundingBox(terrain)
      : computeBoundingBox(terrain);
    for (const obj of nonTerrain) {
      const bbox = computeBoundingBox(obj);
      const distN = tBbox.maxZ - bbox.maxZ;
      const distS = bbox.minZ - tBbox.minZ;
      const distE = tBbox.maxX - bbox.maxX;
      const distW = bbox.minX - tBbox.minX;
      if (distN < 0.5 || distS < 0.5 || distE < 0.5 || distW < 0.5) edgeViolationCount++;
    }
  }

  // Dead zones — use actual free zones
  const freeZonesForDeadZones = terrain ? calculateFreeZones(terrain, nonTerrain) : [];
  const deadZoneCount = terrain ? calculateDeadZones(terrain, freeZonesForDeadZones).length : 0;

  // Visual balance
  const vb = terrain ? estimateVisualBalance(nonTerrain, terrain) : { balanceScore: 0, recommendation: '' };

  // Clutter clusters
  const clusters = clusterObjects(nonTerrain, 5);
  const clutterClusterCount = clusters.filter((c) => c.objectCount > 5).length;

  // Overall health scoring
  const issueScore =
    overlapCount * 3 +
    objectsOutsideTerrain * 3 +
    crampedPairs * 1 +
    unrealisticScaleCount * 1 +
    edgeViolationCount * 2 +
    clutterClusterCount * 2;

  let overallHealth: SceneHealthReport['overallHealth'] = 'excellent';
  if (issueScore > 15) overallHealth = 'critical';
  else if (issueScore > 8) overallHealth = 'poor';
  else if (issueScore > 3) overallHealth = 'fair';
  else if (issueScore > 0) overallHealth = 'good';

  return {
    overlapCount,
    objectsOutsideTerrain,
    crampedPairs,
    unrealisticScaleCount,
    edgeViolationCount,
    deadZoneCount,
    visualBalanceScore: vb.balanceScore,
    clutterClusterCount,
    overallHealth,
  };
}

// ── Modification Suggestion Engine ──

export function generateModificationPlan(
  objects: SceneObject[],
  terrain: SceneObject | undefined
): ModificationPlan {
  const health = analyzeSceneHealth(objects, terrain);
  const nonTerrain = objects.filter((o) => o.type !== 'terrain' && o.visible);
  const suggestions: ModificationSuggestion[] = [];
  const detectedIssues: string[] = [];

  // Detect overlaps and suggest relocation
  if (health.overlapCount > 0) {
    detectedIssues.push(`${health.overlapCount} overlapping object pairs detected`);
    const overlappingPairs: { a: SceneObject; b: SceneObject }[] = [];
    for (let i = 0; i < nonTerrain.length; i++) {
      for (let j = i + 1; j < nonTerrain.length; j++) {
        const bboxA = computeBoundingBox(nonTerrain[i]);
        const bboxB = computeBoundingBox(nonTerrain[j]);
        if (boxesOverlap2D(bboxA, bboxB, 0)) {
          overlappingPairs.push({ a: nonTerrain[i], b: nonTerrain[j] });
        }
      }
    }
    for (const pair of overlappingPairs.slice(0, 3)) {
      // Use smart relocation instead of arbitrary +3m offset
      const smartPos = computeSmartRelocation(pair.b, objects, terrain);
      if (smartPos) {
        suggestions.push({
          type: 'relocate',
          targetObjectIds: [pair.b.id],
          reason: `"${pair.b.name}" overlaps with "${pair.a.name}". Moving to nearest valid position.`,
          priority: 'critical',
          proposedChanges: {
            position: smartPos,
          },
          estimatedImprovement: 'Eliminates overlap, restores spatial integrity',
        });
      }
    }
  }

  // Detect objects outside terrain
  if (health.objectsOutsideTerrain > 0 && terrain) {
    detectedIssues.push(`${health.objectsOutsideTerrain} objects outside terrain boundary`);
    const tBbox = terrain.footprint && terrain.footprint.length >= 3
      ? computeBoundingBox(terrain)
      : computeBoundingBox(terrain);
    for (const obj of nonTerrain) {
      const bbox = computeBoundingBox(obj);
      if (bbox.minX < tBbox.minX || bbox.maxX > tBbox.maxX || bbox.minZ < tBbox.minZ || bbox.maxZ > tBbox.maxZ) {
        suggestions.push({
          type: 'relocate',
          targetObjectIds: [obj.id],
          reason: `"${obj.name}" is outside the terrain boundary. Repositioning inside.`,
          priority: 'critical',
          proposedChanges: {
            position: [
              Math.max(tBbox.minX + 1, Math.min(tBbox.maxX - 1, bbox.centerX)),
              obj.position[1],
              Math.max(tBbox.minZ + 1, Math.min(tBbox.maxZ - 1, bbox.centerZ)),
            ] as [number, number, number],
          },
          estimatedImprovement: 'Restores terrain containment',
        });
      }
    }
  }

  // Detect cramped layouts
  if (health.crampedPairs > 0) {
    detectedIssues.push(`${health.crampedPairs} object pairs are too close (< 1m clearance)`);
    for (let i = 0; i < nonTerrain.length && suggestions.filter((s) => s.type === 'relocate').length < 6; i++) {
      for (let j = i + 1; j < nonTerrain.length; j++) {
        const bboxA = computeBoundingBox(nonTerrain[i]);
        const bboxB = computeBoundingBox(nonTerrain[j]);
        const dx = Math.max(0, Math.max(bboxA.minX - bboxB.maxX, bboxB.minX - bboxA.maxX));
        const dz = Math.max(0, Math.max(bboxA.minZ - bboxB.maxZ, bboxB.minZ - bboxA.maxZ));
        const edgeDist = Math.sqrt(dx * dx + dz * dz);
        if (edgeDist < 1.0 && edgeDist > 0) {
          const smartPos = computeSmartRelocation(nonTerrain[j], objects, terrain);
          if (smartPos) {
            suggestions.push({
              type: 'relocate',
              targetObjectIds: [nonTerrain[j].id],
              reason: `"${nonTerrain[j].name}" is only ${edgeDist.toFixed(1)}m from "${nonTerrain[i].name}". Increasing spacing.`,
              priority: 'medium',
              proposedChanges: {
                position: smartPos,
              },
              estimatedImprovement: 'Improves circulation and visual breathing room',
            });
          }
        }
      }
    }
  }

  // Detect clutter and suggest removal or redistribution
  if (health.clutterClusterCount > 0) {
    detectedIssues.push(`${health.clutterClusterCount} dense clutter clusters found`);
    const clusters = clusterObjects(nonTerrain, 5);
    for (const cluster of clusters.filter((c) => c.objectCount > 5).slice(0, 2)) {
      // Suggest removing smallest/least important objects
      const clusterObjectsList = nonTerrain.filter((o) => cluster.ids.includes(o.id));
      const smallest = clusterObjectsList.sort((a, b) => {
        const areaA = a.dimensions.width * a.dimensions.depth;
        const areaB = b.dimensions.width * b.dimensions.depth;
        return areaA - areaB;
      })[0];
      if (smallest) {
        suggestions.push({
          type: 'remove',
          targetObjectIds: [smallest.id],
          reason: `Cluster of ${cluster.objectCount} objects at [${cluster.centerX.toFixed(1)}, ${cluster.centerZ.toFixed(1)}] is overcrowded. Removing smallest element "${smallest.name}".`,
          priority: 'medium',
          proposedChanges: { visible: false },
          estimatedImprovement: 'Reduces visual clutter, improves circulation',
        });
      }
    }
  }

  // Visual balance improvement
  if (health.visualBalanceScore > 0.25 && terrain) {
    detectedIssues.push(`Visual balance is imbalanced (score: ${health.visualBalanceScore.toFixed(2)})`);
    const vb = estimateVisualBalance(nonTerrain, terrain);
    // Suggest adding counterweight on lighter side
    let counterX = 0, counterZ = 0;
    const tBbox = computeBoundingBox(terrain);
    if (vb.leftWeight > vb.rightWeight * 1.5) {
      counterX = tBbox.maxX - 5;
      counterZ = tBbox.centerZ;
    } else if (vb.rightWeight > vb.leftWeight * 1.5) {
      counterX = tBbox.minX + 5;
      counterZ = tBbox.centerZ;
    } else if (vb.topWeight > vb.bottomWeight * 1.5) {
      counterX = tBbox.centerX;
      counterZ = tBbox.maxZ - 5;
    } else if (vb.bottomWeight > vb.topWeight * 1.5) {
      counterX = tBbox.centerX;
      counterZ = tBbox.minZ + 5;
    }
    if (counterX !== 0 || counterZ !== 0) {
      suggestions.push({
        type: 'add',
        targetObjectIds: [],
        reason: `Visual balance is uneven: ${vb.recommendation}. Suggesting anchor element.`,
        priority: 'low',
        proposedChanges: {
          position: [counterX, 0, counterZ] as [number, number, number],
        },
        estimatedImprovement: 'Restores visual equilibrium across the scene',
      });
    }
  }

  // Scale realism issues
  if (health.unrealisticScaleCount > 0) {
    detectedIssues.push(`${health.unrealisticScaleCount} objects have unrealistic scale`);
    for (const obj of nonTerrain.filter((o) => !isRealisticScale(o)).slice(0, 3)) {
      suggestions.push({
        type: 'rescale',
        targetObjectIds: [obj.id],
        reason: `"${obj.name}" has unrealistic scale [${obj.scale.join(', ')}]. Adjusting to realistic proportions.`,
        priority: 'medium',
        proposedChanges: {
          scale: [1, 1, 1] as [number, number, number],
        },
        estimatedImprovement: 'Restores human-scale realism reference',
      });
    }
  }

  // Sort by priority
  const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  suggestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  const tArea = terrain
    ? terrain.footprint && terrain.footprint.length >= 3
      ? Math.abs(
          terrain.footprint.reduce((sum, p, i) => {
            const j = (i + 1) % terrain.footprint!.length;
            return sum + p[0] * terrain.footprint![j][1] - terrain.footprint![j][0] * p[1];
          }, 0) / 2
        )
      : terrain.dimensions.width * terrain.dimensions.depth
    : 0;

  const occupiedArea = nonTerrain.reduce((sum, o) => {
    const bbox = computeBoundingBox(o);
    return sum + bbox.width * bbox.depth;
  }, 0);

  return {
    originalSceneSummary: `Scene with ${nonTerrain.length} objects, health: ${health.overallHealth}`,
    detectedIssues,
    suggestions,
    estimatedFreeAreaAfter: Math.max(0, tArea - occupiedArea),
    visualBalanceAfter: {
      score: health.visualBalanceScore,
      recommendation: terrain ? estimateVisualBalance(nonTerrain, terrain).recommendation : '',
    },
  };
}

// ── Apply Modifications ──

export interface ModificationResult {
  applied: { objectId: string; changes: Partial<SceneObject>; success: boolean }[];
  failed: { objectId: string; reason: string }[];
  summary: string;
}

export function applyModifications(
  objects: SceneObject[],
  suggestions: ModificationSuggestion[]
): ModificationResult {
  const applied: ModificationResult['applied'] = [];
  const failed: ModificationResult['failed'] = [];

  for (const suggestion of suggestions) {
    for (const objectId of suggestion.targetObjectIds) {
      const obj = objects.find((o) => o.id === objectId);
      if (!obj) {
        failed.push({ objectId, reason: 'Object not found in scene' });
        continue;
      }

      // Validate the proposed change doesn't create new problems
      const testObj = { ...obj, ...suggestion.proposedChanges };
      const testBbox = computeBoundingBox(testObj);

      // Check overlap with other objects (excluding self)
      let hasOverlap = false;
      for (const other of objects) {
        if (other.id === objectId || other.type === 'terrain' || !other.visible) continue;
        const otherBbox = computeBoundingBox(other);
        if (boxesOverlap2D(testBbox, otherBbox, 0.3)) {
          hasOverlap = true;
          break;
        }
      }

      // Check terrain containment
      let insideTerrain = true;
      const terrain = objects.find((o) => o.type === 'terrain');
      if (terrain) {
        insideTerrain = isBoxInsideTerrain(testBbox, terrain);
      }

      if ((hasOverlap || !insideTerrain) && suggestion.type !== 'remove') {
        failed.push({
          objectId,
          reason: !insideTerrain
            ? 'Proposed position is outside terrain boundary'
            : 'Proposed position would cause overlap with another object',
        });
        continue;
      }

      applied.push({
        objectId,
        changes: suggestion.proposedChanges,
        success: true,
      });
    }
  }

  const successCount = applied.filter((a) => a.success).length;
  const failCount = failed.length;

  return {
    applied,
    failed,
    summary: `Applied ${successCount} modifications, ${failCount} failed`,
  };
}

// ── Smart Relocation with Free-Zone Awareness ──

export function computeSmartRelocation(
  object: SceneObject,
  objects: SceneObject[],
  terrain: SceneObject | undefined
): [number, number, number] | null {
  if (!terrain) return null;

  const tBbox = terrain.footprint && terrain.footprint.length >= 3
    ? computeBoundingBox(terrain)
    : computeBoundingBox(terrain);

  // Spiral search from current position outward
  const originalPos = object.position;
  const step = 0.5;
  const maxRadius = 20;

  for (let r = 1; r <= maxRadius; r++) {
    const angles = [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, 5 * Math.PI / 4, 3 * Math.PI / 2, 7 * Math.PI / 4];
    for (const angle of angles) {
      const testPos: [number, number, number] = [
        originalPos[0] + Math.cos(angle) * r * step,
        originalPos[1],
        originalPos[2] + Math.sin(angle) * r * step,
      ];

      const testObj = { ...object, position: testPos };
      const testBbox = computeBoundingBox(testObj);

      // Inside terrain?
      if (
        testBbox.minX < tBbox.minX + 0.5 ||
        testBbox.maxX > tBbox.maxX - 0.5 ||
        testBbox.minZ < tBbox.minZ + 0.5 ||
        testBbox.maxZ > tBbox.maxZ - 0.5
      ) {
        continue;
      }

      // No overlaps?
      let overlaps = false;
      for (const other of objects) {
        if (other.id === object.id || other.type === 'terrain' || !other.visible) continue;
        const otherBbox = computeBoundingBox(other);
        if (boxesOverlap2D(testBbox, otherBbox, 0.5)) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        return testPos;
      }
    }
  }

  // Fallback: terrain center
  return [tBbox.centerX, originalPos[1], tBbox.centerZ];
}
