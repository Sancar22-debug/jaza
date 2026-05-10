import { create } from 'zustand';
import type { SceneObject, ToolMode, MapCoordinates } from '../types/scene';

function generateId(): string {
  return 'obj-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

interface SceneState {
  objects: SceneObject[];
  selectedObjectId: string | null;
  toolMode: ToolMode;
  mapCenter: MapCoordinates | null;
  isLoadingMap: boolean;
  clipboard: SceneObject | null;

  // Context menu
  contextMenu: { x: number; y: number; objectId: string } | null;

  // History tracking
  past: SceneObject[][];
  future: SceneObject[][];

  // Actions
  addObject: (object: SceneObject) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, updates: Partial<SceneObject>) => void;
  selectObject: (id: string | null) => void;
  setToolMode: (mode: ToolMode) => void;
  setMapCenter: (coords: MapCoordinates | null) => void;
  setLoadingMap: (loading: boolean) => void;
  getSelectedObject: () => SceneObject | undefined;
  clearScene: () => void;

  // Clipboard actions
  copyObject: (id: string) => void;
  pasteObject: () => void;
  duplicateObject: (id: string) => void;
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
  selectedObjectId: null,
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
        selectedObjectId: state.selectedObjectId === id ? null : state.selectedObjectId,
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

  selectObject: (id) => set({ selectedObjectId: id }),

  setToolMode: (mode) => set({ toolMode: mode }),

  setMapCenter: (coords) => set({ mapCenter: coords }),

  setLoadingMap: (loading) => set({ isLoadingMap: loading }),

  getSelectedObject: () => {
    const state = get();
    return state.objects.find((o) => o.id === state.selectedObjectId);
  },

  clearScene: () => set((state) => ({ 
    objects: [], 
    selectedObjectId: null,
    ...saveHistory(state)
  })),

  copyObject: (id) => {
    const state = get();
    const obj = state.objects.find((o) => o.id === id);
    if (obj) {
      set({ clipboard: { ...obj } });
    }
  },

  pasteObject: () => {
    const state = get();
    if (!state.clipboard) return;

    const newObj: SceneObject = {
      ...state.clipboard,
      id: generateId(),
      name: state.clipboard.name + ' (copy)',
      position: [
        state.clipboard.position[0] + 5,
        state.clipboard.position[1],
        state.clipboard.position[2] + 5,
      ],
      locked: false,
    };

    set((s) => ({
      objects: [...s.objects, newObj],
      selectedObjectId: newObj.id,
      ...saveHistory(s)
    }));
  },

  duplicateObject: (id) => {
    const state = get();
    const obj = state.objects.find((o) => o.id === id);
    if (!obj) return;

    const newObj: SceneObject = {
      ...obj,
      id: generateId(),
      name: obj.name + ' (copy)',
      position: [
        obj.position[0] + 5,
        obj.position[1],
        obj.position[2] + 5,
      ],
      locked: false,
      footprint: obj.footprint ? [...obj.footprint.map(p => [...p] as [number, number])] : undefined,
    };

    set((s) => ({
      objects: [...s.objects, newObj],
      selectedObjectId: newObj.id,
      ...saveHistory(s)
    }));
  },

  deleteSelected: () => {
    const state = get();
    if (!state.selectedObjectId) return;
    const obj = state.objects.find((o) => o.id === state.selectedObjectId);
    if (obj?.locked) return;
    set((s) => ({
      objects: s.objects.filter((o) => o.id !== s.selectedObjectId),
      selectedObjectId: null,
      ...saveHistory(s)
    }));
  },

  openContextMenu: (x, y, objectId) =>
    set({ contextMenu: { x, y, objectId }, selectedObjectId: objectId }),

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
