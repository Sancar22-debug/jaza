import { motion, AnimatePresence } from 'framer-motion';
import { useUIStore } from '../../store/useUIStore';

export default function TransformDeltaOverlay() {
  const transformDelta = useUIStore((s) => s.transformDelta);

  return (
    <AnimatePresence>
      {transformDelta && (
        <motion.div
          initial={{ opacity: 0, y: 10, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.95 }}
          className="absolute bottom-[24px] left-1/2 -translate-x-1/2 z-50 pointer-events-none"
        >
          <div className="glass-strong rounded-full px-[16px] py-[8px] flex items-center gap-[8px] shadow-modal border border-primary/20">
            <span className="icon text-primary text-[16px]">
              {transformDelta.startsWith('Move') ? 'drag_indicator' : transformDelta.startsWith('Scale') ? 'aspect_ratio' : '360'}
            </span>
            <span className="font-geist text-[13px] text-on-surface font-medium tracking-wide">
              {transformDelta}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
