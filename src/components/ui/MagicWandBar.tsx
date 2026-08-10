import { useState, useCallback, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import { useAIChatStore } from '../../store/useAIChatStore';
import { createSceneObjectFromGeneratedElement, designWithAI } from '../../services/aiArchitectService';
import type { GeneratedElement } from '../../services/aiArchitectService';
import { computeSceneBounds } from '../../utils/spatialEngine';

export default function MagicWandBar() {
  const [prompt, setPrompt] = useState('');
  const generation = useUIStore((s) => s.generation);
  const setGeneration = useUIStore((s) => s.setGeneration);
  const requestSceneFocus = useUIStore((s) => s.requestSceneFocus);
  const objects = useSceneStore((s) => s.objects);
  const addObject = useSceneStore((s) => s.addObject);
  const selectObjects = useSceneStore((s) => s.selectObjects);
  const toggleAIPanel = useAIChatStore((s) => s.togglePanel);
  const isAIPanelOpen = useAIChatStore((s) => s.isOpen);
  const openPanel = useAIChatStore((s) => s.openPanel);
  const setPlacementPreview = useAIChatStore((s) => s.setPlacementPreview);
  const placementPreview = useAIChatStore((s) => s.placementPreview);
  const commitPlacementPreview = useAIChatStore((s) => s.commitPlacementPreview);
  const rejectPlacementPreview = useAIChatStore((s) => s.rejectPlacementPreview);
  const workspacePanelOpen = useUIStore((s) => s.workspacePanelOpen);

  const isGenerating = generation.status === 'generating';

  const insertGeneratedSceneObjects = useCallback((elements: GeneratedElement[]) => {
    const sceneObjects = elements.map((element) => createSceneObjectFromGeneratedElement(element));
    for (const sceneObject of sceneObjects) {
      addObject(sceneObject);
    }

    const insertedIds = sceneObjects.map((sceneObject) => sceneObject.id);
    if (insertedIds.length > 0) {
      selectObjects(insertedIds);
      const bounds = computeSceneBounds(sceneObjects);
      if (bounds) {
        requestSceneFocus(
          [bounds.centerX, bounds.centerY, bounds.centerZ],
          Math.max(bounds.width, bounds.depth, bounds.height, 12)
        );
      }
    }

    return insertedIds;
  }, [addObject, requestSceneFocus, selectObjects]);

  // Global keyboard shortcuts for preview commit / reject
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!placementPreview || placementPreview.state !== 'visible') return;
      // Don't trigger if user is typing in an input
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        commitPlacementPreview();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        rejectPlacementPreview();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [placementPreview, commitPlacementPreview, rejectPlacementPreview]);

  const handleGenerate = useCallback(async () => {
    if (!prompt.trim() || isGenerating) return;

    setGeneration({ status: 'generating', prompt: prompt.trim(), progress: 'Connecting to AI...' });

    const result = await designWithAI(prompt.trim(), objects, (msg) => {
      setGeneration({ progress: msg });
    });

    if (result.success && result.generated.length > 0) {
      const insertedIds = insertGeneratedSceneObjects(result.generated);
      setPlacementPreview(null);

      // Environmental settings intentionally NOT applied — keep consistent environment

      // Auto-open AI panel so the user sees commit/reject controls
      if (!isAIPanelOpen) {
        openPanel();
      }

      setGeneration({
        status: insertedIds.length > 0 ? 'complete' : 'error',
        progress: insertedIds.length > 0
          ? `✓ ${insertedIds.length} element(s) added to scene`
          : 'Backend generated a response, but no valid scene objects were inserted.',
      });
    } else if (result.success && result.generated.length === 0) {
      // Environmental settings intentionally NOT applied — keep consistent environment
      setGeneration({
        status: 'error',
        progress: result.message || 'Backend generated a response, but no valid scene objects were inserted.',
      });
    } else {
      setGeneration({
        status: 'complete',
        progress: result.message || 'AI design failed. Check server.',
      });
    }

    setTimeout(() => setGeneration({ status: 'idle', progress: '' }), 6000);
    setPrompt('');
  }, [prompt, isGenerating, objects, setGeneration, setPlacementPreview, openPanel, isAIPanelOpen, insertGeneratedSceneObjects]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleGenerate();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.4 }}
      className={`pointer-events-auto absolute bottom-[24px] left-[80px] right-[80px] z-20 flex justify-center transition-[right] duration-300 ease-jaza ${workspacePanelOpen ? 'min-[901px]:right-[316px]' : 'min-[901px]:right-[80px]'} max-[900px]:bottom-[16px] max-[900px]:right-[8px]`}
    >
      <div className="w-full max-w-[720px] flex flex-col items-center">
        <div className="w-full flex items-center gap-[10px]">
          {/* AI Architect Panel Toggle */}
          <button
            id="ai-architect-toggle"
            onClick={toggleAIPanel}
            title="Open AI Land Designer"
            className={`
              shrink-0 w-[44px] h-[44px] rounded-xl flex items-center justify-center
              transition-all duration-300 shadow-lg
              ${isAIPanelOpen
                ? 'bg-primary text-on-primary shadow-[0_0_20px_rgba(173,198,255,0.4)] scale-105'
                : 'bg-surface/60 backdrop-blur-lg border border-primary/30 text-primary hover:bg-primary/20 hover:shadow-[0_0_15px_rgba(173,198,255,0.25)]'
              }
            `}
          >
            <span className="icon-filled text-[22px]">landscape</span>
          </button>

          {/* Main prompt bar */}
          <div className={`
            flex-1 relative overflow-hidden rounded-xl flex items-center px-[16px] py-[10px] max-md:px-[10px]
            transition-all duration-500 group
            ${isGenerating
              ? 'ai-glow-active'
              : 'ai-glow hover:shadow-[0_0_20px_rgba(173,198,255,0.25)]'
            }
            bg-surface/40 backdrop-blur-lg
          `}>
            {/* Internal shimmer glow */}
            <div className="absolute inset-0 bg-gradient-to-r from-primary/0 via-primary/5 to-primary/0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

            {/* Loading shimmer overlay */}
            {isGenerating && (
              <div className="absolute inset-0 shimmer pointer-events-none" />
            )}

            <span className="icon-filled text-primary mr-[12px] text-[22px] shrink-0 relative z-10 max-md:hidden">
              auto_awesome
            </span>

            <input
              id="ai-prompt-input"
              type="text"
              className="bg-transparent border-none focus:ring-0 text-on-surface font-geist text-[15px] flex-1 min-w-0 placeholder-on-surface-variant/50 outline-none relative z-10"
              placeholder="Tell AI what to design on your land..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGenerating}
            />

            <button
              id="generate-btn"
              onClick={handleGenerate}
              disabled={isGenerating || !prompt.trim()}
              className={`
                relative z-10 font-geist text-[12px] font-semibold tracking-wide
                px-[20px] py-[8px] rounded-lg transition-all duration-300 ml-[12px] shrink-0 whitespace-nowrap max-md:px-[14px] max-md:ml-[8px]
                shadow-[0_0_10px_rgba(173,198,255,0.3)]
                ${isGenerating
                  ? 'bg-primary/30 text-primary cursor-wait'
                  : 'bg-primary hover:bg-primary-container text-on-primary disabled:opacity-40 disabled:cursor-not-allowed'
                }
              `}
            >
              {isGenerating ? 'Designing...' : 'Design'}
            </button>
          </div>
        </div>

        {/* Status message */}
        {generation.progress && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mt-[8px]"
          >
            <span className="text-on-surface-variant/60 font-geist text-[11px] tracking-wide bg-surface/60 backdrop-blur-md px-[12px] py-[4px] rounded-full">
              {generation.progress}
            </span>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
