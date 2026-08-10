import { useCallback, useState, useMemo, useRef, type ChangeEvent } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import {
  computeBoundingBox,
  boxesOverlap2D,
  computeNearestNeighbors,
  computeClearanceDistances,
  isRealisticScale,
} from '../../utils/spatialEngine';
import type { SceneObject } from '../../types/scene';
import SceneExplorer from './SceneExplorer';
import EnvironmentEditor from './EnvironmentEditor';

function NumberInput({ label, value, onChange, unit = 'm' }: {
  label: string; value: number; onChange: (v: number) => void; unit?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const focused = draft !== null;
  const displayValue = draft ?? value.toFixed(2);

  return (
    <div className={`bg-black/20 border rounded p-[8px] flex flex-col transition-all duration-200 ${focused ? 'border-primary/40' : 'border-white/5'}`}>
      <span className="text-on-surface-variant font-geist text-[10px] font-semibold tracking-widest mb-[4px]">{label}</span>
      <div className="flex items-end justify-between">
        <input type="text" className="value-input" value={displayValue}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setDraft(value.toFixed(2))}
          onBlur={() => { const p = parseFloat(displayValue); setDraft(null); if (!isNaN(p)) onChange(p); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
        <span className="text-on-surface-variant/50 font-geist text-[10px] font-semibold tracking-widest ml-[4px]">{unit}</span>
      </div>
    </div>
  );
}

function DimensionRow({ label, value, onChange, unit = 'm' }: {
  label: string; value: number; onChange: (v: number) => void; unit?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const focused = draft !== null;
  const displayValue = draft ?? value.toFixed(2);

  return (
    <div className={`flex items-center justify-between bg-black/20 border rounded px-[8px] py-[6px] transition-all duration-200 ${focused ? 'border-primary/40' : 'border-white/5'}`}>
      <span className="text-on-surface-variant font-geist text-[10px] font-semibold tracking-widest w-[40px]">{label}</span>
      <input type="text" className="value-input flex-1 text-right" value={displayValue}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => setDraft(value.toFixed(2))}
        onBlur={() => { const p = parseFloat(displayValue); setDraft(null); if (!isNaN(p) && p > 0) onChange(p); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
      <span className="text-on-surface-variant/50 font-geist text-[10px] font-semibold tracking-widest ml-[8px] w-[20px] text-right">{unit}</span>
    </div>
  );
}

function SectionHeader({ title, isOpen, onToggle }: { title: string; isOpen: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} className="flex items-center justify-between w-full text-on-surface-variant font-geist text-[10px] font-semibold tracking-[0.15em] uppercase hover:text-on-surface transition-colors">
      <span>{title}</span>
      <span className={`icon text-[16px] transition-transform duration-300 ${isOpen ? '' : '-rotate-90'}`}>expand_more</span>
    </button>
  );
}

function SpatialInfoSection({ sel, objects, isOpen, onToggle }: {
  sel: SceneObject;
  objects: SceneObject[];
  isOpen: boolean;
  onToggle: () => void;
}) {
  const terrain = objects.find((o) => o.type === 'terrain');

  const spatialInfo = useMemo(() => {
    const bbox = computeBoundingBox(sel);
    const overlaps = objects.filter((o) => {
      if (o.id === sel.id || o.type === 'terrain' || !o.visible) return false;
      const otherBbox = computeBoundingBox(o);
      return boxesOverlap2D(bbox, otherBbox, 0);
    });

    let insideTerrain = true;
    if (terrain) {
      const tBbox = terrain.footprint && terrain.footprint.length >= 3
        ? (() => {
            const [px, , pz] = terrain.position;
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (const [fx, fz] of terrain.footprint!) {
              const wx = px + fx;
              const wz = pz + fz;
              minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
              minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
            }
            return { minX, maxX, minZ, maxZ, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 };
          })()
        : (() => {
            const tb = computeBoundingBox(terrain);
            return { minX: tb.minX, maxX: tb.maxX, minZ: tb.minZ, maxZ: tb.maxZ, centerX: tb.centerX, centerZ: tb.centerZ };
          })();
      insideTerrain = bbox.minX >= tBbox.minX && bbox.maxX <= tBbox.maxX && bbox.minZ >= tBbox.minZ && bbox.maxZ <= tBbox.maxZ;
    }

    const distToEdges = terrain
      ? (() => {
          const tBbox = terrain.footprint && terrain.footprint.length >= 3
            ? (() => {
                const [px, , pz] = terrain.position;
                let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
                for (const [fx, fz] of terrain.footprint!) {
                  minX = Math.min(minX, px + fx); maxX = Math.max(maxX, px + fx);
                  minZ = Math.min(minZ, pz + fz); maxZ = Math.max(maxZ, pz + fz);
                }
                return { minX, maxX, minZ, maxZ };
              })()
            : (() => {
                const tb = computeBoundingBox(terrain);
                return { minX: tb.minX, maxX: tb.maxX, minZ: tb.minZ, maxZ: tb.maxZ };
              })();
          return {
            north: Math.round((tBbox.maxZ - bbox.maxZ) * 100) / 100,
            south: Math.round((bbox.minZ - tBbox.minZ) * 100) / 100,
            east: Math.round((tBbox.maxX - bbox.maxX) * 100) / 100,
            west: Math.round((bbox.minX - tBbox.minX) * 100) / 100,
          };
        })()
      : null;

    const nearest = computeNearestNeighbors(sel, objects, 3);
    const clearances = computeClearanceDistances(sel, objects);
    const realistic = isRealisticScale(sel);

    return { bbox, overlaps, insideTerrain, distToEdges, nearest, clearances, realistic };
  }, [sel, objects, terrain]);

  return (
    <div className="space-y-[16px]">
      <div className="w-full h-px bg-white/5" />
      <SectionHeader title="Spatial Awareness" isOpen={isOpen} onToggle={onToggle} />
      {isOpen && (
        <div className="bg-black/20 border border-white/5 rounded-lg p-[12px] space-y-[8px]">
          {/* Overlap warnings */}
          {spatialInfo.overlaps.length > 0 && (
            <div className="flex items-start gap-[6px] text-error/80">
              <span className="icon text-[14px] mt-[1px]">warning</span>
              <div>
                <span className="font-geist text-[11px] font-medium">Overlaps with:</span>
                <div className="font-geist text-[10px] text-error/60">
                  {spatialInfo.overlaps.map((o) => o.name).join(', ')}
                </div>
              </div>
            </div>
          )}

          {/* Outside terrain warning */}
          {!spatialInfo.insideTerrain && (
            <div className="flex items-start gap-[6px] text-error/80">
              <span className="icon text-[14px] mt-[1px]">warning</span>
              <span className="font-geist text-[11px] font-medium">Outside land boundary</span>
            </div>
          )}

          {/* Scale realism */}
          {!spatialInfo.realistic && (
            <div className="flex items-start gap-[6px] text-amber-400/80">
              <span className="icon text-[14px] mt-[1px]">straighten</span>
              <span className="font-geist text-[11px] font-medium">Scale may be unrealistic</span>
            </div>
          )}

          {/* Distance to edges */}
          {spatialInfo.distToEdges && (
            <>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant font-geist text-[10px]">Dist. to North edge</span>
                <span className="font-mono text-[11px] text-on-surface">{spatialInfo.distToEdges.north}m</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant font-geist text-[10px]">Dist. to South edge</span>
                <span className="font-mono text-[11px] text-on-surface">{spatialInfo.distToEdges.south}m</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant font-geist text-[10px]">Dist. to East edge</span>
                <span className="font-mono text-[11px] text-on-surface">{spatialInfo.distToEdges.east}m</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-on-surface-variant font-geist text-[10px]">Dist. to West edge</span>
                <span className="font-mono text-[11px] text-on-surface">{spatialInfo.distToEdges.west}m</span>
              </div>
            </>
          )}

          {/* Nearest neighbors */}
          {spatialInfo.nearest.length > 0 && (
            <>
              <div className="border-t border-white/5 pt-[6px] mt-[4px]">
                <span className="text-on-surface-variant font-geist text-[10px] font-medium">Nearest Objects</span>
              </div>
              {spatialInfo.nearest.map((n) => (
                <div key={n.id} className="flex justify-between items-center">
                  <span className="text-on-surface-variant font-geist text-[10px]">{n.name} ({n.direction})</span>
                  <span className="font-mono text-[10px] text-on-surface-variant/70">{n.centerDistance}m</span>
                </div>
              ))}
            </>
          )}

          {/* Clearance distances */}
          {Object.keys(spatialInfo.clearances).length > 0 && (
            <>
              <div className="border-t border-white/5 pt-[6px] mt-[4px]">
                <span className="text-on-surface-variant font-geist text-[10px] font-medium">Edge Clearances</span>
              </div>
              {Object.entries(spatialInfo.clearances).slice(0, 3).map(([id, dist]) => {
                const name = objects.find((o) => o.id === id)?.name || id;
                return (
                  <div key={id} className="flex justify-between items-center">
                    <span className="text-on-surface-variant font-geist text-[10px] truncate max-w-[120px]">{name}</span>
                    <span className="font-mono text-[10px] text-on-surface-variant/70">{dist}m</span>
                  </div>
                );
              })}
            </>
          )}

          {/* Bounding box */}
          <div className="flex justify-between items-center border-t border-white/5 pt-[6px] mt-[4px]">
            <span className="text-on-surface-variant font-geist text-[10px]">World BBox (W×H×D)</span>
            <span className="font-mono text-[10px] text-on-surface-variant/70">
              {spatialInfo.bbox.width.toFixed(1)}×{spatialInfo.bbox.height.toFixed(1)}×{spatialInfo.bbox.depth.toFixed(1)}m
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InspectorPanel() {
  const shouldReduceMotion = useReducedMotion();
  const textureInputRef = useRef<HTMLInputElement>(null);
  const inspectorMode = useUIStore((s) => s.inspectorMode);
  const setInspectorMode = useUIStore((s) => s.setInspectorMode);
  const snapSettings = useUIStore((s) => s.snapSettings);
  const setSnapSettings = useUIStore((s) => s.setSnapSettings);
  const transformSpace = useUIStore((s) => s.transformSpace);
  const setTransformSpace = useUIStore((s) => s.setTransformSpace);
  const workspacePanelTab = useUIStore((s) => s.workspacePanelTab);
  const setWorkspacePanelTab = useUIStore((s) => s.setWorkspacePanelTab);
  const workspacePanelOpen = useUIStore((s) => s.workspacePanelOpen);
  const setWorkspacePanelOpen = useUIStore((s) => s.setWorkspacePanelOpen);
  const setFileOperation = useUIStore((s) => s.setFileOperation);
  const selectedObjectIds = useSceneStore((s) => s.selectedObjectIds);
  const objects = useSceneStore((s) => s.objects);
  const updateObjects = useSceneStore((s) => s.updateObjects);
  const updateObject = useSceneStore((s) => s.updateObject);

  const [transformOpen, setTransformOpen] = useState(true);
  const [snappingOpen, setSnappingOpen] = useState(false);
  const [dimensionsOpen, setDimensionsOpen] = useState(true);
  const [materialOpen, setMaterialOpen] = useState(true);
  const [spatialOpen, setSpatialOpen] = useState(true);
  const [metricsViewActive, setMetricsViewActive] = useState(true);

  const sels = objects.filter((o) => selectedObjectIds.includes(o.id));
  const sel = sels.length === 1 ? sels[0] : null;
  const isMulti = sels.length > 1;

  const handlePos = useCallback((axis: 0|1|2, v: number) => {
    if (!sel) return;
    const p: [number,number,number] = [...sel.position]; p[axis] = v;
    updateObject(sel.id, { position: p });
  }, [sel, updateObject]);

  const handleRot = useCallback((axis: 0|1|2, v: number) => {
    if (!sel) return;
    const r: [number,number,number] = [...sel.rotation];
    r[axis] = v * Math.PI / 180; // Convert degrees to radians
    updateObject(sel.id, { rotation: r });
  }, [sel, updateObject]);

  const handleDim = useCallback((dim: 'width'|'height'|'depth', v: number) => {
    if (!sel) return;
    const nd = { ...sel.dimensions, [dim]: v };
    if (sel.type === 'osm-building' || sel.type === 'terrain' || sel.type === 'part') {
      updateObject(sel.id, { dimensions: nd });
    } else {
      updateObject(sel.id, { dimensions: nd, scale: [nd.width, nd.height, nd.depth] });
    }
  }, [sel, updateObject]);

  const handleScale = useCallback((axis: 0|1|2, v: number) => {
    if (!sel) return;
    const s: [number,number,number] = [...sel.scale]; s[axis] = v;
    updateObject(sel.id, { scale: s });
  }, [sel, updateObject]);

  const handleColor = useCallback((color: string) => {
    if (sels.length === 0) return;
    updateObjects(selectedObjectIds, { material: { ...sels[0].material, color } });
  }, [sels, selectedObjectIds, updateObjects]);

  const handleOpacity = useCallback((opacity: number) => {
    if (sels.length === 0) return;
    updateObjects(selectedObjectIds, { material: { ...sels[0].material, opacity } });
  }, [sels, selectedObjectIds, updateObjects]);

  const handleSurfaceProperty = useCallback((property: 'roughness' | 'metalness', value: number) => {
    if (sels.length === 0) return;
    updateObjects(selectedObjectIds, { material: { ...sels[0].material, [property]: value } });
  }, [sels, selectedObjectIds, updateObjects]);

  const handleTexture = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || sels.length === 0) return;
    if (!file.type.startsWith('image/')) {
      setFileOperation({ status: 'error', message: 'Choose a PNG, JPG, or WebP texture image.' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFileOperation({ status: 'error', message: 'Texture is larger than 12 MB. Optimize it before importing.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      updateObjects(selectedObjectIds, {
        material: {
          ...sels[0].material,
          textureUrl: reader.result,
          textureName: file.name,
          textureRepeat: sels[0].material.textureRepeat ?? [1, 1],
        },
      });
      setFileOperation({ status: 'success', message: `${file.name} applied to ${selectedObjectIds.length} object${selectedObjectIds.length === 1 ? '' : 's'}` });
    };
    reader.onerror = () => setFileOperation({ status: 'error', message: 'Texture file could not be read.' });
    reader.readAsDataURL(file);
  }, [selectedObjectIds, sels, setFileOperation, updateObjects]);

  const removeTexture = useCallback(() => {
    if (sels.length === 0) return;
    const material = { ...sels[0].material };
    delete material.textureUrl;
    delete material.textureName;
    delete material.textureRepeat;
    updateObjects(selectedObjectIds, { material });
    setFileOperation({ status: 'success', message: 'Texture removed' });
  }, [selectedObjectIds, sels, setFileOperation, updateObjects]);

  return (
    <>
      <AnimatePresence initial={false}>
      {workspacePanelOpen && (
      <motion.aside
        key="workspace-panel"
        initial={{ opacity: 0, x: 300 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 300 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.34, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-auto absolute right-0 top-0 bottom-0 w-[300px] max-[900px]:left-[72px] max-[900px]:right-[8px] max-[900px]:top-auto max-[900px]:bottom-[82px] max-[900px]:h-[260px] max-[900px]:w-auto"
        aria-label="Jaza Workspace"
      >
      <div className="h-full flex flex-col overflow-hidden bg-surface/95 backdrop-blur-2xl border-l border-white/10 shadow-[-12px_0_40px_rgba(0,0,0,0.28)] max-[900px]:rounded-xl max-[900px]:border">
        <div className="px-[13px] py-[11px] flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="font-geist text-[13px] font-semibold text-on-surface">Jaza Workspace</h2>
            <p className="font-geist text-[9px] tracking-[0.12em] uppercase text-on-surface-variant/35">Real-space scene editor</p>
          </div>
          <div className="flex items-center gap-[6px]">
            {workspacePanelTab === 'properties' && <div className="flex bg-black/20 rounded-md p-[3px]">
              {(['casual','pro'] as const).map(m => (
                <button key={m} onClick={() => setInspectorMode(m)} className={`px-[7px] py-[3px] rounded font-geist text-[9px] font-medium tracking-wide transition-all duration-200 ${inspectorMode === m ? 'bg-surface-variant text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'}`}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </button>
              ))}
            </div>}
            <button
              type="button"
              onClick={() => setWorkspacePanelOpen(false)}
              className="w-[27px] h-[27px] rounded-md flex items-center justify-center text-on-surface-variant/45 hover:text-on-surface hover:bg-white/7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
              aria-label="Hide Workspace panel"
              title="Hide Workspace panel"
            >
              <span className="icon text-[17px]">right_panel_close</span>
            </button>
          </div>
        </div>
        <div className="mx-[8px] mb-[7px] p-[3px] rounded-lg bg-black/20 border border-white/5 grid grid-cols-3 gap-[2px] shrink-0" role="tablist" aria-label="Workspace panels">
          {([
            { id: 'workspace' as const, label: 'Scene', icon: 'account_tree' },
            { id: 'properties' as const, label: 'Properties', icon: 'tune' },
            { id: 'environment' as const, label: 'World', icon: 'wb_twilight' },
          ]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={workspacePanelTab === tab.id}
              onClick={() => setWorkspacePanelTab(tab.id)}
              className={`h-[30px] rounded-md flex items-center justify-center gap-[5px] font-geist text-[9px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors ${workspacePanelTab === tab.id ? 'bg-surface-container-high text-primary shadow-sm' : 'text-on-surface-variant/45 hover:text-on-surface hover:bg-white/4'}`}
            >
              <span className="icon text-[14px]">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {workspacePanelTab === 'workspace' ? (
          <SceneExplorer />
        ) : workspacePanelTab === 'environment' ? (
          <EnvironmentEditor />
        ) : <>
        <div className="p-[16px] overflow-y-auto flex-1 flex flex-col gap-[24px]">
          {inspectorMode === 'pro' && (
            <div className="space-y-[16px]">
              <SectionHeader title="Grid & Snapping" isOpen={snappingOpen} onToggle={() => setSnappingOpen(!snappingOpen)} />
              <AnimatePresence>
                {snappingOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden space-y-[12px]">
                    <div className="flex items-center justify-between bg-black/20 border border-white/5 rounded px-[12px] py-[8px]">
                      <span className="font-geist text-[12px] text-on-surface-variant font-medium">Enable Snapping</span>
                      <button onClick={() => setSnapSettings({ enabled: !snapSettings.enabled })} className={`w-[36px] h-[20px] rounded-full transition-colors relative ${snapSettings.enabled ? 'bg-primary' : 'bg-white/10'}`}>
                        <div className={`absolute top-[2px] w-[16px] h-[16px] rounded-full bg-white transition-all shadow-sm ${snapSettings.enabled ? 'left-[18px]' : 'left-[2px]'}`} />
                      </button>
                    </div>
                    {snapSettings.enabled && (
                      <div className="grid grid-cols-3 gap-[8px]">
                        <NumberInput label="MOVE" value={snapSettings.translate} unit="m" onChange={(v) => setSnapSettings({ translate: v })} />
                        <NumberInput label="ROTATE" value={snapSettings.rotate} unit="°" onChange={(v) => setSnapSettings({ rotate: v })} />
                        <NumberInput label="SCALE" value={snapSettings.scale} unit="x" onChange={(v) => setSnapSettings({ scale: v })} />
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-[5px] rounded-lg bg-black/20 border border-white/5 p-[4px]">
                      {(['world', 'local'] as const).map((space) => (
                        <button
                          type="button"
                          key={space}
                          onClick={() => setTransformSpace(space)}
                          className={`h-[28px] rounded-md font-geist text-[10px] capitalize transition-colors ${transformSpace === space ? 'bg-surface-container-high text-primary' : 'text-on-surface-variant/50 hover:text-on-surface'}`}
                        >
                          {space} axes
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="w-full h-px bg-white/5" />
            </div>
          )}
          
          <AnimatePresence mode="wait">
            {sel ? (
              <motion.div key={sel.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex flex-col gap-[24px]">
                <div className="flex items-center gap-[8px]">
                  <span className="icon text-primary text-[18px]">{sel.type === 'terrain' ? 'landscape' : sel.type === 'osm-building' ? 'apartment' : sel.type === 'imported-model' ? 'deployed_code' : sel.type === 'ai-mesh' ? 'auto_awesome' : sel.type === 'human-scale' ? 'person' : 'view_in_ar'}</span>
                  <input
                    key={sel.id}
                    defaultValue={sel.name}
                    aria-label="Object name"
                    onBlur={(event) => {
                      const name = event.target.value.trim();
                      if (name && name !== sel.name) updateObject(sel.id, { name });
                      else event.target.value = sel.name;
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                      if (event.key === 'Escape') {
                        event.currentTarget.value = sel.name;
                        event.currentTarget.blur();
                      }
                    }}
                    className="font-geist text-[13px] text-on-surface min-w-0 flex-1 bg-transparent border-b border-transparent hover:border-white/10 focus:border-primary/50 outline-none py-[2px]"
                  />
                  {sel.locked && <span className="icon text-[14px] text-amber-300/70" title="Locked">lock</span>}
                </div>

                {/* === MEASUREMENTS (always visible) === */}
                <div className="bg-black/20 border border-primary/20 shadow-[0_0_15px_rgba(173,198,255,0.05)] rounded-lg p-[12px] space-y-[8px]">
                  <div className="flex items-center gap-[6px] mb-[4px]">
                    <span className="icon text-primary text-[14px]">straighten</span>
                    <span className="font-geist text-[10px] font-semibold tracking-[0.15em] text-primary uppercase">Measurements</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-white/5 pb-[6px]">
                    <span className="text-on-surface-variant font-geist text-[11px]">Width</span>
                    <span className="font-mono text-[12px] text-on-surface font-medium">{sel.dimensions.width.toFixed(2)} m</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-white/5 pb-[6px]">
                    <span className="text-on-surface-variant font-geist text-[11px]">Height</span>
                    <span className="font-mono text-[12px] text-on-surface font-medium">{sel.dimensions.height.toFixed(2)} m</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-white/5 pb-[6px]">
                    <span className="text-on-surface-variant font-geist text-[11px]">Depth</span>
                    <span className="font-mono text-[12px] text-on-surface font-medium">{sel.dimensions.depth.toFixed(2)} m</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-on-surface-variant font-geist text-[11px]">Position</span>
                    <span className="font-mono text-[11px] text-on-surface-variant">{sel.position[0].toFixed(1)}, {sel.position[1].toFixed(1)}, {sel.position[2].toFixed(1)} m</span>
                  </div>
                </div>

                <div className="space-y-[16px]">
                  <SectionHeader title="Position & Rotation" isOpen={transformOpen} onToggle={() => setTransformOpen(!transformOpen)} />
                  {transformOpen && (
                    <div className="space-y-[12px]">
                      <div className="grid grid-cols-3 gap-[8px]">
                        <NumberInput label="POS X" value={sel.position[0]} onChange={(v) => handlePos(0, v)} />
                        <NumberInput label="POS Y" value={sel.position[1]} onChange={(v) => handlePos(1, v)} />
                        <NumberInput label="POS Z" value={sel.position[2]} onChange={(v) => handlePos(2, v)} />
                      </div>
                      <div className="grid grid-cols-3 gap-[8px]">
                        <NumberInput label="ROT X" value={sel.rotation[0] * 180 / Math.PI} unit="°" onChange={(v) => handleRot(0, v)} />
                        <NumberInput label="ROT Y" value={sel.rotation[1] * 180 / Math.PI} unit="°" onChange={(v) => handleRot(1, v)} />
                        <NumberInput label="ROT Z" value={sel.rotation[2] * 180 / Math.PI} unit="°" onChange={(v) => handleRot(2, v)} />
                      </div>
                      {inspectorMode === 'pro' && (
                        <div className="grid grid-cols-3 gap-[8px]">
                          <NumberInput label="SCL X" value={sel.scale[0]} unit="x" onChange={(v) => handleScale(0, v)} />
                          <NumberInput label="SCL Y" value={sel.scale[1]} unit="x" onChange={(v) => handleScale(1, v)} />
                          <NumberInput label="SCL Z" value={sel.scale[2]} unit="x" onChange={(v) => handleScale(2, v)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="w-full h-px bg-white/5" />
                {inspectorMode === 'pro' && <>
                  <div className="space-y-[16px]">
                    <SectionHeader title="Size (meters)" isOpen={dimensionsOpen} onToggle={() => setDimensionsOpen(!dimensionsOpen)} />
                    {dimensionsOpen && <div className="space-y-[8px]">
                      <DimensionRow label="W" value={sel.dimensions.width} onChange={(v) => handleDim('width', v)} />
                      <DimensionRow label="H" value={sel.dimensions.height} onChange={(v) => handleDim('height', v)} />
                      <DimensionRow label="D" value={sel.dimensions.depth} onChange={(v) => handleDim('depth', v)} />
                    </div>}
                  </div>
                  <div className="w-full h-px bg-white/5" />
                  
                  {(sel.type === 'terrain' || sel.type === 'osm-building') && (() => {
                    // Calculate true area using shoelace formula if footprint exists
                    let area = sel.dimensions.width * sel.dimensions.depth;
                    if (sel.footprint && sel.footprint.length >= 3) {
                      let calcArea = 0;
                      for (let i = 0; i < sel.footprint.length; i++) {
                        const j = (i + 1) % sel.footprint.length;
                        calcArea += sel.footprint[i][0] * sel.footprint[j][1];
                        calcArea -= sel.footprint[j][0] * sel.footprint[i][1];
                      }
                      area = Math.abs(calcArea / 2);
                    }
                    
                    return (
                    <>
                      <div className="space-y-[16px]">
                        <div className="flex items-center justify-between w-full text-on-surface-variant font-geist text-[10px] font-semibold tracking-[0.15em] uppercase">
                          <span>Area & Metrics View</span>
                          <button 
                            onClick={() => setMetricsViewActive(!metricsViewActive)}
                            className={`icon text-[18px] transition-colors ${metricsViewActive ? 'text-primary drop-shadow-[0_0_8px_rgba(173,198,255,0.5)]' : 'hover:text-on-surface'}`}
                            title={metricsViewActive ? "Hide Metrics" : "View Area Metrics"}
                          >
                            {metricsViewActive ? 'visibility' : 'visibility_off'}
                          </button>
                        </div>
                        <AnimatePresence>
                          {metricsViewActive && (
                            <motion.div 
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="bg-black/20 border border-primary/20 shadow-[0_0_15px_rgba(173,198,255,0.05)] rounded-lg p-[12px] space-y-[12px] overflow-hidden"
                            >
                              <div className="flex justify-between items-center border-b border-white/5 pb-[8px]">
                                <span className="text-on-surface-variant font-geist text-[11px]">Est. Area</span>
                                <span className="font-mono text-[13px] text-primary font-semibold">{area.toFixed(2)} m²</span>
                              </div>
                              <div className="flex justify-between items-center border-b border-white/5 pb-[8px]">
                                <span className="text-on-surface-variant font-geist text-[11px]">Length (Depth)</span>
                                <span className="font-mono text-[12px] text-on-surface">{sel.dimensions.depth.toFixed(2)} m</span>
                              </div>
                              <div className="flex justify-between items-center border-b border-white/5 pb-[8px]">
                                <span className="text-on-surface-variant font-geist text-[11px]">Width</span>
                                <span className="font-mono text-[12px] text-on-surface">{sel.dimensions.width.toFixed(2)} m</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-on-surface-variant font-geist text-[11px]">Height</span>
                                <span className="font-mono text-[12px] text-on-surface">{sel.dimensions.height.toFixed(2)} m</span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                      <div className="w-full h-px bg-white/5" />
                    </>
                  )})()}
                </>}
                <div className="space-y-[16px]">
                  <SectionHeader title="Material" isOpen={materialOpen} onToggle={() => setMaterialOpen(!materialOpen)} />
                  {materialOpen && (
                    <div className="space-y-[12px]">
                      {/* Color Picker */}
                      <div className="flex items-center justify-between bg-black/20 border border-white/5 rounded px-[12px] py-[8px]">
                        <span className="font-geist text-[12px] text-on-surface-variant font-medium">Color</span>
                        <div className="flex items-center gap-[8px]">
                          <span className="font-mono text-[10px] text-on-surface-variant/50 uppercase">{sel.material.color}</span>
                          <input
                            type="color"
                            value={sel.material.color}
                            onChange={(e) => handleColor(e.target.value)}
                            className="w-[24px] h-[24px] rounded cursor-pointer bg-transparent border-0 p-0"
                          />
                        </div>
                      </div>
                      
                      {/* Opacity Slider */}
                      <div className="bg-black/20 border border-white/5 rounded px-[12px] py-[8px]">
                        <div className="flex items-center justify-between mb-[8px]">
                          <span className="font-geist text-[12px] text-on-surface-variant font-medium">Opacity</span>
                          <span className="font-mono text-[10px] text-on-surface-variant/50">
                            {((sel.material.opacity ?? 1) * 100).toFixed(0)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0" max="1" step="0.05"
                          value={sel.material.opacity ?? 1}
                          onChange={(e) => handleOpacity(parseFloat(e.target.value))}
                          className="w-full accent-primary h-[4px] rounded-lg appearance-none bg-white/10"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-[8px]">
                        <label className="bg-black/20 border border-white/5 rounded px-[9px] py-[8px]">
                          <span className="flex items-center justify-between mb-[7px] font-geist text-[10px] text-on-surface-variant">
                            <span>Roughness</span>
                            <span className="font-mono text-[9px] text-on-surface-variant/45">{(sel.material.roughness ?? 0.65).toFixed(2)}</span>
                          </span>
                          <input type="range" min="0" max="1" step="0.05" value={sel.material.roughness ?? 0.65} onChange={(event) => handleSurfaceProperty('roughness', Number(event.target.value))} className="w-full accent-primary h-[3px] appearance-none rounded bg-white/10" />
                        </label>
                        <label className="bg-black/20 border border-white/5 rounded px-[9px] py-[8px]">
                          <span className="flex items-center justify-between mb-[7px] font-geist text-[10px] text-on-surface-variant">
                            <span>Metal</span>
                            <span className="font-mono text-[9px] text-on-surface-variant/45">{(sel.material.metalness ?? 0.05).toFixed(2)}</span>
                          </span>
                          <input type="range" min="0" max="1" step="0.05" value={sel.material.metalness ?? 0.05} onChange={(event) => handleSurfaceProperty('metalness', Number(event.target.value))} className="w-full accent-primary h-[3px] appearance-none rounded bg-white/10" />
                        </label>
                      </div>

                      <input ref={textureInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleTexture} className="hidden" />
                      <div className="rounded-lg bg-black/20 border border-white/5 px-[10px] py-[9px]">
                        <div className="flex items-center gap-[8px]">
                          <span className="w-[28px] h-[28px] rounded-md border border-white/8 bg-surface-container flex items-center justify-center overflow-hidden shrink-0">
                            {sel.material.textureUrl ? <img src={sel.material.textureUrl} alt="" className="w-full h-full object-cover" /> : <span className="icon text-[15px] text-on-surface-variant/35">texture</span>}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-geist text-[10px] text-on-surface">{sel.material.textureName ?? 'No texture map'}</span>
                            <span className="block font-geist text-[9px] text-on-surface-variant/35">PNG · JPG · WebP</span>
                          </span>
                          {sel.material.textureUrl && <button type="button" onClick={removeTexture} className="icon text-[14px] text-error/60 hover:text-error focus-visible:outline-none" title="Remove texture">close</button>}
                          <button type="button" onClick={() => textureInputRef.current?.click()} className="h-[28px] px-[8px] rounded-md bg-white/5 hover:bg-primary/10 font-geist text-[9px] text-on-surface-variant hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors">Choose</button>
                        </div>
                        {sel.material.textureUrl && (
                          <label className="mt-[9px] flex items-center gap-[8px]">
                            <span className="font-geist text-[9px] text-on-surface-variant/50">Tile</span>
                            <input
                              type="range"
                              min="0.25"
                              max="8"
                              step="0.25"
                              value={sel.material.textureRepeat?.[0] ?? 1}
                              onChange={(event) => {
                                const repeat = Number(event.target.value);
                                updateObject(sel.id, { material: { ...sel.material, textureRepeat: [repeat, repeat] } });
                              }}
                              className="flex-1 accent-primary h-[3px] appearance-none rounded bg-white/10"
                            />
                            <span className="w-[28px] text-right font-mono text-[9px] text-on-surface-variant/45">{(sel.material.textureRepeat?.[0] ?? 1).toFixed(1)}×</span>
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                {sel.type !== 'terrain' && <SpatialInfoSection sel={sel} objects={objects} isOpen={spatialOpen} onToggle={() => setSpatialOpen(!spatialOpen)} />}
              </motion.div>
            ) : isMulti ? (
              <motion.div key="multi" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="flex flex-col gap-[24px]">
                <div className="flex items-center gap-[8px]">
                  <span className="icon text-primary text-[18px]">layers</span>
                  <span className="font-geist text-[13px] text-on-surface truncate flex-1">{sels.length} Objects Selected</span>
                </div>
                <div className="w-full h-px bg-white/5" />
                <div className="space-y-[16px]">
                  <SectionHeader title="Material (Batch Edit)" isOpen={materialOpen} onToggle={() => setMaterialOpen(!materialOpen)} />
                  {materialOpen && (
                    <div className="space-y-[12px]">
                      {/* Color Picker */}
                      <div className="flex items-center justify-between bg-black/20 border border-white/5 rounded px-[12px] py-[8px]">
                        <span className="font-geist text-[12px] text-on-surface-variant font-medium">Color</span>
                        <div className="flex items-center gap-[8px]">
                          <span className="font-mono text-[10px] text-on-surface-variant/50 uppercase">{sels[0].material.color}</span>
                          <input
                            type="color"
                            value={sels[0].material.color}
                            onChange={(e) => handleColor(e.target.value)}
                            className="w-[24px] h-[24px] rounded cursor-pointer bg-transparent border-0 p-0"
                          />
                        </div>
                      </div>
                      
                      {/* Opacity Slider */}
                      <div className="bg-black/20 border border-white/5 rounded px-[12px] py-[8px]">
                        <div className="flex items-center justify-between mb-[8px]">
                          <span className="font-geist text-[12px] text-on-surface-variant font-medium">Opacity</span>
                          <span className="font-mono text-[10px] text-on-surface-variant/50">
                            {((sels[0].material.opacity ?? 1) * 100).toFixed(0)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0" max="1" step="0.05"
                          value={sels[0].material.opacity ?? 1}
                          onChange={(e) => handleOpacity(parseFloat(e.target.value))}
                          className="w-full accent-primary h-[4px] rounded-lg appearance-none bg-white/10"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center flex-1 text-center py-[48px]">
                <span className="icon text-on-surface-variant/30 text-[48px] mb-[16px]">select_all</span>
                <p className="text-on-surface-variant/50 font-geist text-[14px]">No object selected</p>
                <p className="text-on-surface-variant/30 font-geist text-[12px] mt-[8px]">Click on a 3D object to inspect</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="p-[12px] border-t border-white/5 shrink-0 flex items-center justify-between text-on-surface-variant/40 font-geist text-[10px] tracking-widest uppercase">
          <span>Objects</span>
          <span className="text-on-surface-variant/60 font-mono">{objects.length}</span>
        </div>
        </>}
      </div>
      </motion.aside>
      )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {!workspacePanelOpen && (
          <motion.button
            key="workspace-panel-restore"
            type="button"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setWorkspacePanelOpen(true)}
            className="pointer-events-auto absolute right-0 top-[88px] z-20 w-[36px] h-[92px] rounded-l-xl bg-surface/90 backdrop-blur-xl border border-r-0 border-white/10 shadow-[-8px_6px_24px_rgba(0,0,0,0.24)] flex flex-col items-center justify-center gap-[7px] text-on-surface-variant/60 hover:text-primary hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 max-[900px]:right-[8px] max-[900px]:top-auto max-[900px]:bottom-[82px] max-[900px]:w-[40px] max-[900px]:h-[40px] max-[900px]:rounded-xl max-[900px]:border"
            aria-label="Show Workspace panel"
            aria-expanded="false"
            title="Show Workspace panel"
          >
            <span className="icon text-[18px]">right_panel_open</span>
            <span className="font-geist text-[8px] uppercase tracking-[0.12em] [writing-mode:vertical-rl] max-[900px]:hidden">Workspace</span>
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
