import type { SceneObject, AIArchitectContext } from '../types/scene';

// Multiple AI spaces for fallback reliability
const HF_SPACES = [
  'JeffreyXiang/TRELLIS',
  'stabilityai/TripoSR',
  'TencentARC/InstantMesh',
];
const TIMEOUT_MS = 120000;

export interface AIGenerationResult {
  success: boolean;
  modelUrl?: string;
  message: string;
  modelSource?: string;
}

// ── Modification detection ──

export interface ModificationIntent {
  type: 'modify';
  updates: Partial<SceneObject>;
  targetIds: string[];
  description: string;
}

/** Detect if the user wants to modify existing selected objects */
export function parseModification(prompt: string, context: AIArchitectContext, objects: SceneObject[]): ModificationIntent | null {
  const lower = prompt.toLowerCase();
  const targets = context.targetObjectIds.length > 0
    ? objects.filter(o => context.targetObjectIds.includes(o.id))
    : [];

  if (targets.length === 0) return null;

  const updates: Partial<SceneObject> = {};
  let desc = '';

  // Height changes
  const tallerMatch = lower.match(/(?:make|set)?\s*(?:it|them|this)?\s*(?:(\d+(?:\.\d+)?)\s*m?\s*)?(?:taller|higher)/);
  const shorterMatch = lower.match(/(?:make|set)?\s*(?:it|them|this)?\s*(?:(\d+(?:\.\d+)?)\s*m?\s*)?(?:shorter|lower)/);
  const exactH = lower.match(/(?:height|tall|high)\s*(?:to|=|:)?\s*(\d+(?:\.\d+)?)\s*m?/);

  if (exactH) {
    const h = parseFloat(exactH[1]);
    updates.dimensions = { ...targets[0].dimensions, height: h };
    updates.scale = [targets[0].scale[0], h, targets[0].scale[2]];
    desc = `Height set to ${h}m`;
  } else if (tallerMatch) {
    const delta = tallerMatch[1] ? parseFloat(tallerMatch[1]) : 1;
    const h = targets[0].dimensions.height + delta;
    updates.dimensions = { ...targets[0].dimensions, height: h };
    updates.scale = [targets[0].scale[0], h, targets[0].scale[2]];
    desc = `Made ${delta}m taller → ${h.toFixed(1)}m`;
  } else if (shorterMatch) {
    const delta = shorterMatch[1] ? parseFloat(shorterMatch[1]) : 1;
    const h = Math.max(0.1, targets[0].dimensions.height - delta);
    updates.dimensions = { ...targets[0].dimensions, height: h };
    updates.scale = [targets[0].scale[0], h, targets[0].scale[2]];
    desc = `Made ${delta}m shorter → ${h.toFixed(1)}m`;
  }

  // Width changes
  const widerMatch = lower.match(/(?:make|set)?\s*(?:it|them)?\s*(?:(\d+(?:\.\d+)?)\s*m?\s*)?wider/);
  const exactW = lower.match(/(?:width)\s*(?:to|=|:)?\s*(\d+(?:\.\d+)?)\s*m?/);
  if (exactW) {
    const w = parseFloat(exactW[1]);
    updates.dimensions = { ...(updates.dimensions || targets[0].dimensions), width: w };
    updates.scale = [w, updates.scale?.[1] || targets[0].scale[1], targets[0].scale[2]];
    desc += (desc ? ', ' : '') + `Width → ${w}m`;
  } else if (widerMatch) {
    const delta = widerMatch[1] ? parseFloat(widerMatch[1]) : 2;
    const w = targets[0].dimensions.width + delta;
    updates.dimensions = { ...(updates.dimensions || targets[0].dimensions), width: w };
    updates.scale = [w, updates.scale?.[1] || targets[0].scale[1], targets[0].scale[2]];
    desc += (desc ? ', ' : '') + `${delta}m wider → ${w.toFixed(1)}m`;
  }

  // Color changes
  const colorMap: Record<string, string> = {
    white: '#f0f0f0', black: '#1a1a1a', red: '#c0392b', blue: '#2980b9',
    green: '#27ae60', gray: '#7f8c8d', grey: '#7f8c8d', brown: '#8b6914',
    beige: '#d4c5a0', cream: '#f5f0e0', wood: '#8b6914', concrete: '#a0a0a0',
    brick: '#a0522d', stone: '#808080', glass: '#a0d8ef', metal: '#c0c0c0',
    terracotta: '#c04000', sand: '#c2b280', ivory: '#fffff0', navy: '#001f3f',
    olive: '#556b2f', maroon: '#800000', teal: '#008080', coral: '#ff7f50',
  };
  for (const [name, hex] of Object.entries(colorMap)) {
    if (lower.includes(name)) {
      updates.material = { ...targets[0].material, color: hex };
      desc += (desc ? ', ' : '') + `Color → ${name}`;
      break;
    }
  }

  // Opacity
  const opMatch = lower.match(/(?:opacity|transparent)\s*(?:to|=|:)?\s*(\d+)\s*%?/);
  if (opMatch) {
    const op = Math.min(1, parseFloat(opMatch[1]) / 100);
    updates.material = { ...(updates.material || targets[0].material), opacity: op };
    desc += (desc ? ', ' : '') + `Opacity → ${(op * 100).toFixed(0)}%`;
  }
  if (/transparent/i.test(lower) && !opMatch) {
    updates.material = { ...(updates.material || targets[0].material), opacity: 0.4 };
    desc += (desc ? ', ' : '') + 'Made transparent';
  }

  // Rotation
  const rotMatch = lower.match(/rotate\s*(?:by|to)?\s*(\d+)\s*°?/);
  if (rotMatch) {
    const deg = parseFloat(rotMatch[1]) * Math.PI / 180;
    updates.rotation = [targets[0].rotation[0], deg, targets[0].rotation[2]];
    desc += (desc ? ', ' : '') + `Rotated ${rotMatch[1]}°`;
  }

  if (!desc) return null;

  return {
    type: 'modify',
    updates,
    targetIds: targets.map(o => o.id),
    description: desc,
  };
}

