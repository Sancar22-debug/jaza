import { useEffect } from 'react';
import { useSceneStore } from '../../store/useSceneStore';

/**
 * Global keyboard shortcut handler for the scene.
 * Handles Delete, Ctrl+C/V/D, and tool shortcuts.
 */
export default function KeyboardShortcuts() {
  const deleteSelected = useSceneStore((s) => s.deleteSelected);
  const copyObject = useSceneStore((s) => s.copyObject);
  const pasteObject = useSceneStore((s) => s.pasteObject);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const setToolMode = useSceneStore((s) => s.setToolMode);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);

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
      const selectedId = useSceneStore.getState().selectedObjectId;

      // Delete / Backspace
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }

      // Ctrl+C — Copy
      if (ctrl && e.key === 'c') {
        e.preventDefault();
        if (selectedId) copyObject(selectedId);
        return;
      }

      // Ctrl+V — Paste
      if (ctrl && e.key === 'v') {
        e.preventDefault();
        pasteObject();
        return;
      }

      // Ctrl+D — Duplicate
      if (ctrl && e.key === 'd') {
        e.preventDefault();
        if (selectedId) duplicateObject(selectedId);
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
  }, [deleteSelected, copyObject, pasteObject, duplicateObject, setToolMode]);

  return null; // This is a headless component
}
