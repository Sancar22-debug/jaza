/**
 * AI Architect Service — Pure AI Generation (Local Server)
 * All 3D generation goes through localhost:8100 (Shap-E)
 * No parametric fallbacks — real AI models only.
 */

import type { SceneObject, AIArchitectContext } from '../types/scene';

const LOCAL_SERVER = 'http://localhost:8100';
const TIMEOUT_MS = 180000; // 3 min max for generation

export interface AIGenerationResult {
  success: boolean;
  modelUrl?: string;
  message: string;
  modelSource?: string;
}

/** Check if local AI server is running */
async function isLocalUp(): Promise<boolean> {
  try {
    const r = await fetch(`${LOCAL_SERVER}/health`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch { return false; }
}

/** Generate 3D model from text prompt via local server */
export async function generateFromText(
  prompt: string,
  onProgress?: (msg: string) => void
): Promise<AIGenerationResult> {
  // Check local server
  onProgress?.('Checking local AI server...');
  if (!(await isLocalUp())) {
    return {
      success: false,
      message: '⚠️ Local AI server is not running.\n\nStart it with:\n```\ncd ai-server\npython3 server.py\n```',
    };
  }

  try {
    onProgress?.('Generating 3D model with Shap-E...');
    const res = await fetch(`${LOCAL_SERVER}/generate/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json();
    if (data.success && data.modelUrl) {
      return {
        success: true,
        modelUrl: data.modelUrl,
        message: `✅ Generated with ${data.model || 'Shap-E'}!`,
        modelSource: 'local',
      };
    }
    return {
      success: false,
      message: data.error || 'Generation failed. Check server logs.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, message: `Server error: ${msg}` };
  }
}

/** Generate 3D model from reference image via local server */
export async function generateFromImage(
  imageBlob: Blob,
  onProgress?: (msg: string) => void
): Promise<AIGenerationResult> {
  if (!(await isLocalUp())) {
    return { success: false, message: 'Local AI server not running.' };
  }

  try {
    onProgress?.('Analyzing image...');
    const formData = new FormData();
    formData.append('file', imageBlob);
    const res = await fetch(`${LOCAL_SERVER}/generate/image`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await res.json();
    if (data.success && data.modelUrl) {
      return { success: true, modelUrl: data.modelUrl, message: 'Generated from image!', modelSource: 'local' };
    }
    return { success: false, message: data.error || 'Image-to-3D failed.' };
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : 'Error' };
  }
}

/** Build a contextual response message */
export function generateAssistantResponse(
  prompt: string,
  success: boolean,
  objects: SceneObject[],
  hasImages: boolean
): string {
  if (!success) {
    return '⚠️ Could not generate that model. Make sure the local AI server is running:\n\n```\ncd ai-server && python3 server.py\n```';
  }

  let r = '';
  if (hasImages) r += '📸 Generated 3D model from your reference image.\n\n';
  else r += `🤖 Generated 3D model for: "${prompt}"\n\n`;

  r += '✅ Model added to scene.\n\n';
  r += '💡 **Tip:** Select the model → use the Inspector panel to adjust position, scale, and rotation.';
  return r;
}
