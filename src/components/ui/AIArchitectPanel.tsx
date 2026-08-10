import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAIChatStore } from '../../store/useAIChatStore';
import { useSceneStore } from '../../store/useSceneStore';

// ── Constants ──────────────────────────────────────────────────────────────

const API_BASE = 'http://localhost:8100';

const QUICK_PROMPTS = [
  'Modern black metal fence',
  'Wooden garden fence',
  'Stone boundary wall',
  'Ornate iron gate',
];

type PipelineState =
  | 'idle'
  | 'parsing'
  | 'generating_concepts'
  | 'awaiting_selection'
  | 'analyzing'
  | 'collecting_params'
  | 'generating_3d'
  | 'cleaning_mesh'
  | 'placing'
  | 'done'
  | 'error';

interface ConceptImage {
  id: string;
  image_path: string;
  prompt: string;
  index: number;
  iteration: number;
}

interface PipelineResponse {
  session_id: string;
  state: PipelineState;
  message: string;
  concepts?: ConceptImage[];
  questions?: string[];
  asset?: Record<string, unknown>;
  placement?: Record<string, unknown>;
  error?: string | null;
}

// ── Utility ────────────────────────────────────────────────────────────────

const stateLabels: Record<PipelineState, string> = {
  idle: '',
  parsing: 'Understanding your request…',
  generating_concepts: 'Generating concepts…',
  awaiting_selection: 'Pick your favorite',
  analyzing: 'Analyzing design…',
  collecting_params: 'Need a few details',
  generating_3d: 'Building 3D model…',
  cleaning_mesh: 'Cleaning mesh…',
  placing: 'Placing in scene…',
  done: 'Done',
  error: 'Something went wrong',
};

function stateIcon(s: PipelineState): string {
  const map: Record<PipelineState, string> = {
    idle: 'auto_awesome',
    parsing: 'psychology',
    generating_concepts: 'palette',
    awaiting_selection: 'touch_app',
    analyzing: 'search',
    collecting_params: 'tune',
    generating_3d: 'view_in_ar',
    cleaning_mesh: 'auto_fix_high',
    placing: 'place_item',
    done: 'check_circle',
    error: 'error',
  };
  return map[s] || 'auto_awesome';
}

// ── Concept Gallery ────────────────────────────────────────────────────────

function ConceptGallery({
  concepts,
  onSelect,
  onRefine,
  disabled,
}: {
  concepts: ConceptImage[];
  onSelect: (id: string) => void;
  onRefine: (text: string) => void;
  disabled: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [refineText, setRefineText] = useState('');

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {concepts.map((c, i) => (
          <motion.button
            key={c.id}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.08, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
            onClick={() => !disabled && onSelect(c.id)}
            disabled={disabled}
            className={`
              relative aspect-square rounded-xl overflow-hidden border transition-all duration-300
              ${hoveredIdx === i
                ? 'border-primary/50 shadow-[0_0_20px_rgba(173,198,255,0.15)] scale-[1.02]'
                : 'border-white/8 hover:border-white/20'
              }
              ${disabled ? 'opacity-40 cursor-wait' : 'cursor-pointer'}
            `}
          >
            <img
              src={`${API_BASE}${c.image_path}`}
              alt={`Concept ${i + 1}`}
              className="w-full h-full object-cover"
              loading="lazy"
            />
            {/* Hover overlay */}
            <div className={`
              absolute inset-0 flex items-center justify-center bg-black/50 transition-opacity duration-200
              ${hoveredIdx === i ? 'opacity-100' : 'opacity-0'}
            `}>
              <span className="text-white/90 text-xs font-geist font-medium tracking-wide">
                Select
              </span>
            </div>
            {/* Number badge */}
            <div className="absolute top-1.5 left-1.5 w-5 h-5 rounded-md bg-black/60 flex items-center justify-center">
              <span className="text-[10px] text-white/70 font-geist font-medium">{i + 1}</span>
            </div>
          </motion.button>
        ))}
      </div>
      {/* Refine row */}
      <div className="flex gap-2">
        <input
          type="text"
          value={refineText}
          onChange={(e) => setRefineText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && refineText.trim()) {
              onRefine(refineText.trim());
              setRefineText('');
            }
          }}
          placeholder="Refine…  e.g. more luxury"
          disabled={disabled}
          className="flex-1 bg-white/4 border border-white/8 rounded-lg px-3 py-1.5 text-xs font-geist text-on-surface placeholder-on-surface-variant/30 outline-none focus:border-primary/30 transition-colors disabled:opacity-40"
        />
      </div>
    </div>
  );
}

// ── Parameter Form ─────────────────────────────────────────────────────────

