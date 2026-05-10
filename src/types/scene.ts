export interface SceneObject {
  id: string;
  name: string;
  type: 'building' | 'ai-mesh' | 'osm-building' | 'terrain';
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
