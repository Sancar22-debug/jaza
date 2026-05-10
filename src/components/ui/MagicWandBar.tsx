import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import { useAIChatStore } from '../../store/useAIChatStore';
import { generateModelFromPrompt } from '../../services/aiService';

function generateId(): string {
  return 'ai-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

export default function MagicWandBar() {
  const [prompt, setPrompt] = useState('');
  const generation = useUIStore((s) => s.generation);
  const setGeneration = useUIStore((s) => s.setGeneration);
  const addObject = useSceneStore((s) => s.addObject);
  const toggleAIPanel = useAIChatStore((s) => s.togglePanel);
  const isAIPanelOpen = useAIChatStore((s) => s.isOpen);

  const isGenerating = generation.status === 'generating';

  const handleGenerate = useCallback(async () => {
    if (!prompt.trim() || isGenerating) return;

    setGeneration({ status: 'generating', prompt: prompt.trim(), progress: 'Initializing...' });

    const result = await generateModelFromPrompt(prompt.trim(), (msg) => {
      setGeneration({ progress: msg });
    });

    if (result.success && result.modelUrl) {
      addObject({
        id: generateId(),
        name: prompt.trim().substring(0, 30),
        type: 'ai-mesh',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dimensions: { width: 5, height: 5, depth: 5 },
        modelUrl: result.modelUrl,
        material: { name: 'AI Generated', color: '#4b8eff' },
        visible: true,
      });
      setGeneration({ status: 'complete', progress: 'Model generated!' });
    } else {
      addObject({
        id: generateId(),
        name: prompt.trim().substring(0, 30),
        type: 'ai-mesh',
        position: [0, 5, 0],
        rotation: [0, 0, 0],
        scale: [5, 5, 5],
        dimensions: { width: 5, height: 5, depth: 5 },
        material: { name: 'AI Placeholder', color: '#4b8eff' },
        visible: true,
      });
      setGeneration({
        status: 'complete',
        progress: result.error || 'Created placeholder. AI space may be busy.',
      });
    }

    setTimeout(() => setGeneration({ status: 'idle', progress: '' }), 4000);
    setPrompt('');
  }, [prompt, isGenerating, addObject, setGeneration]);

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
      className="pointer-events-auto absolute bottom-[24px] left-[80px] right-[80px] z-20 flex justify-center"
    >
      <div className="w-full max-w-[720px] flex flex-col items-center">
        <div className="w-full flex items-center gap-[10px]">
          {/* AI Architect Panel Toggle */}
          <button
            id="ai-architect-toggle"
            onClick={toggleAIPanel}
            title="Open AI Architect Chat"
            className={`
              shrink-0 w-[44px] h-[44px] rounded-xl flex items-center justify-center
              transition-all duration-300 shadow-lg
              ${isAIPanelOpen
                ? 'bg-primary text-on-primary shadow-[0_0_20px_rgba(173,198,255,0.4)] scale-105'
                : 'bg-surface/60 backdrop-blur-lg border border-primary/30 text-primary hover:bg-primary/20 hover:shadow-[0_0_15px_rgba(173,198,255,0.25)]'
              }
            `}
          >
            <span className="icon-filled text-[22px]">architecture</span>
          </button>

          {/* Main prompt bar */}
          <div className={`
            flex-1 relative overflow-hidden rounded-xl flex items-center px-[16px] py-[10px]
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

            <span className="icon-filled text-primary mr-[12px] text-[22px] shrink-0 relative z-10">
              auto_awesome
            </span>

            <input
              id="ai-prompt-input"
              type="text"
              className="bg-transparent border-none focus:ring-0 text-on-surface font-geist text-[15px] flex-1 min-w-0 placeholder-on-surface-variant/50 outline-none relative z-10"
              placeholder="Quick generate — describe any 3D object..."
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
                px-[20px] py-[8px] rounded-lg transition-all duration-300 ml-[12px] shrink-0 whitespace-nowrap
                shadow-[0_0_10px_rgba(173,198,255,0.3)]
                ${isGenerating
                  ? 'bg-primary/30 text-primary cursor-wait'
                  : 'bg-primary hover:bg-primary-container text-on-primary disabled:opacity-40 disabled:cursor-not-allowed'
                }
              `}
            >
              {isGenerating ? 'Generating...' : 'Generate'}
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
