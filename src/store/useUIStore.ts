import { create } from 'zustand';
import type { GenerationRequest } from '../types/scene';

interface UIState {
  inspectorMode: 'casual' | 'pro';
  generation: GenerationRequest;
  showGrid: boolean;
  environmentPreset: 'exterior' | 'interior';
  transformDelta: string | null;
  snapSettings: { translate: number; rotate: number; scale: number; enabled: boolean };

  // Actions
  setInspectorMode: (mode: 'casual' | 'pro') => void;
  setGeneration: (gen: Partial<GenerationRequest>) => void;
  toggleGrid: () => void;
  setEnvironmentPreset: (preset: 'exterior' | 'interior') => void;
  setTransformDelta: (delta: string | null) => void;
  setSnapSettings: (settings: Partial<{ translate: number; rotate: number; scale: number; enabled: boolean }>) => void;
}

export const useUIStore = create<UIState>((set) => ({
  inspectorMode: 'pro',
  generation: {
    prompt: '',
    status: 'idle',
  },
  showGrid: true,
  environmentPreset: 'exterior',
  transformDelta: null,
  snapSettings: { translate: 1, rotate: 15, scale: 0.25, enabled: true },

  setInspectorMode: (mode) => set({ inspectorMode: mode }),

  setGeneration: (gen) =>
    set((state) => ({
      generation: { ...state.generation, ...gen },
    })),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  setEnvironmentPreset: (preset) => set({ environmentPreset: preset }),

  setTransformDelta: (delta) => set({ transformDelta: delta }),

  setSnapSettings: (settings) => set((state) => ({ snapSettings: { ...state.snapSettings, ...settings } })),
}));
