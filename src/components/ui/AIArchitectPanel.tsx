import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAIChatStore, generateImgId } from '../../store/useAIChatStore';
import { useSceneStore } from '../../store/useSceneStore';
import {
  createSmartObjects,
  parseModification,
  generateFromText,
  generateFromImage,
  generateAssistantResponse,
} from '../../services/aiArchitectService';

function generateObjId(): string {
  return 'ai-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

/** Image thumbnail in the pending area or message */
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

/** Single chat message bubble */
function ChatBubble({ message }: { message: import('../../types/scene').ChatMessage }) {
  const isUser = message.role === 'user';
  const isPending = message.status === 'pending';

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

        {/* Message text */}
        {isPending ? (
          <div className="flex items-center gap-[8px]">
            <div className="flex gap-[4px]">
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-[6px] h-[6px] rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
            <span className="text-on-surface-variant/50 text-[11px]">Thinking...</span>
          </div>
        ) : (
          <div className="whitespace-pre-wrap">{message.content}</div>
        )}

        {/* Generated objects badge */}
        {message.generatedObjectIds && message.generatedObjectIds.length > 0 && (
          <div className="mt-[6px] flex items-center gap-[4px] text-[10px] text-primary/70">
            <span className="icon text-[14px]">view_in_ar</span>
            {message.generatedObjectIds.length} object(s) added to scene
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

/** Mode selector pills */
function ModeSelector() {
  const context = useAIChatStore((s) => s.context);
  const setMode = useAIChatStore((s) => s.setMode);
  const selectedObjectIds = useSceneStore((s) => s.selectedObjectIds);
  const setTargetObjects = useAIChatStore((s) => s.setTargetObjects);

  // Sync selected scene objects to AI context
  useEffect(() => {
    setTargetObjects(selectedObjectIds);
  }, [selectedObjectIds, setTargetObjects]);

  const modes = [
    { id: 'general' as const, icon: 'architecture', label: 'General' },
    { id: 'build-on-foundation' as const, icon: 'foundation', label: 'Build' },
    { id: 'style-transfer' as const, icon: 'palette', label: 'Style' },
    { id: 'landscape' as const, icon: 'park', label: 'Landscape' },
    { id: 'interior-design' as const, icon: 'chair', label: 'Interior' },
    { id: 'modify' as const, icon: 'tune', label: 'Modify' },
  ];

  return (
    <div className="flex gap-[4px] overflow-x-auto pb-[4px] px-[4px] scrollbar-hide">
      {modes.map((m) => (
        <button
          key={m.id}
          onClick={() => setMode(m.id)}
          className={`flex items-center gap-[4px] px-[10px] py-[5px] rounded-full text-[10px] font-geist font-medium tracking-wide whitespace-nowrap transition-all duration-200 shrink-0 ${
            context.mode === m.id
              ? 'bg-primary/20 text-primary border border-primary/30'
              : 'bg-white/5 text-on-surface-variant hover:bg-white/10 border border-transparent'
          }`}
        >
          <span className="icon text-[13px]">{m.icon}</span>
          {m.label}
        </button>
      ))}
    </div>
  );
}

export default function AIArchitectPanel() {
  const isOpen = useAIChatStore((s) => s.isOpen);
  const isMinimized = useAIChatStore((s) => s.isMinimized);
  const messages = useAIChatStore((s) => s.messages);
  const pendingImages = useAIChatStore((s) => s.pendingImages);
  const isProcessing = useAIChatStore((s) => s.isProcessing);
  const context = useAIChatStore((s) => s.context);
  const togglePanel = useAIChatStore((s) => s.togglePanel);
  const setMinimized = useAIChatStore((s) => s.setMinimized);
  const sendUserMessage = useAIChatStore((s) => s.sendUserMessage);
  const createAssistantMessage = useAIChatStore((s) => s.createAssistantMessage);
  const updateMessage = useAIChatStore((s) => s.updateMessage);
  const addPendingImage = useAIChatStore((s) => s.addPendingImage);
  const removePendingImage = useAIChatStore((s) => s.removePendingImage);
  const setProcessing = useAIChatStore((s) => s.setProcessing);
  const clearMessages = useAIChatStore((s) => s.clearMessages);

  const addObject = useSceneStore((s) => s.addObject);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectIds = useSceneStore((s) => s.selectedObjectIds);

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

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

  const handleSend = useCallback(async () => {
    if ((!input.trim() && pendingImages.length === 0) || isProcessing) return;

    const userText = input.trim();
    const hasImages = pendingImages.length > 0;
    const imageBlobs = pendingImages.map((img) => img.file).filter(Boolean) as File[];

    sendUserMessage(userText || '(image reference)');
    setInput('');
    setProcessing(true);

    const assistantId = createAssistantMessage();

    try {
      // First check if user wants to modify existing objects
      const modification = parseModification(userText, context, objects);
      if (modification) {
        const updateObject = useSceneStore.getState().updateObject;
        for (const targetId of modification.targetIds) {
          updateObject(targetId, modification.updates);
        }
        updateMessage(assistantId, {
          content: `✏️ Modified ${modification.targetIds.length} object(s):\n${modification.description}\n\n💡 Select objects and tell me what to change — height, width, color, rotation, opacity, and more.`,
          status: 'complete',
          generatedObjectIds: modification.targetIds,
        });
        setProcessing(false);
        return;
      }

      // Create smart parametric objects based on scene context
      const smartObjs = createSmartObjects(userText, context, objects);
      const createdIds: string[] = [];

      // Add all smart objects to scene
      for (const so of smartObjs) {
        const id = generateObjId();
        createdIds.push(id);
        addObject({
          id,
          name: so.name,
          type: so.type,
          position: so.position,
          rotation: [0, 0, 0],
          scale: so.scale,
          dimensions: so.dimensions,
          material: { name: so.materialName, color: so.color },
          visible: true,
        });
      }

      // Also try AI 3D model generation in background (non-blocking for UX)
      let aiNote = '';
      if (hasImages && imageBlobs.length > 0) {
        updateMessage(assistantId, { content: '⏳ Analyzing reference image...', status: 'streaming' });
        const aiRes = await generateFromImage(imageBlobs[0], (msg) => {
          updateMessage(assistantId, { content: `⏳ ${msg}`, status: 'streaming' });
        });
        if (aiRes.success && aiRes.modelUrl) {
          const aiId = generateObjId();
          createdIds.push(aiId);
          addObject({
            id: aiId,
            name: 'AI Model (from image)',
            type: 'ai-mesh',
            position: smartObjs.length > 0 ? [smartObjs[0].position[0] + 5, 0, smartObjs[0].position[2]] : [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            dimensions: { width: 5, height: 5, depth: 5 },
            modelUrl: aiRes.modelUrl,
            material: { name: 'AI Generated', color: '#4b8eff' },
            visible: true,
          });
          aiNote = '\n\n🤖 Also generated a 3D AI model from your image!';
        }
      } else if (smartObjs.length <= 1 && !(/fence|wall|house|home|villa/i.test(userText))) {
        // For simple single-object requests, also try AI generation
        updateMessage(assistantId, { content: '⏳ Generating 3D model...', status: 'streaming' });
        const aiRes = await generateFromText(userText, (msg) => {
          updateMessage(assistantId, { content: `⏳ ${msg}`, status: 'streaming' });
        });
        if (aiRes.success && aiRes.modelUrl && createdIds.length > 0) {
          // Replace placeholder with AI model
          const firstId = createdIds[0];
          useSceneStore.getState().updateObject(firstId, {
            type: 'ai-mesh',
            modelUrl: aiRes.modelUrl,
            scale: [1, 1, 1],
            material: { name: 'AI Generated', color: '#4b8eff' },
          });
          aiNote = '\n\n🤖 AI model loaded successfully!';
        }
      }

      const response = generateAssistantResponse(userText, createdIds.length, objects, hasImages) + aiNote;
      updateMessage(assistantId, {
        content: response,
        status: 'complete',
        generatedObjectIds: createdIds,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      updateMessage(assistantId, {
        content: `❌ Something went wrong: ${errMsg}\n\nPlease try again.`,
        status: 'error',
      });
    } finally {
      setProcessing(false);
    }
  }, [input, pendingImages, isProcessing, context, objects, sendUserMessage, createAssistantMessage, updateMessage, addObject, setProcessing]);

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
                <h3 className="font-geist text-[14px] font-semibold text-on-surface leading-tight">AI Architect</h3>
                <p className="font-geist text-[10px] text-on-surface-variant/60 tracking-wide">Design • Build • Style</p>
              </div>
            </div>
            <div className="flex items-center gap-[4px]">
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
              {/* ─── Mode Selector ─── */}
              <div className="px-[12px] py-[8px] border-b border-white/5 shrink-0">
                <ModeSelector />
              </div>

              {/* ─── Scene Context Bar ─── */}
              {context.targetObjectIds.length > 0 && (
                <div className="px-[14px] py-[6px] bg-primary/5 border-b border-primary/10 shrink-0">
                  <div className="flex items-center gap-[6px] text-[10px] font-geist text-primary/80">
                    <span className="icon text-[14px]">target</span>
                    <span className="font-medium">
                      {context.targetObjectIds.length} object(s) selected as target
                    </span>
                  </div>
                </div>
              )}

              {/* ─── Messages ─── */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-[14px] space-y-0">
                {messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center py-[32px]">
                    <div className="w-[56px] h-[56px] rounded-2xl bg-gradient-to-br from-primary/20 to-purple-500/10 flex items-center justify-center mb-[16px]">
                      <span className="icon-filled text-primary/60 text-[28px]">architecture</span>
                    </div>
                    <p className="font-geist text-[13px] text-on-surface/80 font-medium mb-[6px]">Your AI Architect</p>
                    <p className="font-geist text-[11px] text-on-surface-variant/50 leading-relaxed max-w-[260px]">
                      Describe what you want to build, upload reference images, or ask me to modify existing structures.
                    </p>
                    <div className="mt-[16px] space-y-[6px] w-full max-w-[260px]">
                      {[
                        'Build a modern 2-story house',
                        'Add a wooden fence around the property',
                        'Create a Japanese-style garden',
                      ].map((s) => (
                        <button
                          key={s}
                          onClick={() => { setInput(s); }}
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
                  {/* Image upload button */}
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
                    placeholder={
                      context.mode === 'build-on-foundation' ? 'Describe what to build on the foundation...'
                      : context.mode === 'style-transfer' ? 'Upload an image and describe the style...'
                      : context.mode === 'landscape' ? 'Describe paths, gardens, trees...'
                      : context.mode === 'interior-design' ? 'Describe furniture, layouts...'
                      : context.mode === 'modify' ? 'What should I change?'
                      : 'Describe your dream architecture...'
                    }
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
