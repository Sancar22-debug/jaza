import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSceneStore } from '../../store/useSceneStore';

interface MenuItem {
  icon: string;
  label: string;
  shortcut?: string;
  action: () => void;
  disabled?: boolean;
  danger?: boolean;
  dividerAfter?: boolean;
}

export default function ContextMenu() {
  const contextMenu = useSceneStore((s) => s.contextMenu);
  const closeContextMenu = useSceneStore((s) => s.closeContextMenu);
  const objects = useSceneStore((s) => s.objects);
  const copyObject = useSceneStore((s) => s.copyObject);
  const pasteObject = useSceneStore((s) => s.pasteObject);
  const duplicateObject = useSceneStore((s) => s.duplicateObject);
  const removeObject = useSceneStore((s) => s.removeObject);
  const clipboard = useSceneStore((s) => s.clipboard);
  const menuRef = useRef<HTMLDivElement>(null);

  const obj = contextMenu ? objects.find((o) => o.id === contextMenu.objectId) : null;
  const isLocked = obj?.locked ?? false;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeContextMenu();
    };

    if (contextMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEsc);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu || !obj) return null;

  const items: MenuItem[] = [
    {
      icon: 'content_copy',
      label: 'Copy',
      shortcut: 'Ctrl+C',
      action: () => { copyObject(contextMenu.objectId); closeContextMenu(); },
    },
    {
      icon: 'content_paste',
      label: 'Paste',
      shortcut: 'Ctrl+V',
      action: () => { pasteObject(); closeContextMenu(); },
      disabled: !clipboard,
    },
    {
      icon: 'content_copy',
      label: 'Duplicate',
      shortcut: 'Ctrl+D',
      action: () => { duplicateObject(contextMenu.objectId); closeContextMenu(); },
      dividerAfter: true,
    },
    {
      icon: isLocked ? 'lock_open' : 'lock',
      label: isLocked ? 'Unlock' : 'Lock',
      action: () => {
        useSceneStore.getState().updateObject(contextMenu.objectId, { locked: !isLocked });
        closeContextMenu();
      },
    },
    {
      icon: obj.visible ? 'visibility_off' : 'visibility',
      label: obj.visible ? 'Hide' : 'Show',
      action: () => {
        useSceneStore.getState().updateObject(contextMenu.objectId, { visible: !obj.visible });
        closeContextMenu();
      },
      dividerAfter: true,
    },
    {
      icon: 'delete',
      label: 'Delete',
      shortcut: 'Del',
      action: () => { removeObject(contextMenu.objectId); closeContextMenu(); },
      disabled: isLocked,
      danger: true,
    },
  ];

  // Clamp position so menu doesn't go off-screen
  const x = Math.min(contextMenu.x, window.innerWidth - 220);
  const y = Math.min(contextMenu.y, window.innerHeight - items.length * 36 - 20);

  return (
    <AnimatePresence>
      <motion.div
        ref={menuRef}
        initial={{ opacity: 0, scale: 0.92, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: -4 }}
        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="fixed z-50 pointer-events-auto"
        style={{ left: x, top: y }}
      >
        <div className="glass-strong rounded-lg py-[4px] w-[200px] shadow-modal overflow-hidden">
          {/* Header */}
          <div className="px-[12px] py-[6px] border-b border-white/5">
            <div className="flex items-center gap-[6px]">
              <span className="icon text-primary text-[14px]">
                {obj.type === 'terrain' ? 'landscape' : obj.type === 'osm-building' ? 'apartment' : obj.type === 'ai-mesh' ? 'auto_awesome' : 'cube'}
              </span>
              <span className="font-geist text-[11px] text-on-surface-variant truncate">{obj.name}</span>
            </div>
          </div>

          {/* Menu Items */}
          {items.map((item, i) => (
            <div key={i}>
              <button
                onClick={item.action}
                disabled={item.disabled}
                className={`
                  w-full px-[12px] py-[7px] flex items-center gap-[8px] transition-colors text-left
                  ${item.disabled
                    ? 'opacity-30 cursor-not-allowed'
                    : item.danger
                      ? 'hover:bg-error/10 text-error/80 hover:text-error'
                      : 'hover:bg-white/5 text-on-surface-variant hover:text-on-surface'
                  }
                `}
              >
                <span className="icon text-[16px]">{item.icon}</span>
                <span className="font-geist text-[12px] flex-1">{item.label}</span>
                {item.shortcut && (
                  <span className="font-geist text-[10px] text-on-surface-variant/40">{item.shortcut}</span>
                )}
              </button>
              {item.dividerAfter && <div className="h-px bg-white/5 mx-[8px] my-[2px]" />}
            </div>
          ))}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