// ── Scene analysis helpers ──

export function findTerrain(objects: SceneObject[]): SceneObject | undefined {
  return objects.find(o => o.type === 'terrain');
}

export function findFoundations(objects: SceneObject[]): SceneObject[] {
  return objects.filter(o => o.type === 'osm-building' || o.name.toLowerCase().includes('foundation'));
}

export function findBuildings(objects: SceneObject[]): SceneObject[] {
  return objects.filter(o => o.type === 'building' || o.type === 'ai-mesh');
}

function terrainBounds(terrain: SceneObject): { minX: number; maxX: number; minZ: number; maxZ: number; cx: number; cz: number } {
  if (terrain.footprint && terrain.footprint.length >= 3) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of terrain.footprint) {
      minX = Math.min(minX, x + terrain.position[0]);
      maxX = Math.max(maxX, x + terrain.position[0]);
      minZ = Math.min(minZ, z + terrain.position[2]);
      maxZ = Math.max(maxZ, z + terrain.position[2]);
    }
    return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
  }
  const hw = terrain.dimensions.width / 2, hd = terrain.dimensions.depth / 2;
  return {
    minX: terrain.position[0] - hw, maxX: terrain.position[0] + hw,
    minZ: terrain.position[2] - hd, maxZ: terrain.position[2] + hd,
    cx: terrain.position[0], cz: terrain.position[2],
  };
}

export function buildSceneSummary(objects: SceneObject[], selectedIds: string[]): string {
  if (objects.length === 0) return 'Empty scene.';
  const lines = [`${objects.length} objects:`];
  for (const o of objects) {
    const s = selectedIds.includes(o.id) ? ' [SEL]' : '';
    lines.push(`  "${o.name}" ${o.type} ${o.dimensions.width.toFixed(1)}×${o.dimensions.height.toFixed(1)}×${o.dimensions.depth.toFixed(1)}m${s}`);
  }
  return lines.join('\n');
}

// ── Smart object creation ──

interface SmartObject {
  name: string;
  type: SceneObject['type'];
  position: [number, number, number];
  scale: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  color: string;
  materialName: string;
}

