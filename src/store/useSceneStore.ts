import { create } from 'zustand';
import type { SceneObject, ToolMode, MapCoordinates } from '../types/scene';

function generateId(): string {
  return 'obj-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

interface SceneState {
  objects: SceneObject[];
  selectedObjectIds: string[];
  toolMode: ToolMode;
  mapCenter: MapCoordinates | null;
  isLoadingMap: boolean;
  clipboard: SceneObject[] | null;

  // Context menu
  contextMenu: { x: number; y: number; objectIds: string[] } | null;

  // History tracking
  past: SceneObject[][];
  future: SceneObject[][];

  // Actions
  addObject: (object: SceneObject) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, updates: Partial<SceneObject>) => void;
  updateObjects: (ids: string[], updates: Partial<SceneObject>) => void;
  selectObject: (id: string | null) => void;
  selectObjects: (ids: string[]) => void;
  toggleSelection: (id: string) => void;
  selectAll: () => void;
  setToolMode: (mode: ToolMode) => void;
  setMapCenter: (coords: MapCoordinates | null) => void;
  setLoadingMap: (loading: boolean) => void;
  getSelectedObjects: () => SceneObject[];
  clearScene: () => void;

  // Clipboard actions
  copySelected: () => void;
  pasteObjects: () => void;
  duplicateSelected: () => void;
  deleteSelected: () => void;

  // Context menu
  openContextMenu: (x: number, y: number, objectId: string) => void;
  closeContextMenu: () => void;

  // History Actions
  undo: () => void;
  redo: () => void;
}

const saveHistory = (state: SceneState) => ({
  past: [...state.past, state.objects],
  future: [],
});

export const useSceneStore = create<SceneState>((set, get) => ({
  objects: [],
  selectedObjectIds: [],
  toolMode: 'select',
  mapCenter: null,
  isLoadingMap: false,
  clipboard: null,
  contextMenu: null,
  past: [],
  future: [],

  addObject: (object) =>
    set((state) => ({ 
      objects: [...state.objects, object],
      ...saveHistory(state)
    })),

  removeObject: (id) =>
    set((state) => {
      const obj = state.objects.find((o) => o.id === id);
      if (obj?.locked) return state; // Cannot delete locked objects
      return {
        objects: state.objects.filter((o) => o.id !== id),
        selectedObjectIds: state.selectedObjectIds.filter((selId) => selId !== id),
        ...saveHistory(state)
      };
    }),

  updateObject: (id, updates) =>
    set((state) => ({
      objects: state.objects.map((o) =>
        o.id === id ? { ...o, ...updates } : o
      ),
      ...saveHistory(state)
    })),

  updateObjects: (ids, updates) =>
    set((state) => ({
      objects: state.objects.map((o) =>
        ids.includes(o.id) ? { ...o, ...updates } : o
      ),
      ...saveHistory(state)
    })),

  selectObject: (id) => set({ selectedObjectIds: id ? [id] : [] }),
  
  selectObjects: (ids) => set({ selectedObjectIds: ids }),
  
  toggleSelection: (id) => set((state) => ({
    selectedObjectIds: state.selectedObjectIds.includes(id) 
      ? state.selectedObjectIds.filter((selId) => selId !== id)
      : [...state.selectedObjectIds, id]
  })),
  
  selectAll: () => set((state) => ({
    selectedObjectIds: state.objects.map(o => o.id)
  })),

  setToolMode: (mode) => set({ toolMode: mode }),

  setMapCenter: (coords) => set({ mapCenter: coords }),

  setLoadingMap: (loading) => set({ isLoadingMap: loading }),

  getSelectedObjects: () => {
    const state = get();
    return state.objects.filter((o) => state.selectedObjectIds.includes(o.id));
  },

  clearScene: () => set((state) => ({ 
    objects: [], 
    selectedObjectIds: [],
    ...saveHistory(state)
  })),

  copySelected: () => {
    const state = get();
    const objs = state.objects.filter((o) => state.selectedObjectIds.includes(o.id));
    if (objs.length > 0) {
      set({ clipboard: objs.map(o => ({ ...o })) });
    }
  },

  pasteObjects: () => {
    const state = get();
    if (!state.clipboard || state.clipboard.length === 0) return;

    const newObjs = state.clipboard.map(obj => ({
      ...obj,
      id: generateId(),
      name: obj.name + ' (copy)',
      position: [
        obj.position[0] + 5,
        obj.position[1],
        obj.position[2] + 5,
      ] as [number, number, number],
      locked: false,
      footprint: obj.footprint ? [...obj.footprint.map(p => [...p] as [number, number])] : undefined,
    }));

    set((s) => ({
      objects: [...s.objects, ...newObjs],
      selectedObjectIds: newObjs.map(o => o.id),
      ...saveHistory(s)
    }));
  },

  duplicateSelected: () => {
    const state = get();
    const objs = state.objects.filter((o) => state.selectedObjectIds.includes(o.id));
    if (objs.length === 0) return;

    const newObjs = objs.map(obj => ({
      ...obj,
      id: generateId(),
      name: obj.name + ' (copy)',
      position: [
        obj.position[0] + 5,
        obj.position[1],
        obj.position[2] + 5,
      ] as [number, number, number],
      locked: false,
      footprint: obj.footprint ? [...obj.footprint.map(p => [...p] as [number, number])] : undefined,
    }));

    set((s) => ({
      objects: [...s.objects, ...newObjs],
      selectedObjectIds: newObjs.map(o => o.id),
      ...saveHistory(s)
    }));
  },

  deleteSelected: () => {
    const state = get();
    if (state.selectedObjectIds.length === 0) return;
    
    set((s) => ({
      objects: s.objects.filter((o) => !s.selectedObjectIds.includes(o.id) || o.locked),
      selectedObjectIds: s.selectedObjectIds.filter((id) => {
        const obj = s.objects.find(o => o.id === id);
        return obj?.locked;
      }),
      ...saveHistory(s)
    }));
  },

  openContextMenu: (x, y, objectId) =>
    set((state) => {
      // If right clicked object is already selected, don't change selection (allows multi-select context actions)
      // Otherwise, select ONLY the right-clicked object
      const isSelected = state.selectedObjectIds.includes(objectId);
      return { 
        contextMenu: { x, y, objectIds: isSelected ? state.selectedObjectIds : [objectId] }, 
        selectedObjectIds: isSelected ? state.selectedObjectIds : [objectId] 
      };
    }),

  closeContextMenu: () => set({ contextMenu: null }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, state.past.length - 1);
      return {
        objects: previous,
        past: newPast,
        future: [state.objects, ...state.future],
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      return {
        objects: next,
        past: [...state.past, state.objects],
        future: newFuture,
      };
    }),
}));
