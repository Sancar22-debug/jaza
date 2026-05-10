import { Client } from '@gradio/client';

interface GenerationResult {
  success: boolean;
  modelUrl?: string;
  error?: string;
}

// Hugging Face Text-to-3D space
const HF_SPACE = 'JeffreyXiang/TRELLIS';
const TIMEOUT_MS = 180000; // 3 minutes

/**
 * Generate a 3D model from a text prompt using Hugging Face.
 * Falls back to a placeholder if the space is unavailable.
 */
export async function generateModelFromPrompt(
  prompt: string,
  onProgress?: (message: string) => void
): Promise<GenerationResult> {
  try {
    onProgress?.('Connecting to AI model...');

    const client = await Client.connect(HF_SPACE);

    onProgress?.('Sending prompt to AI...');

    const result = await Promise.race([
      client.predict('/text_to_3d', {
        prompt: prompt,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Generation timed out')), TIMEOUT_MS)
      ),
    ]);

    onProgress?.('Processing model...');

    // The result structure varies by space - try to extract the model URL
    const data = result as { data: unknown[] };

    if (data?.data) {
      for (const item of data.data) {
        if (typeof item === 'string' && (item.endsWith('.glb') || item.endsWith('.gltf'))) {
          return { success: true, modelUrl: item };
        }
        if (typeof item === 'object' && item !== null) {
          const obj = item as Record<string, unknown>;
          if (obj.url && typeof obj.url === 'string') {
            return { success: true, modelUrl: obj.url };
          }
          if (obj.path && typeof obj.path === 'string') {
            return { success: true, modelUrl: obj.path };
          }
        }
      }
    }

    // If we can't extract a URL, return fallback
    onProgress?.('Model format not recognized. Using placeholder.');
    return {
      success: false,
      error: 'Could not extract model URL from AI response. A placeholder will be used.',
    };

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.warn('[AI Service] Generation failed:', message);
    onProgress?.(`AI unavailable: ${message}. Using placeholder.`);
    return {
      success: false,
      error: message,
    };
  }
}