/** Create multiple scene-aware objects from a prompt */
export function createSmartObjects(prompt: string, context: AIArchitectContext, objects: SceneObject[]): SmartObject[] {
  const lower = prompt.toLowerCase();
  const terrain = findTerrain(objects);
  const foundations = findFoundations(objects);
  const buildings = findBuildings(objects);
  const tb = terrain ? terrainBounds(terrain) : null;

  // Target foundation (selected or first available)
  const targetFoundation = context.targetObjectIds.length > 0
    ? objects.find(o => context.targetObjectIds.includes(o.id) && (o.type === 'osm-building' || o.name.toLowerCase().includes('foundation')))
    : foundations[0];

  const results: SmartObject[] = [];

  // ── FENCE ──
  if (/fence|fencing|boundary/i.test(lower)) {
    if (tb) {
      const h = /tall|high/.test(lower) ? 2 : 1.5;
      const thick = 0.12;
      const inset = 0.5;
      // 4 fence segments along terrain edges
      const w = tb.maxX - tb.minX - inset * 2;
      const d = tb.maxZ - tb.minZ - inset * 2;
      results.push(
        { name: 'Fence North', type: 'building', position: [tb.cx, h / 2, tb.minZ + inset], scale: [w, h, thick], dimensions: { width: w, height: h, depth: thick }, color: '#7a5a3a', materialName: 'Wood Fence' },
        { name: 'Fence South', type: 'building', position: [tb.cx, h / 2, tb.maxZ - inset], scale: [w, h, thick], dimensions: { width: w, height: h, depth: thick }, color: '#7a5a3a', materialName: 'Wood Fence' },
        { name: 'Fence West', type: 'building', position: [tb.minX + inset, h / 2, tb.cz], scale: [thick, h, d], dimensions: { width: thick, height: h, depth: d }, color: '#7a5a3a', materialName: 'Wood Fence' },
        { name: 'Fence East', type: 'building', position: [tb.maxX - inset, h / 2, tb.cz], scale: [thick, h, d], dimensions: { width: thick, height: h, depth: d }, color: '#7a5a3a', materialName: 'Wood Fence' },
      );
    } else {
      results.push({ name: 'Fence', type: 'building', position: [0, 0.75, 0], scale: [10, 1.5, 0.12], dimensions: { width: 10, height: 1.5, depth: 0.12 }, color: '#7a5a3a', materialName: 'Wood Fence' });
    }
    return results;
  }

  // ── GARAGE ──
  if (/garage|carport/i.test(lower)) {
    let pos: [number, number, number] = [0, 1.5, 0];
    if (targetFoundation) {
      pos = [targetFoundation.position[0] + targetFoundation.dimensions.width / 2 + 4, 1.5, targetFoundation.position[2]];
    } else if (tb) {
      pos = [tb.maxX - 5, 1.5, tb.maxZ - 5];
    }
    results.push(
      { name: 'Garage', type: 'building', position: pos, scale: [6, 3, 7], dimensions: { width: 6, height: 3, depth: 7 }, color: '#8a8a8a', materialName: 'Concrete' },
      { name: 'Garage Door', type: 'building', position: [pos[0], 1.25, pos[2] - 3.5], scale: [4.5, 2.5, 0.1], dimensions: { width: 4.5, height: 2.5, depth: 0.1 }, color: '#5a5a5a', materialName: 'Metal' },
    );
    return results;
  }

  // ── WALLS on foundation ──
  if (/wall/i.test(lower) && targetFoundation) {
    const f = targetFoundation;
    const fw = f.dimensions.width, fd = f.dimensions.depth;
    const h = parseFloat((lower.match(/(\d+(?:\.\d+)?)\s*m?\s*(?:tall|high)/)?.[1] || '3'));
    const baseY = f.position[1] + f.dimensions.height;
    const thick = 0.25;
    results.push(
      { name: 'Wall North', type: 'building', position: [f.position[0], baseY + h / 2, f.position[2] - fd / 2], scale: [fw, h, thick], dimensions: { width: fw, height: h, depth: thick }, color: '#d8d0c0', materialName: 'Plaster' },
      { name: 'Wall South', type: 'building', position: [f.position[0], baseY + h / 2, f.position[2] + fd / 2], scale: [fw, h, thick], dimensions: { width: fw, height: h, depth: thick }, color: '#d8d0c0', materialName: 'Plaster' },
      { name: 'Wall West', type: 'building', position: [f.position[0] - fw / 2, baseY + h / 2, f.position[2]], scale: [thick, h, fd], dimensions: { width: thick, height: h, depth: fd }, color: '#d8d0c0', materialName: 'Plaster' },
      { name: 'Wall East', type: 'building', position: [f.position[0] + fw / 2, baseY + h / 2, f.position[2]], scale: [thick, h, fd], dimensions: { width: thick, height: h, depth: fd }, color: '#d8d0c0', materialName: 'Plaster' },
    );
    return results;
  }

  // ── ROOF on foundation ──
  if (/roof/i.test(lower) && targetFoundation) {
    const f = targetFoundation;
    const wallH = 3;
    const roofH = 0.3;
    const baseY = f.position[1] + f.dimensions.height + wallH + roofH / 2;
    results.push({ name: 'Roof', type: 'building', position: [f.position[0], baseY, f.position[2]], scale: [f.dimensions.width + 1, roofH, f.dimensions.depth + 1], dimensions: { width: f.dimensions.width + 1, height: roofH, depth: f.dimensions.depth + 1 }, color: '#4a3a2a', materialName: 'Roof Tiles' });
    return results;
  }

  // ── PATH / WALKWAY ──
  if (/path|walkway|sidewalk/i.test(lower)) {
    let pos: [number, number, number] = [0, 0.025, 0];
    let pathLen = 15;
    if (targetFoundation && tb) {
      pos = [targetFoundation.position[0], 0.025, (targetFoundation.position[2] + tb.maxZ) / 2];
      pathLen = Math.abs(tb.maxZ - targetFoundation.position[2] - targetFoundation.dimensions.depth / 2);
    }
    results.push({ name: 'Walkway', type: 'building', position: pos, scale: [2, 0.05, pathLen], dimensions: { width: 2, height: 0.05, depth: pathLen }, color: '#b0a890', materialName: 'Stone Pavement' });
    return results;
  }

  // ── POOL ──
  if (/pool|swimming/i.test(lower)) {
    let pos: [number, number, number] = [0, -0.5, 0];
    if (targetFoundation) {
      pos = [targetFoundation.position[0], -0.5, targetFoundation.position[2] + targetFoundation.dimensions.depth / 2 + 5];
    } else if (tb) {
      pos = [tb.cx, -0.5, tb.cz + 5];
    }
    results.push({ name: 'Swimming Pool', type: 'building', position: pos, scale: [8, 1.5, 4], dimensions: { width: 8, height: 1.5, depth: 4 }, color: '#3a8aca', materialName: 'Pool Water' });
    return results;
  }

  // ── GARDEN ──
  if (/garden|flower|plant/i.test(lower)) {
    let pos: [number, number, number] = [0, 0.15, 0];
    if (targetFoundation) {
      pos = [targetFoundation.position[0] - targetFoundation.dimensions.width / 2 - 3, 0.15, targetFoundation.position[2]];
    }
    results.push({ name: 'Garden Bed', type: 'building', position: pos, scale: [4, 0.3, 6], dimensions: { width: 4, height: 0.3, depth: 6 }, color: '#3a5a2a', materialName: 'Garden Soil' });
    return results;
  }

  // ── DOOR ──
  if (/door/i.test(lower) && targetFoundation) {
    const f = targetFoundation;
    const baseY = f.position[1] + f.dimensions.height + 1.05;
    results.push({ name: 'Front Door', type: 'building', position: [f.position[0], baseY, f.position[2] - f.dimensions.depth / 2], scale: [1, 2.1, 0.08], dimensions: { width: 1, height: 2.1, depth: 0.08 }, color: '#5a3a1a', materialName: 'Wood' });
    return results;
  }

  // ── WINDOWS ──
  if (/window/i.test(lower) && targetFoundation) {
    const f = targetFoundation;
    const baseY = f.position[1] + f.dimensions.height + 1.8;
    const spacing = f.dimensions.width / 4;
    for (let i = 0; i < 3; i++) {
      const x = f.position[0] - f.dimensions.width / 2 + spacing * (i + 1);
      results.push({ name: `Window ${i + 1}`, type: 'building', position: [x, baseY, f.position[2] - f.dimensions.depth / 2], scale: [1.2, 1.4, 0.06], dimensions: { width: 1.2, height: 1.4, depth: 0.06 }, color: '#a0c8e8', materialName: 'Glass' });
    }
    return results;
  }

  // ── STAIRS ──
  if (/stair|steps/i.test(lower) && targetFoundation) {
    const f = targetFoundation;
    results.push({ name: 'Stairs', type: 'building', position: [f.position[0], f.position[1] + f.dimensions.height / 2, f.position[2] - f.dimensions.depth / 2 - 1.5], scale: [2, f.dimensions.height, 3], dimensions: { width: 2, height: f.dimensions.height, depth: 3 }, color: '#9a9a9a', materialName: 'Concrete' });
    return results;
  }

  // ── HOUSE / FULL BUILD ──
  if (/house|home|villa|building/i.test(lower)) {
    let w = 12, d = 10, wallH = 3;
    if (/villa|large|big/i.test(lower)) { w = 18; d = 14; wallH = 3.5; }
    if (/small|tiny|cottage/i.test(lower)) { w = 8; d = 7; wallH = 2.8; }

    // Parse explicit dims
    const dm = lower.match(/(\d+)\s*(?:x|×|by)\s*(\d+)/);
    if (dm) { w = parseFloat(dm[1]); d = parseFloat(dm[2]); }

    let baseX = 0, baseZ = 0, baseY = 0;
    if (targetFoundation) {
      baseX = targetFoundation.position[0]; baseZ = targetFoundation.position[2];
      baseY = targetFoundation.position[1] + targetFoundation.dimensions.height;
      w = targetFoundation.dimensions.width; d = targetFoundation.dimensions.depth;
    } else if (tb) {
      baseX = tb.cx; baseZ = tb.cz;
    }

    const thick = 0.25;
    results.push(
      { name: 'Wall North', type: 'building', position: [baseX, baseY + wallH / 2, baseZ - d / 2], scale: [w, wallH, thick], dimensions: { width: w, height: wallH, depth: thick }, color: '#e8e0d0', materialName: 'Plaster' },
      { name: 'Wall South', type: 'building', position: [baseX, baseY + wallH / 2, baseZ + d / 2], scale: [w, wallH, thick], dimensions: { width: w, height: wallH, depth: thick }, color: '#e8e0d0', materialName: 'Plaster' },
      { name: 'Wall West', type: 'building', position: [baseX - w / 2, baseY + wallH / 2, baseZ], scale: [thick, wallH, d], dimensions: { width: thick, height: wallH, depth: d }, color: '#e8e0d0', materialName: 'Plaster' },
      { name: 'Wall East', type: 'building', position: [baseX + w / 2, baseY + wallH / 2, baseZ], scale: [thick, wallH, d], dimensions: { width: thick, height: wallH, depth: d }, color: '#e8e0d0', materialName: 'Plaster' },
      { name: 'Roof Slab', type: 'building', position: [baseX, baseY + wallH + 0.15, baseZ], scale: [w + 1.5, 0.3, d + 1.5], dimensions: { width: w + 1.5, height: 0.3, depth: d + 1.5 }, color: '#4a3a2a', materialName: 'Roof' },
      { name: 'Floor Slab', type: 'building', position: [baseX, baseY + 0.05, baseZ], scale: [w, 0.1, d], dimensions: { width: w, height: 0.1, depth: d }, color: '#c0b8a0', materialName: 'Floor' },
      { name: 'Front Door', type: 'building', position: [baseX, baseY + 1.05, baseZ - d / 2], scale: [1.1, 2.1, 0.08], dimensions: { width: 1.1, height: 2.1, depth: 0.08 }, color: '#5a3a1a', materialName: 'Wood' },
    );
    return results;
  }

  // ── GENERIC FALLBACK ──
  let w = 5, h = 3, d = 5;
  const hm = lower.match(/(\d+(?:\.\d+)?)\s*m?\s*(?:tall|high)/);
  const wm = lower.match(/(\d+(?:\.\d+)?)\s*m?\s*(?:wide|width)/);
  if (hm) h = parseFloat(hm[1]);
  if (wm) w = parseFloat(wm[1]);
  let pos: [number, number, number] = [0, h / 2, 0];
  if (targetFoundation) {
    pos = [targetFoundation.position[0], targetFoundation.position[1] + targetFoundation.dimensions.height + h / 2, targetFoundation.position[2]];
  } else if (tb) {
    pos = [tb.cx, h / 2, tb.cz];
  }
  results.push({ name: prompt.substring(0, 25), type: 'ai-mesh', position: pos, scale: [w, h, d], dimensions: { width: w, height: h, depth: d }, color: '#8a9aaa', materialName: 'Default' });
  return results;
}
// ── AI model calls (local-first) ──

