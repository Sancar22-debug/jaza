import { useMemo, useState, type MouseEvent } from 'react';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import type { SceneObject } from '../../types/scene';
import { computeBoundingBox } from '../../utils/spatialEngine';

function objectIcon(object: SceneObject): string {
  if (object.type === 'terrain') return 'landscape';
  if (object.type === 'part') {
    if (object.metadata?.primitiveShape === 'sphere') return 'circle';
    if (object.metadata?.primitiveShape === 'cylinder') return 'database';
    if (object.metadata?.primitiveShape === 'wedge') return 'change_history';
    return 'view_in_ar';
  }
  if (object.type === 'imported-model') return 'deployed_code';
  if (object.type === 'ai-mesh') return 'auto_awesome';
  if (object.type === 'osm-building') return 'apartment';
  if (object.type === 'human-scale') return 'person';
  return 'domain';
}

export default function SceneExplorer() {
  const [query, setQuery] = useState('');
  const objects = useSceneStore((state) => state.objects);
  const selectedObjectIds = useSceneStore((state) => state.selectedObjectIds);
  const selectObject = useSceneStore((state) => state.selectObject);
  const toggleSelection = useSceneStore((state) => state.toggleSelection);
  const updateObject = useSceneStore((state) => state.updateObject);
  const requestSceneFocus = useUIStore((state) => state.requestSceneFocus);
  const setWorkspacePanelTab = useUIStore((state) => state.setWorkspacePanelTab);

  const filteredObjects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return objects;
    return objects.filter((object) => {
      const shape = typeof object.metadata?.primitiveShape === 'string' ? object.metadata.primitiveShape : '';
      return `${object.name} ${object.type} ${shape}`.toLowerCase().includes(normalized);
    });
  }, [objects, query]);

  const selectRow = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    if (event.shiftKey || event.ctrlKey || event.metaKey) toggleSelection(id);
    else selectObject(id);
  };

  const focusObject = (object: SceneObject) => {
    const bounds = computeBoundingBox(object);
    requestSceneFocus(
      [bounds.centerX, bounds.centerY, bounds.centerZ],
      Math.max(bounds.width, bounds.height, bounds.depth, 8)
    );
    selectObject(object.id);
    setWorkspacePanelTab('properties');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-[12px] py-[10px] border-b border-white/5 shrink-0">
        <label className="h-[32px] flex items-center gap-[8px] rounded-lg bg-black/20 border border-white/7 px-[9px] focus-within:border-primary/35 transition-colors">
          <span className="icon text-[15px] text-on-surface-variant/45">search</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter workspace"
            aria-label="Filter workspace objects"
            className="min-w-0 flex-1 bg-transparent outline-none font-geist text-[11px] text-on-surface placeholder:text-on-surface-variant/30"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="icon text-[14px] text-on-surface-variant/45 hover:text-on-surface focus-visible:outline-none focus-visible:text-primary"
              aria-label="Clear workspace filter"
            >
              close
            </button>
          )}
        </label>
      </div>

      <div className="flex-1 overflow-y-auto py-[6px]">
        <div className="px-[10px] h-[30px] flex items-center gap-[7px] text-on-surface-variant/75">
          <span className="icon text-[15px]">expand_more</span>
          <span className="icon text-[16px] text-primary/80">deployed_code_update</span>
          <span className="font-geist text-[11px] font-medium flex-1">Workspace</span>
          <span className="font-mono text-[9px] text-on-surface-variant/35">{objects.length}</span>
        </div>

        {filteredObjects.length === 0 ? (
          <div className="mx-[12px] mt-[16px] rounded-lg border border-dashed border-white/8 px-[14px] py-[20px] text-center">
            <span className="icon text-[24px] text-on-surface-variant/20">inventory_2</span>
            <p className="mt-[6px] font-geist text-[11px] text-on-surface-variant/45">
              {objects.length === 0 ? 'Insert a part to begin building' : 'No matching objects'}
            </p>
          </div>
        ) : (
          filteredObjects.map((object) => {
            const selected = selectedObjectIds.includes(object.id);
            return (
              <div
                key={object.id}
                className={`group mx-[6px] h-[30px] rounded-md flex items-center transition-colors ${selected ? 'bg-primary/13 text-primary' : 'text-on-surface-variant/70 hover:bg-white/5 hover:text-on-surface'}`}
              >
                <button
                  type="button"
                  onClick={(event) => selectRow(event, object.id)}
                  onDoubleClick={() => focusObject(object)}
                  className="min-w-0 flex-1 h-full pl-[24px] pr-[4px] flex items-center gap-[7px] text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/70 rounded-md"
                  title="Click to select · Double-click to focus"
                >
                  <span className={`icon text-[15px] ${selected ? 'text-primary' : 'text-on-surface-variant/45'}`}>{objectIcon(object)}</span>
                  <span className="truncate font-geist text-[11px]">{object.name}</span>
                </button>

                <button
                  type="button"
                  onClick={() => updateObject(object.id, { visible: !object.visible })}
                  className="w-[26px] h-[26px] flex items-center justify-center focus-visible:outline-none focus-visible:text-primary"
                  title={object.visible ? 'Hide object' : 'Show object'}
                  aria-label={object.visible ? `Hide ${object.name}` : `Show ${object.name}`}
                >
                  <span className={`icon text-[14px] ${object.visible ? 'opacity-45 group-hover:opacity-80' : 'text-on-surface-variant/20'}`}>
                    {object.visible ? 'visibility' : 'visibility_off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => updateObject(object.id, { locked: !object.locked })}
                  className="w-[26px] h-[26px] flex items-center justify-center focus-visible:outline-none focus-visible:text-primary"
                  title={object.locked ? 'Unlock object' : 'Lock object'}
                  aria-label={object.locked ? `Unlock ${object.name}` : `Lock ${object.name}`}
                >
                  <span className={`icon text-[13px] ${object.locked ? 'text-amber-300/75' : 'opacity-0 group-hover:opacity-45'}`}>
                    {object.locked ? 'lock' : 'lock_open'}
                  </span>
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 px-[12px] py-[8px] border-t border-white/5 flex items-center justify-between font-geist text-[9px] tracking-[0.1em] uppercase text-on-surface-variant/35">
        <span>{selectedObjectIds.length > 0 ? `${selectedObjectIds.length} selected` : 'Scene objects'}</span>
        <span className="font-mono">{filteredObjects.length}/{objects.length}</span>
      </div>
    </div>
  );
}
