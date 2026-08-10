import { useEffect, useRef, type ChangeEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import type { PrimitiveShape, SceneObject } from '../../types/scene';
import { computeBoundingBox } from '../../utils/spatialEngine';
import { createSceneObjectFromModelFile } from '../../services/modelAssetService';

const partDefinitions: Array<{ shape: PrimitiveShape; label: string; icon: string; dimensions: [number, number, number] }> = [
  { shape: 'block', label: 'Block', icon: 'view_in_ar', dimensions: [2.4, 1, 2.4] },
  { shape: 'sphere', label: 'Sphere', icon: 'circle', dimensions: [1.8, 1.8, 1.8] },
  { shape: 'cylinder', label: 'Cylinder', icon: 'database', dimensions: [1.6, 2, 1.6] },
  { shape: 'wedge', label: 'Wedge', icon: 'change_history', dimensions: [2.4, 1.4, 2.4] },
];

function createPart(shape: PrimitiveShape, dimensions: [number, number, number], objects: SceneObject[], selected: SceneObject | null): SceneObject {
  const [width, height, depth] = dimensions;
  let position: [number, number, number] = [0, height / 2, 0];

  if (selected && selected.type !== 'terrain') {
    const selectedBounds = computeBoundingBox(selected);
    position = [selectedBounds.maxX + width / 2 + 1, height / 2, selectedBounds.centerZ];
  } else {
    const terrain = selected?.type === 'terrain' ? selected : objects.find((object) => object.type === 'terrain');
    if (terrain) position = [terrain.position[0], height / 2, terrain.position[2]];
  }

  const nextNumber = objects.filter((object) => object.type === 'part' && object.metadata?.primitiveShape === shape).length + 1;
  return {
    id: `part-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: `${shape.charAt(0).toUpperCase()}${shape.slice(1)} ${nextNumber}`,
    type: 'part',
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    dimensions: { width, height, depth },
    material: {
      name: 'Architectural Matte',
      color: '#c7ced8',
      opacity: 1,
      roughness: 0.72,
      metalness: 0.04,
    },
    visible: true,
    locked: false,
    metadata: { primitiveShape: shape, source: 'jaza-part' },
  };
}

export default function BuildToolbar() {
  const shouldReduceMotion = useReducedMotion();
  const modelInputRef = useRef<HTMLInputElement>(null);
  const objects = useSceneStore((state) => state.objects);
  const selectedObjectIds = useSceneStore((state) => state.selectedObjectIds);
  const addObject = useSceneStore((state) => state.addObject);
  const selectObject = useSceneStore((state) => state.selectObject);
  const setToolMode = useSceneStore((state) => state.setToolMode);
  const setWorkspacePanelTab = useUIStore((state) => state.setWorkspacePanelTab);
  const requestSceneFocus = useUIStore((state) => state.requestSceneFocus);
  const requestSceneExport = useUIStore((state) => state.requestSceneExport);
  const fileOperation = useUIStore((state) => state.fileOperation);
  const setFileOperation = useUIStore((state) => state.setFileOperation);
  const buildPanelOpen = useUIStore((state) => state.buildPanelOpen);
  const setBuildPanelOpen = useUIStore((state) => state.setBuildPanelOpen);
  const cameraNavigationActive = useUIStore((state) => state.cameraNavigationActive);
  const cameraMoveSpeed = useUIStore((state) => state.cameraMoveSpeed);

  const selected = objects.find((object) => object.id === selectedObjectIds[0]) ?? null;

  useEffect(() => {
    if (fileOperation.status !== 'success' || !fileOperation.message) return;
    const timeout = window.setTimeout(() => setFileOperation({ status: 'idle', message: '' }), 4000);
    return () => window.clearTimeout(timeout);
  }, [fileOperation.message, fileOperation.status, setFileOperation]);

  const insertPart = (shape: PrimitiveShape, dimensions: [number, number, number]) => {
    const part = createPart(shape, dimensions, objects, selected);
    addObject(part);
    selectObject(part.id);
    setToolMode('move');
    setWorkspacePanelTab('properties');
    requestSceneFocus(part.position, Math.max(...dimensions, 8));
    setFileOperation({ status: 'success', message: `${part.name} added` });
  };

  const importModel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setFileOperation({ status: 'working', message: `Inspecting ${file.name}…` });
    try {
      const imported = await createSceneObjectFromModelFile(file);
      addObject(imported);
      selectObject(imported.id);
      setToolMode('move');
      setWorkspacePanelTab('properties');
      requestSceneFocus([0, imported.dimensions.height / 2, 0], Math.max(imported.dimensions.width, imported.dimensions.height, imported.dimensions.depth, 8));
      setFileOperation({ status: 'success', message: `${file.name} imported` });
    } catch (error) {
      setFileOperation({
        status: 'error',
        message: error instanceof Error ? error.message : 'Model import failed',
      });
    }
  };

  return (
    <AnimatePresence>
      {buildPanelOpen && (
        <motion.aside
          initial={{ opacity: 0, x: -14, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -12, scale: 0.98 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-auto absolute left-[72px] top-[112px] z-20 w-[216px] max-[900px]:top-[66px]"
          aria-label="Build parts panel"
        >
          <div className="glass-strong overflow-hidden rounded-xl">
            <header className="h-[43px] px-[11px] flex items-center gap-[8px] border-b border-white/7">
              <span className="w-[5px] h-[20px] rounded-full bg-primary/75 shadow-[0_0_9px_rgba(173,198,255,0.28)]" />
              <div className="min-w-0 flex-1">
                <h2 className="font-geist text-[10px] font-semibold tracking-[0.16em] text-on-surface">BUILD PARTS</h2>
                <p className="font-geist text-[8px] tracking-[0.08em] uppercase text-on-surface-variant/35">Metric primitives</p>
              </div>
              <button
                type="button"
                onClick={() => setBuildPanelOpen(false)}
                className="w-[28px] h-[28px] rounded-md flex items-center justify-center text-on-surface-variant/45 hover:text-on-surface hover:bg-white/7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                aria-label="Hide Build panel"
                title="Hide Build panel"
              >
                <span className="icon text-[17px]">left_panel_close</span>
              </button>
            </header>

            <div className="p-[8px] grid grid-cols-2 gap-[5px]">
              {partDefinitions.map((part) => (
                <button
                  key={part.shape}
                  type="button"
                  onClick={() => insertPart(part.shape, part.dimensions)}
                  className="group min-w-0 h-[48px] px-[8px] rounded-lg border border-white/6 bg-black/15 flex items-center gap-[8px] text-left text-on-surface-variant hover:text-primary hover:border-primary/25 hover:bg-primary/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
                  title={`Insert ${part.label}`}
                  aria-label={`Insert ${part.label}`}
                >
                  <span className="icon text-[19px] shrink-0 text-primary/70 group-hover:text-primary">{part.icon}</span>
                  <span className="min-w-0">
                    <span className="block font-geist text-[10px] font-medium truncate">{part.label}</span>
                    <span className="block mt-[1px] font-mono text-[7px] text-on-surface-variant/30 truncate">
                      {part.dimensions[0]}×{part.dimensions[1]}×{part.dimensions[2]}m
                    </span>
                  </span>
                </button>
              ))}
            </div>

            <div className="mx-[8px] h-px bg-white/6" />
            <div className="p-[8px] grid grid-cols-2 gap-[5px]">
              <input
                ref={modelInputRef}
                type="file"
                accept=".glb,.gltf,.obj,.fbx,model/gltf-binary,model/gltf+json"
                onChange={importModel}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => modelInputRef.current?.click()}
                className="h-[34px] rounded-lg border border-white/6 flex items-center justify-center gap-[6px] text-on-surface-variant hover:text-on-surface hover:bg-white/7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
                title="Import GLB, glTF, OBJ, or FBX"
              >
                <span className="icon text-[16px]">upload_file</span>
                <span className="font-geist text-[9px]">Import</span>
              </button>
              <button
                type="button"
                onClick={() => requestSceneExport(selectedObjectIds.length > 0 ? 'selection' : 'scene')}
                className="h-[34px] rounded-lg border border-white/6 flex items-center justify-center gap-[6px] text-on-surface-variant hover:text-on-surface hover:bg-white/7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
                title={selectedObjectIds.length > 0 ? 'Export selected objects as GLB' : 'Export scene as GLB'}
              >
                <span className="icon text-[16px]">download</span>
                <span className="font-geist text-[9px]">Export</span>
              </button>
            </div>

            <footer className="h-[34px] px-[10px] border-t border-white/6 flex items-center gap-[6px] text-on-surface-variant/35">
              <span className={`w-[5px] h-[5px] rounded-full ${cameraNavigationActive ? 'bg-primary shadow-[0_0_7px_rgba(173,198,255,0.7)]' : 'bg-white/15'}`} />
              <span className="font-geist text-[8px] tracking-[0.08em] uppercase">Viewport</span>
              <kbd className="font-mono text-[8px] text-on-surface-variant/55">WASD</kbd>
              <span className="text-[8px]">·</span>
              <kbd className="font-mono text-[8px] text-on-surface-variant/55">Q/E</kbd>
              <span className="ml-auto font-mono text-[8px] text-primary/60">{cameraMoveSpeed.toFixed(0)}m/s</span>
            </footer>
          </div>

          {fileOperation.message && (
            <div
              role="status"
              className={`mt-[6px] max-w-full px-[10px] py-[5px] rounded-md border backdrop-blur-xl font-geist text-[9px] truncate ${
                fileOperation.status === 'error'
                  ? 'bg-error-container/90 border-error/20 text-error'
                  : fileOperation.status === 'success'
                    ? 'bg-emerald-950/80 border-emerald-400/20 text-emerald-300'
                    : 'bg-surface/90 border-white/8 text-on-surface-variant'
              }`}
            >
              {fileOperation.message}
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
