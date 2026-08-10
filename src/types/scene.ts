export type PrimitiveShape = 'block' | 'sphere' | 'cylinder' | 'wedge';

export interface SceneMaterial {
  name: string;
  color: string;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  textureUrl?: string;
  textureName?: string;
  textureRepeat?: [number, number];
}

export interface SceneObject {
  id: string;
  name: string;
  type: 'building' | 'part' | 'imported-model' | 'ai-mesh' | 'osm-building' | 'terrain' | 'human-scale';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  dimensions: {
    width: number;
    height: number;
    depth: number;
  };
  modelUrl?: string;
  material: SceneMaterial;
  footprint?: [number, number][];
  visible: boolean;
  locked?: boolean; // Prevent accidental deletion of terrain
  metadata?: Record<string, unknown>;
}

export type ToolMode = 'select' | 'move' | 'rotate' | 'scale' | 'ai-mask' | 'draw-land';

export interface MapCoordinates {
  lat: number;
  lng: number;
}

export interface GenerationRequest {
  prompt: string;
  status: 'idle' | 'generating' | 'complete' | 'error';
  progress?: string;
  resultUrl?: string;
}

// ─── AI Architect Chat Types ───

export interface ChatImageAttachment {
  id: string;
  dataUrl: string;       // base64 data URL for display
  file?: File;           // original file for upload
  thumbnailUrl?: string; // optional resized preview
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  images?: ChatImageAttachment[];
  // If the AI generated objects, store their IDs here for reference
  generatedObjectIds?: string[];
  // Status for assistant messages being streamed/generated
  status?: 'pending' | 'streaming' | 'complete' | 'error';
}

export type AIArchitectMode = 
  | 'general'           // General architecture chat
  | 'build-on-foundation' // Build on existing foundation/selection
  | 'style-transfer'     // Apply a style from reference image
  | 'interior-design'    // Interior furnishing
  | 'landscape'          // Landscaping, paths, gardens
  | 'modify';            // Modify existing structure

export interface EnvironmentalSettings {
  timeOfDay: string;
  lightingVibe: string;
}

export interface SceneEnvironmentSettings {
  hdriUrl: string | null;
  hdriName: string | null;
  showHdriBackground: boolean;
  environmentIntensity: number;
  exposure: number;
  sunIntensity: number;
  ambientIntensity: number;
  fogDensity: number;
  backgroundColor: string;
}

export interface AIArchitectContext {
  mode: AIArchitectMode;
  // Currently selected objects the AI should be aware of
  targetObjectIds: string[];
  // Scene summary for context
  sceneSummary?: string;
  // AI-suggested environmental settings
  environmentalSettings?: EnvironmentalSettings;
}

// ─── Generation Queue Types ───

export type GenerationTaskStatus =
  | 'queued'
  | 'analyzing-scene'
  | 'generating-assets'
  | 'validating-placements'
  | 'auto-repairing'
  | 'complete'
  | 'failed'
  | 'cancelled';

export type GenerationBackend = 'procedural-fence' | 'procedural-garden' | 'procedural-path' | 'hf3d' | 'image-to-3d';

export interface GenerationTask {
  id: string;
  name: string;
  type: string;
  backend: GenerationBackend;
  status: GenerationTaskStatus;
  prompt?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  modelUrl?: string;
  error?: string;
  progressMessage?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface GenerationQueue {
  tasks: GenerationTask[];
  activeTaskId: string | null;
  overallStatus: 'idle' | 'running' | 'paused' | 'complete' | 'error';
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
}

// ─── Placement Preview Types ───

export interface PreviewElement {
  id: string;
  name: string;
  type: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  dimensions: { width: number; height: number; depth: number };
  modelUrl?: string;
  material: { name: string; color: string; opacity?: number };
  valid: boolean;
  validationErrors?: string[];
}

export type PreviewState = 'hidden' | 'visible' | 'committing' | 'committed' | 'rejected';

export interface PlacementPreview {
  state: PreviewState;
  elements: PreviewElement[];
  designIntent: string;
  environmentalSettings?: EnvironmentalSettings;
}
