import { create } from 'zustand';
import type { GenerationRequest } from '../types/scene';

interface UIState {
  inspectorMode: 'casual' | 'pro';
  generation: GenerationRequest;
  showGrid: boolean;
  environmentPreset: 'exterior' | 'interior';
  transformDelta: string | null;

  // Actions
  setInspectorMode: (mode: 'casual' | 'pro') => void;
  setGeneration: (gen: Partial<GenerationRequest>) => void;
  toggleGrid: () => void;
  setEnvironmentPreset: (preset: 'exterior' | 'interior') => void;
  setTransformDelta: (delta: string | null) => void;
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

  setInspectorMode: (mode) => set({ inspectorMode: mode }),

  setGeneration: (gen) =>
    set((state) => ({
      generation: { ...state.generation, ...gen },
    })),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  setEnvironmentPreset: (preset) => set({ environmentPreset: preset }),

  setTransformDelta: (delta) => set({ transformDelta: delta }),
}));
