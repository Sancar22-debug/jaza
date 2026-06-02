/**
 * AI Service — DEPRECATED
 * =======================
 * This module is now replaced by aiArchitectService.ts
 * which uses the Gemini AI brain for scene-aware design.
 *
 * All generation goes through the new multi-pipeline server.
 */

export { designWithAI as generateModelFromPrompt } from './aiArchitectService';
export { designWithImage as generateModelFromImage } from './aiArchitectService';
