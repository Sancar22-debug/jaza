import TopBar from './TopBar';
import ToolPalette from './ToolPalette';
import InspectorPanel from './InspectorPanel';
import MagicWandBar from './MagicWandBar';
import ContextMenu from './ContextMenu';
import KeyboardShortcuts from './KeyboardShortcuts';
import TransformDeltaOverlay from './TransformDeltaOverlay';
import AIArchitectPanel from './AIArchitectPanel';

export default function UIOverlay() {
  return (
    <div className="relative z-10 w-full h-full pointer-events-none">
      <TopBar />
      <ToolPalette />
      <InspectorPanel />
      <MagicWandBar />
      <ContextMenu />
      <KeyboardShortcuts />
      <TransformDeltaOverlay />
      <AIArchitectPanel />
    </div>
  );
}
