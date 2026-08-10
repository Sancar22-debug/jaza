import { create } from 'zustand';
import type { GenerationRequest, EnvironmentalSettings, SceneEnvironmentSettings } from '../types/scene';

export type WorkspacePanelTab = 'workspace' | 'properties' | 'environment';
export type SceneExportScope = 'selection' | 'scene';

interface SceneExportRequest {
  scope: SceneExportScope;
  nonce: number;
}

interface FileOperationState {
  status: 'idle' | 'working' | 'success' | 'error';
  message: string;
}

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
  transformSpace: 'world' | 'local';
  environmentalSettings: EnvironmentalSettings | null;
  sceneEnvironment: SceneEnvironmentSettings;
  sceneFocusRequest: SceneFocusRequest | null;
  workspacePanelTab: WorkspacePanelTab;
  workspacePanelOpen: boolean;
  buildPanelOpen: boolean;
  cameraNavigationActive: boolean;
  cameraMoveSpeed: number;
  sceneExportRequest: SceneExportRequest | null;
  fileOperation: FileOperationState;

  // Actions
  setInspectorMode: (mode: 'casual' | 'pro') => void;
  setGeneration: (gen: Partial<GenerationRequest>) => void;
  toggleGrid: () => void;
  setEnvironmentPreset: (preset: 'exterior' | 'interior') => void;
  setTransformDelta: (delta: string | null) => void;
  setSnapSettings: (settings: Partial<{ translate: number; rotate: number; scale: number; enabled: boolean }>) => void;
  setTransformSpace: (space: 'world' | 'local') => void;
  setEnvironmentalSettings: (settings: EnvironmentalSettings | null) => void;
  setSceneEnvironment: (settings: Partial<SceneEnvironmentSettings>) => void;
  requestSceneFocus: (center: [number, number, number], radius?: number) => void;
  clearSceneFocusRequest: () => void;
  setWorkspacePanelTab: (tab: WorkspacePanelTab) => void;
  setWorkspacePanelOpen: (open: boolean) => void;
  toggleWorkspacePanel: () => void;
  setBuildPanelOpen: (open: boolean) => void;
  toggleBuildPanel: () => void;
  setCameraNavigationActive: (active: boolean) => void;
  setCameraMoveSpeed: (speed: number) => void;
  requestSceneExport: (scope: SceneExportScope) => void;
  clearSceneExportRequest: () => void;
  setFileOperation: (state: Partial<FileOperationState>) => void;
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
  transformSpace: 'world',
  environmentalSettings: null,
  sceneEnvironment: {
    hdriUrl: null,
    hdriName: null,
    showHdriBackground: false,
    environmentIntensity: 0.9,
    exposure: 1,
    sunIntensity: 1,
    ambientIntensity: 1,
    fogDensity: 0.00015,
    backgroundColor: '#a9c8f0',
  },
  sceneFocusRequest: null,
  workspacePanelTab: 'workspace',
  workspacePanelOpen: true,
  buildPanelOpen: true,
  cameraNavigationActive: false,
  cameraMoveSpeed: 12,
  sceneExportRequest: null,
  fileOperation: { status: 'idle', message: '' },

  setInspectorMode: (mode) => set({ inspectorMode: mode }),

  setGeneration: (gen) =>
    set((state) => ({
      generation: { ...state.generation, ...gen },
    })),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  setEnvironmentPreset: (preset) => set({ environmentPreset: preset }),

  setTransformDelta: (delta) => set({ transformDelta: delta }),

  setSnapSettings: (settings) => set((state) => ({ snapSettings: { ...state.snapSettings, ...settings } })),

  setTransformSpace: (space) => set({ transformSpace: space }),

  setEnvironmentalSettings: (settings) => set({ environmentalSettings: settings }),

  setSceneEnvironment: (settings) =>
    set((state) => ({ sceneEnvironment: { ...state.sceneEnvironment, ...settings } })),

  requestSceneFocus: (center, radius = 20) =>
    set({
      sceneFocusRequest: {
        center,
        radius,
        nonce: Date.now(),
      },
    }),

  clearSceneFocusRequest: () => set({ sceneFocusRequest: null }),

  setWorkspacePanelTab: (tab) => set({ workspacePanelTab: tab }),

  setWorkspacePanelOpen: (open) => set({ workspacePanelOpen: open }),

  toggleWorkspacePanel: () => set((state) => ({ workspacePanelOpen: !state.workspacePanelOpen })),

  setBuildPanelOpen: (open) => set({ buildPanelOpen: open }),

  toggleBuildPanel: () => set((state) => ({ buildPanelOpen: !state.buildPanelOpen })),

  setCameraNavigationActive: (active) => set({ cameraNavigationActive: active }),

  setCameraMoveSpeed: (speed) => set({ cameraMoveSpeed: Math.min(200, Math.max(0.5, speed)) }),

  requestSceneExport: (scope) =>
    set({ sceneExportRequest: { scope, nonce: Date.now() } }),

  clearSceneExportRequest: () => set({ sceneExportRequest: null }),

  setFileOperation: (updates) =>
    set((state) => ({ fileOperation: { ...state.fileOperation, ...updates } })),
}));