function ParamQuestions({
  questions,
  onSubmit,
  disabled,
}: {
  questions: string[];
  onSubmit: (answers: Record<string, string>) => void;
  disabled: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});

  return (
    <div className="space-y-2.5">
      {questions.map((q, i) => (
        <div key={i}>
          <label className="text-[11px] text-on-surface-variant/60 font-geist mb-1 block">{q}</label>
          <input
            type="text"
            value={answers[`q${i}`] || ''}
            onChange={(e) => setAnswers({ ...answers, [`q${i}`]: e.target.value })}
            placeholder="Type answer…"
            disabled={disabled}
            className="w-full bg-white/4 border border-white/8 rounded-lg px-3 py-1.5 text-xs font-geist text-on-surface placeholder-on-surface-variant/30 outline-none focus:border-primary/30 transition-colors disabled:opacity-40"
          />
        </div>
      ))}
      <button
        onClick={() => onSubmit(answers)}
        disabled={disabled || Object.values(answers).every((v) => !v.trim())}
        className="w-full py-2 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/20 text-primary text-xs font-geist font-medium transition-all disabled:opacity-30"
      >
        Continue
      </button>
    </div>
  );
}

// ── Pipeline Status Bar ────────────────────────────────────────────────────

function StatusPill({ state }: { state: PipelineState }) {
  if (state === 'idle') return null;

  const isWorking = !['idle', 'done', 'error', 'awaiting_selection', 'collecting_params'].includes(state);
  const isDone = state === 'done';
  const isError = state === 'error';

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`
        flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-geist
        ${isDone ? 'bg-emerald-500/10 text-emerald-400' : ''}
        ${isError ? 'bg-red-500/10 text-red-400' : ''}
        ${isWorking ? 'bg-primary/8 text-primary/80' : ''}
        ${!isWorking && !isDone && !isError ? 'bg-white/5 text-on-surface-variant/60' : ''}
      `}
    >
      <span className={`icon text-[14px] ${isWorking ? 'animate-pulse' : ''}`}>
        {stateIcon(state)}
      </span>
      <span>{stateLabels[state]}</span>
    </motion.div>
  );
}

// ── Main Panel ─────────────────────────────────────────────────────────────

