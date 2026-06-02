import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAIChatStore, generateImgId } from '../../store/useAIChatStore';
import { useSceneStore } from '../../store/useSceneStore';
import { useUIStore } from '../../store/useUIStore';
import {
  designWithAI,
  designWithImage,
  buildResponseMessage,
  checkServer,
  createSceneObjectFromGeneratedElement,
  type QueueUpdate,
} from '../../services/aiArchitectService';
import type { GeneratedElement } from '../../services/aiArchitectService';
import { analyzeSceneHealth, type SceneHealthReport } from '../../services/aiModificationEngine';
import type { GenerationTask } from '../../types/scene';
import { computeSceneBounds } from '../../utils/spatialEngine';

/** Image thumbnail */
function ImageThumb({ src, onRemove }: { src: string; onRemove?: () => void }) {
  return (
    <div className="relative group w-[56px] h-[56px] rounded-lg overflow-hidden border border-white/10 shrink-0">
      <img src={src} alt="ref" className="w-full h-full object-cover" />
      {onRemove && (
        <button
          onClick={onRemove}
          className="absolute top-0 right-0 w-[18px] h-[18px] bg-red-500/80 rounded-bl-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <span className="icon text-[12px] text-white">close</span>
        </button>
      )}
    </div>
  );
}

/** Chat message bubble */
function ChatBubble({ message }: { message: import('../../types/scene').ChatMessage }) {
  const isUser = message.role === 'user';
  const isPending = message.status === 'pending';
  const isStreaming = message.status === 'streaming';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-[10px]`}
    >
      <div
        className={`max-w-[85%] rounded-2xl px-[14px] py-[10px] text-[13px] font-geist leading-relaxed ${
          isUser
            ? 'bg-primary/15 text-on-surface border border-primary/20 rounded-br-md'
            : 'bg-white/5 text-on-surface border border-white/5 rounded-bl-md'
        }`}
      >
        {/* Reference images */}
        {message.images && message.images.length > 0 && (
          <div className="flex gap-[6px] mb-[8px] flex-wrap">
            {message.images.map((img) => (
              <ImageThumb key={img.id} src={img.dataUrl} />
            ))}
          </div>
        )}

        {/* Message content */}
        {isPending ? (
          <div className="flex items-center gap-[8px]">
            <div className="flex gap-[4px]">
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
            <span className="text-on-surface-variant/50 text-[11px]">AI is analyzing scene...</span>
          </div>
        ) : isStreaming ? (
          <div className="whitespace-pre-wrap">
            {message.content}
            <span className="inline-block w-[2px] h-[14px] bg-primary/60 ml-[2px] align-middle animate-pulse" />
          </div>
        ) : (
          <div className="whitespace-pre-wrap">{message.content}</div>
        )}

        {/* Generated objects badge */}
        {message.generatedObjectIds && message.generatedObjectIds.length > 0 && (
          <div className="mt-[6px] flex items-center gap-[4px] text-[10px] text-primary/70">
            <span className="icon text-[14px]">view_in_ar</span>
            {message.generatedObjectIds.length} element(s) added to scene
          </div>
        )}

        {/* Timestamp */}
        <div className={`text-[9px] mt-[4px] ${isUser ? 'text-primary/40' : 'text-on-surface-variant/30'}`}>
          {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </motion.div>
  );
}

/** Server status indicator */
function ServerStatus({ connected, aiBrain }: { connected: boolean; aiBrain: boolean }) {
  if (!connected) {
    return (
      <div className="flex items-center gap-[6px] px-[10px] py-[4px] rounded-lg bg-red-500/10 border border-red-500/20">
        <div className="w-[6px] h-[6px] rounded-full bg-red-500" />
        <span className="text-[10px] text-red-400 font-geist">Server offline</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-[6px] px-[10px] py-[4px] rounded-lg bg-emerald-500/10 border border-emerald-500/20">
      <div className={`w-[6px] h-[6px] rounded-full ${aiBrain ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
      <span className="text-[10px] text-emerald-400 font-geist">
        {aiBrain ? 'AI Brain Active' : 'Generators Only'}
      </span>
    </div>
  );
}

