import { create } from 'zustand';
import type {
  ChatMessage,
  AIArchitectContext,
  AIArchitectMode,
  ChatImageAttachment,
  GenerationQueue,
  GenerationTask,
  PlacementPreview,
} from '../types/scene';

function generateMsgId(): string {
  return 'msg-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

function generateTaskId(): string {
  return 'task-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
}

export function generateImgId(): string {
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

  // Generation queue for visualizing what the AI is doing
  generationQueue: GenerationQueue;

  // Placement preview for AI-generated objects before commit
  placementPreview: PlacementPreview | null;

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

  // Generation queue actions
  initGenerationQueue: (tasks: GenerationTask[]) => void;
  updateTaskStatus: (taskId: string, status: GenerationTask['status'], updates?: Partial<GenerationTask>) => void;
  completeTask: (taskId: string, modelUrl?: string) => void;
  failTask: (taskId: string, error: string) => void;
  clearGenerationQueue: () => void;

  // Placement preview actions
  setPlacementPreview: (preview: PlacementPreview | null) => void;
  commitPlacementPreview: () => void;
  rejectPlacementPreview: () => void;
  updatePreviewElement: (id: string, updates: Partial<PlacementPreview['elements'][number]>) => void;

  // Helper: send a user message (with optional images)
  sendUserMessage: (content: string) => ChatMessage;
  // Helper: create a pending assistant message
  createAssistantMessage: () => string;
}

const emptyQueue: GenerationQueue = {
  tasks: [],
  activeTaskId: null,
  overallStatus: 'idle',
  totalTasks: 0,
  completedTasks: 0,
  failedTasks: 0,
};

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
  generationQueue: { ...emptyQueue },
  placementPreview: null,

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

  // ── Generation Queue ──
  initGenerationQueue: (tasks) =>
    set({
      generationQueue: {
        tasks: tasks.map((t) => ({ ...t, id: t.id || generateTaskId() })),
        activeTaskId: tasks.length > 0 ? tasks[0].id : null,
        overallStatus: tasks.length > 0 ? 'running' : 'idle',
        totalTasks: tasks.length,
        completedTasks: 0,
        failedTasks: 0,
      },
    }),

  updateTaskStatus: (taskId, status, updates = {}) =>
    set((s) => {
      const tasks = s.generationQueue.tasks.map((t) =>
        t.id === taskId
          ? { ...t, status, ...updates, startedAt: t.startedAt || Date.now() }
          : t
      );
      const activeTask = tasks.find((t) =>
        ['queued', 'analyzing-scene', 'generating-assets', 'validating-placements', 'auto-repairing'].includes(t.status)
      );
      return {
        generationQueue: {
          ...s.generationQueue,
          tasks,
          activeTaskId: activeTask ? activeTask.id : null,
          overallStatus: activeTask ? 'running' : s.generationQueue.overallStatus,
        },
      };
    }),

  completeTask: (taskId, modelUrl) =>
    set((s) => {
      const tasks = s.generationQueue.tasks.map((t) =>
        t.id === taskId
          ? { ...t, status: 'complete' as const, modelUrl, completedAt: Date.now() }
          : t
      );
      const completed = tasks.filter((t) => t.status === 'complete').length;
      const failed = tasks.filter((t) => t.status === 'failed').length;
      const allDone = completed + failed === tasks.length;
      return {
        generationQueue: {
          ...s.generationQueue,
          tasks,
          completedTasks: completed,
          failedTasks: failed,
          overallStatus: allDone ? 'complete' : 'running',
          activeTaskId: allDone
            ? null
            : tasks.find((t) =>
                ['queued', 'analyzing-scene', 'generating-assets', 'validating-placements', 'auto-repairing'].includes(
                  t.status
                )
              )?.id || null,
        },
      };
    }),

  failTask: (taskId, error) =>
    set((s) => {
      const tasks = s.generationQueue.tasks.map((t) =>
        t.id === taskId ? { ...t, status: 'failed' as const, error } : t
      );
      const completed = tasks.filter((t) => t.status === 'complete').length;
      const failed = tasks.filter((t) => t.status === 'failed').length;
      const allDone = completed + failed === tasks.length;
      return {
        generationQueue: {
          ...s.generationQueue,
          tasks,
          completedTasks: completed,
          failedTasks: failed,
          overallStatus: allDone ? 'complete' : 'running',
          activeTaskId: allDone
            ? null
            : tasks.find((t) =>
                ['queued', 'analyzing-scene', 'generating-assets', 'validating-placements', 'auto-repairing'].includes(
                  t.status
                )
              )?.id || null,
        },
      };
    }),

  clearGenerationQueue: () => set({ generationQueue: { ...emptyQueue } }),

  // ── Placement Preview ──
  setPlacementPreview: (preview) => set({ placementPreview: preview }),

  commitPlacementPreview: () =>
    set((s) => ({
      placementPreview: s.placementPreview
        ? { ...s.placementPreview, state: 'committed' as const }
        : null,
    })),

  rejectPlacementPreview: () =>
    set((s) => ({
      placementPreview: s.placementPreview
        ? { ...s.placementPreview, state: 'rejected' as const }
        : null,
    })),

  updatePreviewElement: (id, updates) =>
    set((s) => ({
      placementPreview: s.placementPreview
        ? {
            ...s.placementPreview,
            elements: s.placementPreview.elements.map((el) =>
              el.id === id ? { ...el, ...updates } : el
            ),
          }
        : null,
    })),

  // ── Message Helpers ──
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
