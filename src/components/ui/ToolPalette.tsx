import { motion } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import type { ToolMode } from '../../types/scene';

interface ToolButtonProps {
  icon: string;
  title: string;
  mode: ToolMode;
  filled?: boolean;
  index: number;
}

function ToolButton({ icon, title, mode, filled, index }: ToolButtonProps) {
  const toolMode = useSceneStore((s) => s.toolMode);
  const setToolMode = useSceneStore((s) => s.setToolMode);
  const isActive = toolMode === mode;

  return (
    <motion.button
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1], delay: 0.2 + index * 0.06 }}
      onClick={() => setToolMode(mode)}
      title={title}
      className={`
        w-[36px] h-[36px] rounded-full flex items-center justify-center
        transition-all duration-300 active:scale-90
        ${isActive
          ? 'bg-primary/15 text-primary shadow-[0_0_10px_rgba(173,198,255,0.2)]'
          : 'text-on-surface-variant hover:text-primary hover:bg-white/5'
        }
      `}
    >
      <span
        className={filled && isActive ? 'icon-filled text-[20px]' : 'icon text-[20px]'}
      >
        {icon}
      </span>
    </motion.button>
  );
}

export default function ToolPalette() {
  const environmentPreset = useUIStore((s) => s.environmentPreset);
  const setEnvironmentPreset = useUIStore((s) => s.setEnvironmentPreset);

  const tools: { icon: string; title: string; mode: ToolMode; filled?: boolean }[] = [
    { icon: 'near_me', title: 'Select (V)', mode: 'select', filled: true },
    { icon: 'open_with', title: 'Move (G)', mode: 'move' },
    { icon: '360', title: 'Rotate (R)', mode: 'rotate' },
    { icon: 'aspect_ratio', title: 'Scale (S)', mode: 'scale' },
    { icon: 'edit', title: 'Draw Land (L)', mode: 'draw-land' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
      className="pointer-events-auto absolute left-[16px] top-[30%] -translate-y-1/2"
    >
      <div className="glass rounded-full py-[12px] px-[6px] flex flex-col items-center gap-[8px]">
        {tools.map((tool, i) => (
          <ToolButton key={tool.mode} index={i} {...tool} />
        ))}

        <div className="w-[24px] h-px bg-white/10 my-[2px]" />

        {/* AI Mask tool */}
        <motion.button
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1], delay: 0.5 }}
          onClick={() => useSceneStore.getState().setToolMode('ai-mask')}
          title="AI Mask (B)"
          className={`
            w-[36px] h-[36px] rounded-full flex items-center justify-center
            transition-all duration-300
            text-primary shadow-[0_0_10px_rgba(173,198,255,0.2)]
            bg-surface-container hover:bg-surface-container-high
          `}
        >
          <span className="icon text-[20px]">brush</span>
        </motion.button>

        <div className="w-[24px] h-px bg-white/10 my-[2px]" />

        {/* Environment Toggle */}
        <div className="flex flex-col gap-[2px] bg-black/20 rounded-full p-[3px]">
          <button
            onClick={() => setEnvironmentPreset('exterior')}
            title="Exterior (Light)"
            className={`
              w-[30px] h-[30px] rounded-full flex items-center justify-center
              transition-all duration-300
              ${environmentPreset === 'exterior'
                ? 'bg-surface-variant text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
              }
            `}
          >
            <span className="icon text-[16px]">light_mode</span>
          </button>
          <button
            onClick={() => setEnvironmentPreset('interior')}
            title="Interior (Dark)"
            className={`
              w-[30px] h-[30px] rounded-full flex items-center justify-center
              transition-all duration-300
              ${environmentPreset === 'interior'
                ? 'bg-surface-variant text-on-surface shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
              }
            `}
          >
            <span className="icon text-[16px]">dark_mode</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
}