/** Generation queue visualization */
function GenerationQueuePanel() {
  const queue = useAIChatStore((s) => s.generationQueue);
  const clearQueue = useAIChatStore((s) => s.clearGenerationQueue);

  if (queue.overallStatus === 'idle' || queue.tasks.length === 0) return null;

  const statusColors: Record<string, string> = {
    queued: 'bg-white/10',
    'analyzing-scene': 'bg-primary/20',
    'generating-assets': 'bg-amber-500/20',
    'validating-placements': 'bg-sky-500/20',
    'auto-repairing': 'bg-orange-500/20',
    complete: 'bg-emerald-500/20',
    failed: 'bg-red-500/20',
  };

  const statusIcons: Record<string, string> = {
    queued: 'schedule',
    'analyzing-scene': 'psychology',
    'generating-assets': 'token',
    'validating-placements': 'rule',
    'auto-repairing': 'build',
    complete: 'check_circle',
    failed: 'error',
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="px-[14px] py-[8px] border-t border-white/5 shrink-0 overflow-hidden"
    >
      <div className="flex items-center justify-between mb-[6px]">
        <span className="text-[10px] text-on-surface-variant/60 font-geist font-medium uppercase tracking-wider">
          Generation Queue
        </span>
        <div className="flex items-center gap-[6px]">
          <span className="text-[10px] text-emerald-400/70">{queue.completedTasks}/{queue.totalTasks}</span>
          {queue.overallStatus === 'complete' && (
            <button onClick={clearQueue} className="text-[10px] text-on-surface-variant/40 hover:text-on-surface-variant">
              Clear
            </button>
          )}
        </div>
      </div>
      <div className="space-y-[4px] max-h-[120px] overflow-y-auto">
        {queue.tasks.map((task) => (
          <div
            key={task.id}
            className={`flex items-center gap-[8px] px-[10px] py-[5px] rounded-lg text-[11px] font-geist ${
              statusColors[task.status] || 'bg-white/5'
            } ${queue.activeTaskId === task.id ? 'ring-1 ring-primary/30' : ''}`}
          >
            <span className="icon text-[14px] text-on-surface-variant/70">
              {statusIcons[task.status] || 'token'}
            </span>
            <span className="flex-1 truncate text-on-surface/80">{task.name}</span>
            {task.progressMessage && (
              <span className="text-[9px] text-on-surface-variant/50 shrink-0">{task.progressMessage}</span>
            )}
            {task.status === 'complete' && (
              <span className="icon text-emerald-400 text-[14px]">check</span>
            )}
            {task.status === 'failed' && (
              <span className="icon text-red-400 text-[14px]">error</span>
            )}
          </div>
        ))}
      </div>
      {/* Overall progress bar */}
      <div className="mt-[6px] h-[3px] bg-white/5 rounded-full overflow-hidden">
        <motion.div
          className="h-full bg-gradient-to-r from-primary/60 to-emerald-400/60"
          initial={{ width: 0 }}
          animate={{ width: `${queue.totalTasks > 0 ? (queue.completedTasks / queue.totalTasks) * 100 : 0}%` }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
    </motion.div>
  );
}

/** Placement preview commit/reject controls */
function PreviewControls() {
  const preview = useAIChatStore((s) => s.placementPreview);
  const commitPreview = useAIChatStore((s) => s.commitPlacementPreview);
  const rejectPreview = useAIChatStore((s) => s.rejectPlacementPreview);
  const addObject = useSceneStore((s) => s.addObject);

  if (!preview || preview.state === 'hidden' || preview.state === 'rejected' || preview.state === 'committed') return null;

  const validCount = preview.elements.filter((el) => el.valid).length;
  const invalidCount = preview.elements.filter((el) => !el.valid).length;

  const handleCommit = () => {
    // Add all valid elements to the scene
    for (const el of preview.elements) {
      if (!el.valid) continue;
      const sceneObj = createSceneObjectFromGeneratedElement({
        id: el.id,
        name: el.name,
        type: el.type,
        position: el.position,
        rotation: el.rotation,
        scale: el.scale,
        dimensions: el.dimensions,
        material: el.material,
        visible: true,
        modelUrl: el.modelUrl,
      });
      addObject(sceneObj);
    }
    commitPreview();
  };

  const handleReject = () => {
    rejectPreview();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="px-[14px] py-[10px] border-t border-white/5 shrink-0 bg-gradient-to-b from-white/3 to-transparent"
    >
      <div className="flex items-center justify-between mb-[8px]">
        <span className="text-[11px] font-geist font-medium text-on-surface/80">
          Placement Preview
        </span>
        <div className="flex items-center gap-[8px]">
          {invalidCount > 0 && (
            <span className="text-[10px] text-red-400/80">{invalidCount} invalid</span>
          )}
          <span className="text-[10px] text-emerald-400/80">{validCount} valid</span>
        </div>
      </div>
      <p className="text-[10px] text-on-surface-variant/50 mb-[10px] leading-relaxed">
        {preview.designIntent}
      </p>
      <div className="flex gap-[8px]">
        <button
          onClick={handleCommit}
          className="flex-1 py-[6px] px-[12px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/20 text-emerald-300 text-[11px] font-geist font-medium transition-all flex items-center justify-center gap-[6px]"
        >
          <span className="icon text-[14px]">check</span>
          Commit {validCount} Valid
          <span className="hidden sm:inline font-geist text-[9px] text-emerald-300/50 bg-emerald-500/10 px-[4px] py-[1px] rounded">Enter</span>
        </button>
        <button
          onClick={handleReject}
          className="py-[6px] px-[12px] rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-300 text-[11px] font-geist font-medium transition-all flex items-center gap-[6px]"
        >
          <span className="icon text-[14px]">close</span>
          Reject
          <span className="hidden sm:inline font-geist text-[9px] text-red-300/50 bg-red-500/10 px-[4px] py-[1px] rounded">Esc</span>
        </button>
      </div>
    </motion.div>
  );
}

/** Scene health report panel */
function SceneHealthPanel({ report }: { report: SceneHealthReport }) {
  const healthColors: Record<string, string> = {
    excellent: 'text-emerald-400',
    good: 'text-sky-400',
    fair: 'text-amber-400',
    poor: 'text-orange-400',
    critical: 'text-red-400',
  };
  const healthBg: Record<string, string> = {
    excellent: 'bg-emerald-500/10 border-emerald-500/20',
    good: 'bg-sky-500/10 border-sky-500/20',
    fair: 'bg-amber-500/10 border-amber-500/20',
    poor: 'bg-orange-500/10 border-orange-500/20',
    critical: 'bg-red-500/10 border-red-500/20',
  };

  const metrics = [
    { label: 'Overlaps', value: report.overlapCount, warning: report.overlapCount > 0 },
    { label: 'Outside terrain', value: report.objectsOutsideTerrain, warning: report.objectsOutsideTerrain > 0 },
    { label: 'Cramped pairs', value: report.crampedPairs, warning: report.crampedPairs > 0 },
    { label: 'Unrealistic scale', value: report.unrealisticScaleCount, warning: report.unrealisticScaleCount > 0 },
    { label: 'Edge violations', value: report.edgeViolationCount, warning: report.edgeViolationCount > 0 },
    { label: 'Dead zones', value: report.deadZoneCount, warning: report.deadZoneCount > 2 },
    { label: 'Clutter clusters', value: report.clutterClusterCount, warning: report.clutterClusterCount > 2 },
    { label: 'Visual balance', value: `${Math.round(report.visualBalanceScore * 100)}%`, warning: report.visualBalanceScore < 0.4 },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="px-[14px] py-[8px] border-t border-white/5 shrink-0 overflow-hidden"
    >
      <div className={`rounded-lg border p-[10px] ${healthBg[report.overallHealth] || 'bg-white/5 border-white/10'}`}>
        <div className="flex items-center justify-between mb-[8px]">
          <span className="text-[10px] text-on-surface-variant/60 font-geist font-medium uppercase tracking-wider">
            Scene Health
          </span>
          <span className={`text-[11px] font-geist font-semibold ${healthColors[report.overallHealth] || 'text-on-surface-variant'}`}>
            {report.overallHealth.charAt(0).toUpperCase() + report.overallHealth.slice(1)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-[6px]">
          {metrics.map((m) => (
            <div key={m.label} className="flex items-center justify-between">
              <span className="text-[10px] text-on-surface-variant/60 font-geist">{m.label}</span>
              <span className={`text-[10px] font-mono font-medium ${m.warning ? 'text-red-400/80' : 'text-on-surface/70'}`}>
                {m.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

export default function AIArchitectPanel() {
  const isOpen = useAIChatStore((s) => s.isOpen);
  const isMinimized = useAIChatStore((s) => s.isMinimized);
  const messages = useAIChatStore((s) => s.messages);
  const pendingImages = useAIChatStore((s) => s.pendingImages);
  const isProcessing = useAIChatStore((s) => s.isProcessing);
  const generationQueue = useAIChatStore((s) => s.generationQueue);
  const togglePanel = useAIChatStore((s) => s.togglePanel);
  const setMinimized = useAIChatStore((s) => s.setMinimized);
  const sendUserMessage = useAIChatStore((s) => s.sendUserMessage);
  const createAssistantMessage = useAIChatStore((s) => s.createAssistantMessage);
  const updateMessage = useAIChatStore((s) => s.updateMessage);
  const addPendingImage = useAIChatStore((s) => s.addPendingImage);
  const removePendingImage = useAIChatStore((s) => s.removePendingImage);
  const setProcessing = useAIChatStore((s) => s.setProcessing);
  const initGenerationQueue = useAIChatStore((s) => s.initGenerationQueue);
  const updateTaskStatus = useAIChatStore((s) => s.updateTaskStatus);
  const completeTask = useAIChatStore((s) => s.completeTask);
  const failTask = useAIChatStore((s) => s.failTask);
  const clearGenerationQueue = useAIChatStore((s) => s.clearGenerationQueue);
  const setPlacementPreview = useAIChatStore((s) => s.setPlacementPreview);
  const clearMessages = useAIChatStore((s) => s.clearMessages);

  const objects = useSceneStore((s) => s.objects);
  const addObject = useSceneStore((s) => s.addObject);
  const selectObjects = useSceneStore((s) => s.selectObjects);
  const requestSceneFocus = useUIStore((s) => s.requestSceneFocus);

  const [input, setInput] = useState('');
  const [healthOpen, setHealthOpen] = useState(false);
  const [serverStatus, setServerStatus] = useState<{ connected: boolean; aiBrain: boolean }>({
    connected: false,
    aiBrain: false,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const terrain = objects.find((o) => o.type === 'terrain');
  const healthReport = useMemo(() => analyzeSceneHealth(objects, terrain), [objects, terrain]);

  // Check server status periodically
  useEffect(() => {
    if (!isOpen) return;
    const check = async () => {
      const health = await checkServer();
      setServerStatus({
        connected: health !== null,
        aiBrain: health?.ai_brain ?? false,
      });
    };
    check();
    const interval = setInterval(check, 15000);
    return () => clearInterval(interval);
  }, [isOpen]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, generationQueue.tasks]);

  const handleImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        addPendingImage({
          id: generateImgId(),
          dataUrl: ev.target?.result as string,
          file,
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  }, [addPendingImage]);

  const insertGeneratedSceneObjects = useCallback((elements: GeneratedElement[]) => {
    const sceneObjects = elements.map((element) => createSceneObjectFromGeneratedElement(element));
    // eslint-disable-next-line no-console
    console.log('Converted SceneObjects:', sceneObjects);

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

    // eslint-disable-next-line no-console
    console.log('Inserted objects:', insertedIds.length);

    return insertedIds;
  }, [addObject, requestSceneFocus, selectObjects]);



  const handleSend = useCallback(async () => {
    if ((!input.trim() && pendingImages.length === 0) || isProcessing) return;

    const userText = input.trim();
    const hasImages = pendingImages.length > 0;
    const imageFiles = pendingImages.map((img) => img.file).filter(Boolean) as File[];

    sendUserMessage(userText || '(reference image)');
    setInput('');
    setProcessing(true);
    clearGenerationQueue();

    // Initialize a single design task in the queue
    const designTaskId = `design-${Date.now()}`;
    initGenerationQueue([{
      id: designTaskId,
      name: hasImages ? 'Image-based Design' : userText.slice(0, 40),
      type: 'design',
      backend: hasImages ? 'image-to-3d' : 'hf3d',
      status: 'queued',
      prompt: userText,
    }]);

    const assistantId = createAssistantMessage();

    const handleQueueUpdate = (update: QueueUpdate) => {
      const phaseToStatus: Record<string, GenerationTask['status']> = {
        connecting: 'analyzing-scene',
        analyzing: 'analyzing-scene',
        designing: 'generating-assets',
        generating: 'generating-assets',
        validating: 'validating-placements',
        repairing: 'auto-repairing',
        retrying: 'auto-repairing',
        complete: 'complete',
        error: 'failed',
      };
      updateTaskStatus(designTaskId, phaseToStatus[update.phase] || 'queued', {
        progressMessage: update.message,
      });
      if (update.phase === 'complete') {
        completeTask(designTaskId);
      } else if (update.phase === 'error') {
        failTask(designTaskId, update.message);
      }
    };

    try {
      let result;

      if (hasImages && imageFiles.length > 0) {
        updateMessage(assistantId, {
          content: '🖼️ AI is analyzing your reference image and scene layout...',
          status: 'streaming',
        });
        result = await designWithImage(
          imageFiles[0],
          userText,
          objects,
          (msg) => updateMessage(assistantId, { content: msg, status: 'streaming' }),
          handleQueueUpdate
        );
      } else {
        updateMessage(assistantId, {
          content: '🧠 AI is analyzing your scene and designing...',
          status: 'streaming',
        });
        result = await designWithAI(
          userText,
          objects,
          (msg) => updateMessage(assistantId, { content: msg, status: 'streaming' }),
          handleQueueUpdate
        );
      }

      if (result.success && result.generated.length > 0) {
        const insertedIds = insertGeneratedSceneObjects(result.generated);
        setPlacementPreview(null);

        // Environmental settings intentionally NOT applied — keep consistent environment

        const responseMsg = insertedIds.length > 0
          ? buildResponseMessage(result)
          : 'Backend generated a response, but no valid scene objects were inserted.';
        updateMessage(assistantId, {
          content: responseMsg,
          status: insertedIds.length > 0 ? 'complete' : 'error',
          generatedObjectIds: insertedIds,
        });
      } else if (result.success && result.generated.length === 0) {
        // Environmental settings intentionally NOT applied — keep consistent environment
        updateMessage(assistantId, {
          content: result.message || 'Backend generated a response, but no valid scene objects were inserted.',
          status: 'error',
        });
      } else {
        updateMessage(assistantId, {
          content: result.message || 'Design failed. Check the AI server.',
          status: 'error',
        });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      updateMessage(assistantId, {
        content: `❌ Error: ${errMsg}\n\nMake sure the AI server is running:\n\`\`\`\ncd ai-server && python3 server.py\n\`\`\``,
        status: 'error',
      });
      failTask(designTaskId, errMsg);
    } finally {
      setProcessing(false);
    }
  }, [input, pendingImages, isProcessing, objects, sendUserMessage, createAssistantMessage, updateMessage, setProcessing, clearGenerationQueue, initGenerationQueue, updateTaskStatus, completeTask, failTask, insertGeneratedSceneObjects, setPlacementPreview]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, x: -30, scale: 0.95 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={{ opacity: 0, x: -30, scale: 0.95 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-auto absolute left-[72px] bottom-[80px] top-[80px] w-[380px] z-30 flex flex-col"
      >
        <div className="glass-strong rounded-2xl flex flex-col h-full overflow-hidden shadow-[0_8px_48px_rgba(0,0,0,0.5)]">

          {/* ─── Header ─── */}
          <div className="p-[14px] border-b border-white/5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-[10px]">
              <div className="w-[32px] h-[32px] rounded-xl bg-gradient-to-br from-primary/30 to-purple-500/20 flex items-center justify-center">
                <span className="icon-filled text-primary text-[18px]">auto_awesome</span>
              </div>
              <div>
                <h3 className="font-geist text-[14px] font-semibold text-on-surface leading-tight">AI Land Designer</h3>
                <ServerStatus connected={serverStatus.connected} aiBrain={serverStatus.aiBrain} />
              </div>
            </div>
            <div className="flex items-center gap-[4px]">
              <button
                onClick={() => setHealthOpen(!healthOpen)}
                title="Scene health report"
                className={`w-[28px] h-[28px] rounded-lg flex items-center justify-center transition-all ${healthOpen ? 'text-primary bg-primary/10' : 'text-on-surface-variant hover:text-on-surface hover:bg-white/10'}`}
              >
                <span className="icon text-[16px]">monitor_heart</span>
              </button>
              <button
                onClick={clearMessages}
                title="Clear chat"
                className="w-[28px] h-[28px] rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-white/10 transition-all"
              >
                <span className="icon text-[16px]">delete_sweep</span>
              </button>
              <button
                onClick={() => setMinimized(!isMinimized)}
                className="w-[28px] h-[28px] rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-white/10 transition-all"
              >
                <span className="icon text-[16px]">{isMinimized ? 'expand_less' : 'expand_more'}</span>
              </button>
              <button
                onClick={togglePanel}
                className="w-[28px] h-[28px] rounded-lg flex items-center justify-center text-on-surface-variant hover:text-red-400 hover:bg-red-500/10 transition-all"
              >
                <span className="icon text-[16px]">close</span>
              </button>
            </div>
          </div>

          {!isMinimized && (
            <>
              {/* ─── Messages ─── */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-[14px] space-y-0">
                {messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center py-[32px]">
                    <div className="w-[56px] h-[56px] rounded-2xl bg-gradient-to-br from-primary/20 to-emerald-500/10 flex items-center justify-center mb-[16px]">
                      <span className="icon-filled text-primary/60 text-[28px]">landscape</span>
                    </div>
                    <p className="font-geist text-[13px] text-on-surface/80 font-medium mb-[6px]">AI Land Designer</p>
                    <p className="font-geist text-[11px] text-on-surface-variant/50 leading-relaxed max-w-[260px]">
                      I understand your scene — terrain, buildings, and all objects. Tell me what you want and I'll design it with perfect placement.
                    </p>
                    <div className="mt-[16px] space-y-[6px] w-full max-w-[260px]">
                      {[
                        'Add a wooden fence around my land',
                        'Design a beautiful garden with flowers and trees',
                        'Create a stone path from the gate to the house',
                        'Make the whole property look beautiful',
                        'Add ornamental iron fencing with a hedge inside',
                      ].map((s) => (
                        <button
                          key={s}
                          onClick={() => setInput(s)}
                          className="w-full text-left px-[12px] py-[8px] rounded-lg bg-white/5 hover:bg-white/10 text-on-surface-variant text-[11px] font-geist transition-colors border border-white/5"
                        >
                          "{s}"
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((msg) => (
                  <ChatBubble key={msg.id} message={msg} />
                ))}
              </div>

              {/* ─── Generation Queue ─── */}
              <GenerationQueuePanel />

              {/* ─── Scene Health Report ─── */}
              {healthOpen && <SceneHealthPanel report={healthReport} />}

              {/* ─── Placement Preview Controls ─── */}
              <PreviewControls />

              {/* ─── Pending Images ─── */}
              {pendingImages.length > 0 && (
                <div className="px-[14px] py-[8px] border-t border-white/5 shrink-0">
                  <div className="flex gap-[6px] flex-wrap">
                    {pendingImages.map((img) => (
                      <ImageThumb key={img.id} src={img.dataUrl} onRemove={() => removePendingImage(img.id)} />
                    ))}
                  </div>
                </div>
              )}

              {/* ─── Input Area ─── */}
              <div className="p-[12px] border-t border-white/5 shrink-0">
                <div className={`flex items-end gap-[8px] rounded-xl px-[12px] py-[8px] transition-all duration-300 ${
                  isProcessing ? 'ai-glow-active' : 'bg-white/5 border border-white/10 focus-within:border-primary/30'
                }`}>
                  {/* Image upload */}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessing}
                    className="w-[32px] h-[32px] rounded-lg flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-primary/10 transition-all shrink-0 disabled:opacity-30"
                    title="Upload reference image"
                  >
                    <span className="icon text-[18px]">add_photo_alternate</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />

                  {/* Text input */}
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={isProcessing}
                    placeholder="Tell me what to design..."
                    className="flex-1 bg-transparent text-on-surface font-geist text-[13px] outline-none resize-none min-h-[32px] max-h-[80px] placeholder-on-surface-variant/40 disabled:opacity-40"
                    rows={1}
                  />

                  {/* Send button */}
                  <button
                    onClick={handleSend}
                    disabled={isProcessing || (!input.trim() && pendingImages.length === 0)}
                    className={`w-[32px] h-[32px] rounded-lg flex items-center justify-center transition-all shrink-0 ${
                      isProcessing
                        ? 'bg-primary/20 text-primary animate-pulse cursor-wait'
                        : 'bg-primary hover:bg-primary-container text-on-primary disabled:opacity-30 disabled:cursor-not-allowed shadow-[0_0_8px_rgba(173,198,255,0.2)]'
                    }`}
                  >
                    <span className="icon text-[18px]">{isProcessing ? 'hourglass_top' : 'send'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