const LOCAL_SERVER = 'http://localhost:8100';

async function isLocalUp(): Promise<boolean> {
  try {
    const r = await fetch(`${LOCAL_SERVER}/health`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch { return false; }
}

export async function generateFromText(prompt: string, onProgress?: (msg: string) => void): Promise<AIGenerationResult> {
  // 1. Try local server
  if (await isLocalUp()) {
    try {
      onProgress?.('Generating with local AI (Shap-E)...');
      const res = await fetch(`${LOCAL_SERVER}/generate/text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = await res.json();
      if (data.success && data.modelUrl) {
        return { success: true, modelUrl: data.modelUrl, message: 'Generated locally!', modelSource: 'local' };
      }
    } catch { /* fall through to remote */ }
  }

  // 2. Fallback to HuggingFace
  for (const space of HF_SPACES) {
    try {
      onProgress?.(`Trying ${space.split('/')[1]}...`);
      const { Client } = await import('@gradio/client');
      const client = await Promise.race([
        Client.connect(space),
        new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 15000)),
      ]);
      for (const ep of ['/text_to_3d', '/run', '/predict']) {
        try {
          const result = await Promise.race([
            client.predict(ep, { prompt }),
            new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 60000)),
          ]);
          const d = result as { data: unknown[] };
          if (d?.data) {
            for (const item of d.data) {
              if (typeof item === 'string' && (item.endsWith('.glb') || item.endsWith('.gltf')))
                return { success: true, modelUrl: item, message: 'Generated!', modelSource: space };
              if (typeof item === 'object' && item !== null) {
                const o = item as Record<string, unknown>;
                if (typeof o.url === 'string') return { success: true, modelUrl: o.url, message: 'Generated!', modelSource: space };
              }
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('endpoint') || msg.includes('fn_index') || msg.includes('matching')) continue;
          break;
        }
      }
    } catch { continue; }
  }
  return { success: false, message: 'AI unavailable. Parametric model created.' };
}

export async function generateFromImage(imageBlob: Blob, onProgress?: (msg: string) => void): Promise<AIGenerationResult> {
  // Try local
  if (await isLocalUp()) {
    try {
      onProgress?.('Analyzing image locally...');
      const formData = new FormData();
      formData.append('file', imageBlob);
      const res = await fetch(`${LOCAL_SERVER}/generate/image`, {
        method: 'POST', body: formData,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = await res.json();
      if (data.success && data.modelUrl) {
        return { success: true, modelUrl: data.modelUrl, message: 'From image!', modelSource: 'local' };
      }
    } catch { /* fall through */ }
  }
  onProgress?.('Image-to-3D not available yet.');
  return { success: false, message: 'Image-to-3D coming soon.' };
}

// ── Response generation ──

export function generateAssistantResponse(prompt: string, objectsCreated: number, objects: SceneObject[], hasImages: boolean): string {
  const terrain = findTerrain(objects);
  const foundations = findFoundations(objects);
  let r = '';

  if (hasImages) r += '📸 Analyzed your reference image. ';
  if (objectsCreated > 1) r += `✅ Created ${objectsCreated} objects`;
  else if (objectsCreated === 1) r += '✅ Object created';

  if (terrain) r += ' on your imported land';
  if (foundations.length > 0 && /wall|house|roof|door|window|build/i.test(prompt)) r += ', built on the existing foundation';
  r += '.\n\n';

  if (/fence/i.test(prompt) && terrain) r += '🏗️ Fence segments placed along all 4 edges of your property.\n';
  if (/house|home|villa/i.test(prompt)) r += '🏠 Complete structure with walls, roof, floor & front door. Select individual parts to customize.\n';
  if (/garage/i.test(prompt)) r += '🚗 Garage placed beside the main structure with a roll-up door.\n';
  if (/wall/i.test(prompt)) r += '🧱 4 walls placed on the foundation perimeter.\n';
  if (/path|walk/i.test(prompt)) r += '🚶 Walkway connecting to the property edge.\n';
  if (/pool/i.test(prompt)) r += '🏊 Pool placed in the backyard area.\n';
  if (/garden/i.test(prompt)) r += '🌿 Garden bed placed alongside the structure.\n';

  r += '\n💡 **Tip:** Select any part → adjust exact dimensions in the Inspector panel (right side).';
  return r;
}
