/**
 * Real, strictly monotonic OCR progress calculation (0% -> 100%) driven by
 * model loading state, wllama `prompt_progress` (`promptProcessed / promptTotal`),
 * live `tokensGenerated`, and multi-page PDF progress.
 *
 * Phase weights (single-page):
 * - Model load (if not yet in RAM): 0% -> 12% (skips straight to 12% if loaded)
 * - Image encode & prefill:         12% -> 58% (real promptProcessed / promptTotal + gentle floor creep)
 * - Token generation:               58% -> 96% (58 + 38 * (1 - exp(-tokens / 240)), capped at 96%)
 * - Completion:                     100%
 *
 * Multi-page PDFs scale smoothly across `totalPages` within the 12% -> 100% processing band
 * (still capped at 96% overall until all pages finish, then 100%).
 */

export type OcrProgressPhase = 'idle' | 'loading_model' | 'running' | 'done';
export type OcrProgressStage = 'idle' | 'encoding' | 'generating';

export interface OcrProgressInput {
  phase: OcrProgressPhase;
  stage: OcrProgressStage;
  totalPages: number;
  completedPages: number;
  promptProcessed: number;
  promptTotal: number;
  tokensGenerated: number;
  /** Elapsed seconds in the current phase/stage (used only for gentle initial floor creep). */
  stageElapsedSec: number;
  /** Previous reported percentage (0..100) to guarantee strict monotonicity. */
  prevPercent: number;
}

const LOAD_END = 12;
const ENCODE_END = 58;
const GENERATE_MAX = 96;
const PROCESS_SPAN = 100 - LOAD_END; // 88
const ENCODE_FRAC_MAX = (ENCODE_END - LOAD_END) / PROCESS_SPAN; // 46 / 88
const GEN_FRAC_SPAN = (GENERATE_MAX - ENCODE_END) / PROCESS_SPAN; // 38 / 88

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeOcrProgressPercent(input: OcrProgressInput): number {
  const prev = clamp(Math.round(input.prevPercent), 0, 100);

  if (input.phase === 'idle') {
    return 0;
  }

  if (input.phase === 'done') {
    return 100;
  }

  if (input.phase === 'loading_model') {
    const elapsed = Math.max(0, input.stageElapsedSec);
    // Gentle creep from 2% toward 11% while 711 MiB GGUF loads into browser RAM
    const loadPct = Math.round(2 + 9 * (1 - Math.exp(-elapsed / 3)));
    return Math.max(prev, clamp(loadPct, 0, LOAD_END - 1));
  }

  const totalPages = Math.max(1, Math.trunc(input.totalPages));
  const completedPages = clamp(Math.trunc(input.completedPages), 0, totalPages);

  if (completedPages >= totalPages) {
    return 100;
  }

  let pageFrac = 0;

  if (input.stage === 'generating') {
    const tokens = Math.max(0, input.tokensGenerated);
    // Smooth asymptotic curve: single-page equals 58 + 38 * (1 - exp(-tokens / 240))
    pageFrac = ENCODE_FRAC_MAX + GEN_FRAC_SPAN * (1 - Math.exp(-tokens / 240));
  } else {
    // stage === 'encoding' (or initial running before first prompt_progress)
    const elapsed = Math.max(0, input.stageElapsedSec);
    const floorRatio = 0.3 * (1 - Math.exp(-elapsed / 8));
    const realRatio =
      input.promptTotal > 0
        ? clamp(input.promptProcessed / input.promptTotal, 0, 1)
        : 0;
    const encodeRatio = Math.max(realRatio, floorRatio);
    pageFrac = ENCODE_FRAC_MAX * encodeRatio;
  }

  const overallFraction = (completedPages + pageFrac) / totalPages;
  const rawPercent = Math.round(LOAD_END + PROCESS_SPAN * overallFraction);
  const bounded = clamp(rawPercent, LOAD_END, GENERATE_MAX);
  return Math.max(prev, bounded);
}
