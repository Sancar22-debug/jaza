export interface SceneObject {
  id: string;
  name: string;
  type: 'building' | 'ai-mesh' | 'osm-building' | 'terrain' | 'human-scale';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  dimensions: {
    width: number;
    height: number;
    depth: number;
  };
  modelUrl?: string;
  material: {
    name: string;
    color: string;
    opacity?: number;
  };
  footprint?: [number, number][];
  visible: boolean;
  locked?: boolean; // Prevent accidental deletion of terrain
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

export interface AIArchitectContext {
  mode: AIArchitectMode;
  // Currently selected objects the AI should be aware of
  targetObjectIds: string[];
  // Scene summary for context
  sceneSummary?: string;
}