export default function AIArchitectPanel() {
  const isOpen = useAIChatStore((s) => s.isOpen);
  const togglePanel = useAIChatStore((s) => s.togglePanel);

  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [pipelineState, setPipelineState] = useState<PipelineState>('idle');
  const [concepts, setConcepts] = useState<ConceptImage[]>([]);
  const [questions, setQuestions] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverOnline, setServerOnline] = useState(false);
  const [assetResult, setAssetResult] = useState<Record<string, unknown> | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // ── Server health ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const check = async () => {
      try {
        const r = await fetch(`${API_BASE}/api/v2/health`, { signal: AbortSignal.timeout(3000) });
        setServerOnline(r.ok);
      } catch {
        setServerOnline(false);
      }
    };
    check();
    const iv = setInterval(check, 12000);
    return () => clearInterval(iv);
  }, [isOpen]);

  // ── Auto focus input ──────────────────────────────────────────────────
  useEffect(() => {
    if (isOpen && pipelineState === 'idle') {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [isOpen, pipelineState]);

  // ── Handle pipeline response ──────────────────────────────────────────
  const handleResponse = useCallback((data: PipelineResponse) => {
    setSessionId(data.session_id);
    setPipelineState(data.state);
    setStatusMsg(data.message);
    setErrorMsg(data.error || '');

    if (data.state === 'awaiting_selection' && data.concepts) {
      setConcepts(data.concepts);
    }
    if (data.state === 'collecting_params' && data.questions) {
      setQuestions(data.questions);
    }
    if (data.state === 'done' && data.asset) {
      setAssetResult(data.asset);
      // Automatically add to scene
      const store = useSceneStore.getState();

      const pos = Array.isArray(data.placement?.position) ? data.placement.position : [0, 0, 0];
      const scale = Array.isArray(data.placement?.scale) ? data.placement.scale : [1, 1, 1];
      const rotation = Array.isArray(data.placement?.rotation) ? data.placement.rotation : [0, 0, 0];
      const rawDimensions = data.asset.dimensions;
      const dimensionRecord = rawDimensions && typeof rawDimensions === 'object'
        ? rawDimensions as Record<string, unknown>
        : null;
      const dimensions = dimensionRecord
        && typeof dimensionRecord.width === 'number'
        && typeof dimensionRecord.height === 'number'
        && typeof dimensionRecord.depth === 'number'
        ? {
            width: dimensionRecord.width,
            height: dimensionRecord.height,
            depth: dimensionRecord.depth,
          }
        : { width: 1, height: 1, depth: 1 };

      // Only add if it's not already in the scene to avoid duplicates on re-renders
      if (!store.objects.some(o => o.id === data.asset!.id)) {
        store.addObject({
          id: String(data.asset.id || `obj-${Date.now()}`),
          name: String(data.asset.name || 'AI Asset'),
          type: 'ai-mesh',
          position: [pos[0], pos[1], pos[2]] as [number, number, number],
          scale: [scale[0], scale[1], scale[2]] as [number, number, number],
          rotation: [rotation[0], rotation[1], rotation[2]] as [number, number, number],
          modelUrl: data.asset.model_url ? String(data.asset.model_url) : undefined,
          material: {
            name: 'AI Generated PBR',
            color: data.asset.color ? String(data.asset.color) : '#ffffff',
          },
          dimensions,
          visible: true,
          locked: false,
          metadata: {
            category: data.asset.category,
            style: data.asset.style,
          },
        });
      }
    }
  }, []);

  // ── API calls ─────────────────────────────────────────────────────────
  const sendChat = useCallback(async (message: string) => {
    setLoading(true);
    setConcepts([]);
    setQuestions([]);
    setAssetResult(null);
    setErrorMsg('');
    setPipelineState('parsing');
    try {
      const r = await fetch(`${API_BASE}/api/v2/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, message }),
      });
      const data: PipelineResponse = await r.json();
      handleResponse(data);
    } catch (e) {
      setPipelineState('error');
      setErrorMsg(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }, [sessionId, handleResponse]);

  const selectConcept = useCallback(async (conceptId: string) => {
    if (!sessionId) return;
    setLoading(true);
    setPipelineState('analyzing');
    try {
      const r = await fetch(`${API_BASE}/api/v2/concepts/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, concept_id: conceptId }),
      });
      const data: PipelineResponse = await r.json();
      handleResponse(data);
    } catch (e) {
      setPipelineState('error');
      setErrorMsg(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }, [sessionId, handleResponse]);

  const refineConcepts = useCallback(async (refinement: string) => {
    if (!sessionId) return;
    setLoading(true);
    setPipelineState('generating_concepts');
    setConcepts([]);
    try {
      const r = await fetch(`${API_BASE}/api/v2/concepts/refine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, refinement }),
      });
      const data: PipelineResponse = await r.json();
      handleResponse(data);
    } catch (e) {
      setPipelineState('error');
      setErrorMsg(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }, [sessionId, handleResponse]);

  const submitParams = useCallback(async (answers: Record<string, string>) => {
    if (!sessionId) return;
    setLoading(true);
    setPipelineState('generating_3d');
    try {
      const params: Record<string, unknown> = {};
      Object.values(answers).forEach((v, i) => {
        const num = parseFloat(v);
        if (!isNaN(num)) {
          params[i === 0 ? 'width' : 'height'] = num;
        }
      });
      const r = await fetch(`${API_BASE}/api/v2/parameters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, parameters: params }),
      });
      const data: PipelineResponse = await r.json();
      handleResponse(data);
    } catch (e) {
      setPipelineState('error');
      setErrorMsg(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }, [sessionId, handleResponse]);

  // ── Send handler ──────────────────────────────────────────────────────
  const handleSend = useCallback(() => {
    if (!input.trim() || loading) return;
    sendChat(input.trim());
    setInput('');
  }, [input, loading, sendChat]);

  // ── Reset ─────────────────────────────────────────────────────────────
  const handleReset = useCallback(() => {
    setSessionId(null);
    setPipelineState('idle');
    setConcepts([]);
    setQuestions([]);
    setStatusMsg('');
    setErrorMsg('');
    setAssetResult(null);
    setInput('');
  }, []);

  if (!isOpen) return null;

  const isIdle = pipelineState === 'idle';
  const isWorking = loading || ['parsing', 'generating_concepts', 'analyzing', 'generating_3d', 'cleaning_mesh', 'placing'].includes(pipelineState);
  const showConcepts = pipelineState === 'awaiting_selection' && concepts.length > 0;
  const showParams = pipelineState === 'collecting_params' && questions.length > 0;
  const showDone = pipelineState === 'done';
  const showError = pipelineState === 'error';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -20 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-auto absolute left-[72px] bottom-[88px] w-[340px] z-30"
      >
        <div className="glass-strong rounded-2xl overflow-hidden shadow-[0_8px_40px_rgba(0,0,0,0.5)]">

          {/* ─── Header ─── */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
            <div className="flex items-center gap-2.5">
              <div className={`w-1.5 h-1.5 rounded-full ${serverOnline ? 'bg-emerald-400' : 'bg-red-400'}`} />
              <span className="text-xs font-geist font-medium text-on-surface/80 tracking-wide">
                Jaza AI
              </span>
            </div>
            <div className="flex items-center gap-1">
              {!isIdle && (
                <button
                  onClick={handleReset}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant/40 hover:text-on-surface hover:bg-white/8 transition-all"
                  title="New request"
                >
                  <span className="icon text-[15px]">refresh</span>
                </button>
              )}
              <button
                onClick={togglePanel}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant/40 hover:text-on-surface hover:bg-white/8 transition-all"
              >
                <span className="icon text-[15px]">close</span>
              </button>
            </div>
          </div>

          {/* ─── Body ─── */}
          <div className="px-4 py-3 space-y-3 max-h-[520px] overflow-y-auto">

            {/* Status pill */}
            {!isIdle && <StatusPill state={pipelineState} />}

            {/* Status message */}
            {statusMsg && !isIdle && !showConcepts && !showParams && (
              <p className="text-[11px] text-on-surface-variant/50 font-geist leading-relaxed">
                {statusMsg}
              </p>
            )}

            {/* Error */}
            {showError && errorMsg && (
              <div className="px-3 py-2 rounded-lg bg-red-500/8 border border-red-500/15">
                <p className="text-[11px] text-red-400/80 font-geist">{errorMsg}</p>
              </div>
            )}

            {/* ─── Idle: Quick prompts ─── */}
            {isIdle && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="space-y-1.5"
              >
                <p className="text-[11px] text-on-surface-variant/40 font-geist mb-2">Quick start</p>
                {QUICK_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => { setInput(p); setTimeout(() => inputRef.current?.focus(), 50); }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-geist text-on-surface-variant/70 hover:text-on-surface hover:bg-white/5 transition-all"
                  >
                    {p}
                  </button>
                ))}
              </motion.div>
            )}

            {/* ─── Concept Gallery ─── */}
            {showConcepts && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ConceptGallery
                  concepts={concepts}
                  onSelect={selectConcept}
                  onRefine={refineConcepts}
                  disabled={loading}
                />
              </motion.div>
            )}

            {/* ─── Parameter Questions ─── */}
            {showParams && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ParamQuestions
                  questions={questions}
                  onSubmit={submitParams}
                  disabled={loading}
                />
              </motion.div>
            )}

            {/* ─── Done ─── */}
            {showDone && assetResult && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-2"
              >
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/8 border border-emerald-500/15">
                  <span className="icon text-emerald-400 text-[16px]">check_circle</span>
                  <span className="text-xs text-emerald-300 font-geist font-medium">Asset ready</span>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white/3 space-y-1">
                  <p className="text-[11px] text-on-surface/70 font-geist truncate">
                    {(assetResult.name as string) || 'Generated Asset'}
                  </p>
                  <p className="text-[10px] text-on-surface-variant/40 font-geist">
                    {(assetResult.category as string) || ''} · {((assetResult.style as string) || '').slice(0, 40)}
                  </p>
                </div>
                <button
                  onClick={handleReset}
                  className="w-full py-2 rounded-lg bg-white/5 hover:bg-white/8 text-on-surface-variant/60 hover:text-on-surface text-xs font-geist transition-all"
                >
                  Create another
                </button>
              </motion.div>
            )}

            {/* ─── Working spinner ─── */}
            {isWorking && (
              <div className="flex justify-center py-4">
                <div className="w-5 h-5 border-2 border-primary/20 border-t-primary/70 rounded-full animate-spin" />
              </div>
            )}
          </div>

          {/* ─── Input ─── */}
          {(isIdle || showError) && (
            <div className="px-4 pb-3 pt-0">
              <div className={`
                flex items-center gap-2 rounded-xl px-3 py-2 transition-all duration-300
                bg-white/4 border border-white/8 focus-within:border-primary/25
              `}>
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                  disabled={loading}
                  placeholder="Describe what to create…"
                  className="flex-1 bg-transparent text-on-surface font-geist text-[13px] outline-none placeholder-on-surface-variant/30 disabled:opacity-40"
                />
                <button
                  onClick={handleSend}
                  disabled={loading || !input.trim()}
                  className={`
                    w-7 h-7 rounded-lg flex items-center justify-center transition-all shrink-0
                    ${loading
                      ? 'bg-primary/15 text-primary/60 cursor-wait'
                      : 'bg-primary/15 text-primary hover:bg-primary/25 disabled:opacity-20 disabled:cursor-not-allowed'
                    }
                  `}
                >
                  <span className="icon text-[16px]">{loading ? 'hourglass_top' : 'arrow_upward'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
