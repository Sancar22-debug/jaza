/**
 * Jaza AI Service — Local-First
 * Calls local AI server (localhost:8100) first, falls back to HuggingFace.
 */

const LOCAL_SERVER = 'http://localhost:8100';
const TIMEOUT_MS = 120000; // 2 min for local generation

interface GenerationResult {
  success: boolean;
  modelUrl?: string;
  error?: string;
  source?: string;
}

/** Check if local AI server is running */
async function isLocalServerUp(): Promise<boolean> {
  try {
    const res = await fetch(`${LOCAL_SERVER}/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Generate via local server */
async function generateLocal(prompt: string, onProgress?: (msg: string) => void): Promise<GenerationResult> {
  onProgress?.('Generating with local AI (Shap-E)...');
  try {
    const res = await fetch(`${LOCAL_SERVER}/generate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json();
    if (data.success && data.modelUrl) {
      onProgress?.(`✅ Generated with ${data.model || 'local AI'}!`);
      return { success: true, modelUrl: data.modelUrl, source: 'local' };
    }
    return { success: false, error: data.error || 'Local generation failed' };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Local server error' };
  }
}

/** Generate via local server from image */
async function generateLocalFromImage(file: File, onProgress?: (msg: string) => void): Promise<GenerationResult> {
  onProgress?.('Analyzing image with local AI...');
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${LOCAL_SERVER}/generate/image`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json();
    if (data.success && data.modelUrl) {
      return { success: true, modelUrl: data.modelUrl, source: 'local' };
    }
    return { success: false, error: data.error || 'Image generation failed' };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Local server error' };
  }
}

/** Fallback: try HuggingFace spaces */
async function generateRemote(prompt: string, onProgress?: (msg: string) => void): Promise<GenerationResult> {
  try {
    const { Client } = await import('@gradio/client');
    const spaces = ['JeffreyXiang/TRELLIS', 'stabilityai/TripoSR'];
    const endpoints = ['/text_to_3d', '/run', '/predict'];

    for (const space of spaces) {
      try {
        onProgress?.(`Trying ${space.split('/')[1]}...`);
        const client = await Promise.race([
          Client.connect(space),
          new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 15000)),
        ]);
        for (const ep of endpoints) {
          try {
            const result = await Promise.race([
              client.predict(ep, { prompt }),
              new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 60000)),
            ]);
            const data = result as { data: unknown[] };
            if (data?.data) {
              for (const item of data.data) {
                if (typeof item === 'string' && (item.endsWith('.glb') || item.endsWith('.gltf')))
                  return { success: true, modelUrl: item, source: space };
                if (typeof item === 'object' && item !== null) {
                  const o = item as Record<string, unknown>;
                  if (typeof o.url === 'string') return { success: true, modelUrl: o.url, source: space };
                  if (typeof o.path === 'string') return { success: true, modelUrl: o.path, source: space };
                }
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (msg.includes('endpoint') || msg.includes('fn_index') || msg.includes('matching')) continue;
            break;
          }
        }
      } catch {
        continue;
      }
    }
  } catch {
    // @gradio/client import failed
  }
  return { success: false, error: 'All AI models unavailable.' };
}

/**
 * Main entry point — tries local first, then remote.
 */
export async function generateModelFromPrompt(
  prompt: string,
  onProgress?: (message: string) => void
): Promise<GenerationResult> {
  // 1. Try local server first (fast!)
  const localUp = await isLocalServerUp();
  if (localUp) {
    onProgress?.('Local AI server detected!');
    const localResult = await generateLocal(prompt, onProgress);
    if (localResult.success) return localResult;
    onProgress?.(`Local failed: ${localResult.error}. Trying remote...`);
  } else {
    onProgress?.('No local AI server. Trying remote...');
  }

  // 2. Fallback to remote HuggingFace
  const remoteResult = await generateRemote(prompt, onProgress);
  if (remoteResult.success) return remoteResult;

  // 3. All failed
  onProgress?.('AI unavailable. Creating smart placeholder.');
  return { success: false, error: 'All AI models unavailable. Smart placeholder created.' };
}

/**
 * Generate from image — local first, then remote.
 */
export async function generateModelFromImage(
  file: File,
  onProgress?: (message: string) => void
): Promise<GenerationResult> {
  const localUp = await isLocalServerUp();
  if (localUp) {
    const result = await generateLocalFromImage(file, onProgress);
    if (result.success) return result;
  }
  onProgress?.('Image-to-3D not available locally yet.');
  return { success: false, error: 'Image-to-3D requires TripoSR (coming soon).' };
}
