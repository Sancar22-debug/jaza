import { create } from 'zustand';
import type { ChatMessage, AIArchitectContext, AIArchitectMode, ChatImageAttachment } from '../types/scene';

function generateMsgId(): string {
  return 'msg-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

function generateImgId(): string {
  return 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
}

interface AIChatState {
  // Panel visibility
  isOpen: boolean;
  isMinimized: boolean;

  // Chat messages
  messages: ChatMessage[];

  // Pending image attachments (before sending)
  pendingImages: ChatImageAttachment[];

  // Current AI context
  context: AIArchitectContext;

  // Loading state
  isProcessing: boolean;

  // Actions
  togglePanel: () => void;
  openPanel: () => void;
  closePanel: () => void;
  setMinimized: (minimized: boolean) => void;

  addMessage: (message: ChatMessage) => void;
  updateMessage: (id: string, updates: Partial<ChatMessage>) => void;
  clearMessages: () => void;

  addPendingImage: (image: ChatImageAttachment) => void;
  removePendingImage: (id: string) => void;
  clearPendingImages: () => void;

  setContext: (context: Partial<AIArchitectContext>) => void;
  setMode: (mode: AIArchitectMode) => void;
  setTargetObjects: (ids: string[]) => void;

  setProcessing: (processing: boolean) => void;

  // Helper: send a user message (with optional images)
  sendUserMessage: (content: string) => ChatMessage;
  // Helper: create a pending assistant message
  createAssistantMessage: () => string;
}

export const useAIChatStore = create<AIChatState>((set, get) => ({
  isOpen: false,
  isMinimized: false,
  messages: [],
  pendingImages: [],
  context: {
    mode: 'general',
    targetObjectIds: [],
  },
  isProcessing: false,

  togglePanel: () => set((s) => ({ isOpen: !s.isOpen, isMinimized: false })),
  openPanel: () => set({ isOpen: true, isMinimized: false }),
  closePanel: () => set({ isOpen: false }),
  setMinimized: (minimized) => set({ isMinimized: minimized }),

  addMessage: (message) =>
    set((s) => ({ messages: [...s.messages, message] })),

  updateMessage: (id, updates) =>
    set((s) => ({
      messages: s.messages.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    })),

  clearMessages: () => set({ messages: [] }),

  addPendingImage: (image) =>
    set((s) => ({ pendingImages: [...s.pendingImages, image] })),

  removePendingImage: (id) =>
    set((s) => ({ pendingImages: s.pendingImages.filter((i) => i.id !== id) })),

  clearPendingImages: () => set({ pendingImages: [] }),

  setContext: (context) =>
    set((s) => ({ context: { ...s.context, ...context } })),

  setMode: (mode) =>
    set((s) => ({ context: { ...s.context, mode } })),

  setTargetObjects: (ids) =>
    set((s) => ({ context: { ...s.context, targetObjectIds: ids } })),

  setProcessing: (processing) => set({ isProcessing: processing }),

  sendUserMessage: (content: string) => {
    const state = get();
    const msg: ChatMessage = {
      id: generateMsgId(),
      role: 'user',
      content,
      timestamp: Date.now(),
      images: state.pendingImages.length > 0 ? [...state.pendingImages] : undefined,
      status: 'complete',
    };
    set((s) => ({
      messages: [...s.messages, msg],
      pendingImages: [],
    }));
    return msg;
  },

  createAssistantMessage: () => {
    const id = generateMsgId();
    const msg: ChatMessage = {
      id,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      status: 'pending',
    };
    set((s) => ({ messages: [...s.messages, msg] }));
    return id;
  },
}));

// Export the image ID generator for use elsewhere
export { generateImgId };
