import { create } from 'zustand';
import type { GenerationRequest, EnvironmentalSettings } from '../types/scene';

interface SceneFocusRequest {
  center: [number, number, number];
  radius: number;
  nonce: number;
}

interface UIState {
  inspectorMode: 'casual' | 'pro';
  generation: GenerationRequest;
  showGrid: boolean;
  environmentPreset: 'exterior' | 'interior';
  transformDelta: string | null;
  snapSettings: { translate: number; rotate: number; scale: number; enabled: boolean };
  environmentalSettings: EnvironmentalSettings | null;
  sceneFocusRequest: SceneFocusRequest | null;

  // Actions
  setInspectorMode: (mode: 'casual' | 'pro') => void;
  setGeneration: (gen: Partial<GenerationRequest>) => void;
  toggleGrid: () => void;
  setEnvironmentPreset: (preset: 'exterior' | 'interior') => void;
  setTransformDelta: (delta: string | null) => void;
  setSnapSettings: (settings: Partial<{ translate: number; rotate: number; scale: number; enabled: boolean }>) => void;
  setEnvironmentalSettings: (settings: EnvironmentalSettings | null) => void;
  requestSceneFocus: (center: [number, number, number], radius?: number) => void;
  clearSceneFocusRequest: () => void;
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
  environmentalSettings: null,
  sceneFocusRequest: null,

  setInspectorMode: (mode) => set({ inspectorMode: mode }),

  setGeneration: (gen) =>
    set((state) => ({
      generation: { ...state.generation, ...gen },
    })),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  setEnvironmentPreset: (preset) => set({ environmentPreset: preset }),

  setTransformDelta: (delta) => set({ transformDelta: delta }),

  setSnapSettings: (settings) => set((state) => ({ snapSettings: { ...state.snapSettings, ...settings } })),

  setEnvironmentalSettings: (settings) => set({ environmentalSettings: settings }),

  requestSceneFocus: (center, radius = 20) =>
    set({
      sceneFocusRequest: {
        center,
        radius,
        nonce: Date.now(),
      },
    }),

  clearSceneFocusRequest: () => set({ sceneFocusRequest: null }),
}));
