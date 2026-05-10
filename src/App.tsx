import SceneCanvas from './components/canvas/SceneCanvas';
import UIOverlay from './components/ui/UIOverlay';

export default function App() {
  return (
    <div className="w-full h-full relative overflow-hidden bg-canvas-bg">
      <SceneCanvas />
      <UIOverlay />
    </div>
  );
}
