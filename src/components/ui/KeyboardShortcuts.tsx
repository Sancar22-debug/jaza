import { useEffect } from 'react';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import { computeSceneBounds } from '../../utils/spatialEngine';

/**
 * Global keyboard shortcut handler for the scene.
 * Handles Delete, Ctrl+C/V/D, and tool shortcuts.
 */
export default function KeyboardShortcuts() {
  const deleteSelected = useSceneStore((s) => s.deleteSelected);
  const copySelected = useSceneStore((s) => s.copySelected);
  const pasteObjects = useSceneStore((s) => s.pasteObjects);
  const duplicateSelected = useSceneStore((s) => s.duplicateSelected);
  const setToolMode = useSceneStore((s) => s.setToolMode);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);
  const selectAll = useSceneStore((s) => s.selectAll);
  const requestSceneFocus = useUIStore((s) => s.requestSceneFocus);
  const toggleWorkspacePanel = useUIStore((s) => s.toggleWorkspacePanel);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't handle shortcuts when typing in inputs
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      ) {
        return;
      }

      const ctrl = e.ctrlKey || e.metaKey;
      const state = useSceneStore.getState();
      const selectedIds = state.selectedObjectIds;
      const key = e.key.toLowerCase();

      // The focused canvas owns editor fly-navigation keys. This prevents S/Q/E from also
      // changing transform tools or rotating objects during a camera move.
      if (!ctrl && useUIStore.getState().cameraNavigationActive && ['w', 'a', 's', 'd', 'q', 'e'].includes(key)) {
        return;
      }

      // Ctrl+\ — Toggle the right Workspace dock
      if (ctrl && e.key === '\\') {
        e.preventDefault();
        toggleWorkspacePanel();
        return;
      }

      // Ctrl+A — Select All
      if (ctrl && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }

      // Delete / Backspace
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }

      // Ctrl+C — Copy
      if (ctrl && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        if (selectedIds.length > 0) copySelected();
        return;
      }

      // Ctrl+V — Paste
      if (ctrl && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteObjects();
        return;
      }

      // Ctrl+D — Duplicate
      if (ctrl && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedIds.length > 0) duplicateSelected();
        return;
      }

      // Ctrl+Z — Undo / Redo
      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      // Ctrl+Y — Redo
      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      // F — Frame the current selection in the viewport
      if (!ctrl && key === 'f' && selectedIds.length > 0) {
        e.preventDefault();
        const selected = state.objects.filter((object) => selectedIds.includes(object.id));
        const bounds = computeSceneBounds(selected);
        if (bounds) {
          requestSceneFocus(
            [bounds.centerX, bounds.centerY, bounds.centerZ],
            Math.max(bounds.width, bounds.height, bounds.depth, 8),
          );
        }
        return;
      }

      // Ctrl+L — Toggle world/local transform axes
      if (ctrl && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        const ui = useUIStore.getState();
        ui.setTransformSpace(ui.transformSpace === 'world' ? 'local' : 'world');
        return;
      }

      // Q / E — Instant 90° Rotation (Y-axis)
      if (e.key.toLowerCase() === 'q' || e.key.toLowerCase() === 'e') {
        if (selectedIds.length > 0 && !ctrl && !e.shiftKey) {
          e.preventDefault();
          const objs = state.objects.filter((o) => selectedIds.includes(o.id));
          if (objs.length > 0) {
            const rotDelta = e.key.toLowerCase() === 'q' ? -Math.PI / 2 : Math.PI / 2;
            state.updateObjects(
              objs.map(o => o.id),
              { rotation: [objs[0].rotation[0], objs[0].rotation[1] + rotDelta, objs[0].rotation[2]] }
            );
          }
        }
        return;
      }

      // Tool shortcuts
      switch (e.key.toLowerCase()) {
        case 'v': setToolMode('select'); break;
        case 'g': setToolMode('move'); break;
        case 'r': setToolMode('rotate'); break;
        case 's': if (!ctrl) setToolMode('scale'); break;
        case 'b': setToolMode('ai-mask'); break;
        case 'l': setToolMode('draw-land'); break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [copySelected, deleteSelected, duplicateSelected, pasteObjects, redo, requestSceneFocus, selectAll, setToolMode, toggleWorkspacePanel, undo]);

  return null; // This is a headless component
}
