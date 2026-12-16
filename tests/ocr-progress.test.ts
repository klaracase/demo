// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { computeOcrProgressPercent } from '../src/lib/ocr-progress.ts';

describe('Monotonic OCR progress calculation (0% -> 100%)', () => {
  it('progresses monotonically across model load (0->12%), encode (12->58%), generate (58->96%), and done (100%)', () => {
    const seq: number[] = [];
    let prev = 0;

    const push = (next: number) => {
      expect(next).toBeGreaterThanOrEqual(prev);
      prev = next;
      seq.push(next);
    };

    // Idle
    expect(
      computeOcrProgressPercent({
        phase: 'idle',
        stage: 'idle',
        totalPages: 1,
        completedPages: 0,
        promptProcessed: 0,
        promptTotal: 0,
        tokensGenerated: 0,
        stageElapsedSec: 0,
        prevPercent: 0,
      }),
    ).toBe(0);

    // Model loading: 0% -> 11%
    for (const sec of [0, 1, 3, 8, 20]) {
      const p = computeOcrProgressPercent({
        phase: 'loading_model',
        stage: 'idle',
        totalPages: 1,
        completedPages: 0,
        promptProcessed: 0,
        promptTotal: 0,
        tokensGenerated: 0,
        stageElapsedSec: sec,
        prevPercent: prev,
      });
      expect(p).toBeLessThanOrEqual(11);
      push(p);
    }

    // Encoding starts >= 12% and creeps gently before promptTotal arrives
    const encStart = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 1,
      completedPages: 0,
      promptProcessed: 0,
      promptTotal: 0,
      tokensGenerated: 0,
      stageElapsedSec: 0,
      prevPercent: prev,
    });
    expect(encStart).toBe(12);
    push(encStart);

    // Real promptProcessed / promptTotal advances 12% -> 58%
    for (const processed of [100, 300, 600, 900, 1000]) {
      const p = computeOcrProgressPercent({
        phase: 'running',
        stage: 'encoding',
        totalPages: 1,
        completedPages: 0,
        promptProcessed: processed,
        promptTotal: 1000,
        tokensGenerated: 0,
        stageElapsedSec: 4,
        prevPercent: prev,
      });
      push(p);
    }
    expect(prev).toBe(58);

    // Token generation advances 58% -> 96% asymptotically (never exceeds 96% until done)
    for (const tokens of [0, 20, 80, 180, 400, 1200, 5000]) {
      const p = computeOcrProgressPercent({
        phase: 'running',
        stage: 'generating',
        totalPages: 1,
        completedPages: 0,
        promptProcessed: 1000,
        promptTotal: 1000,
        tokensGenerated: tokens,
        stageElapsedSec: 12,
        prevPercent: prev,
      });
      expect(p).toBeLessThanOrEqual(96);
      push(p);
    }
    expect(prev).toBe(96);

    // Done -> 100%
    const done = computeOcrProgressPercent({
      phase: 'done',
      stage: 'generating',
      totalPages: 1,
      completedPages: 1,
      promptProcessed: 1000,
      promptTotal: 1000,
      tokensGenerated: 500,
      stageElapsedSec: 20,
      prevPercent: prev,
    });
    expect(done).toBe(100);
    push(done);
    expect(seq.at(-1)).toBe(100);
  });

  it('skips straight to 12% when model is already loaded in RAM', () => {
    const p = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 1,
      completedPages: 0,
      promptProcessed: 0,
      promptTotal: 0,
      tokensGenerated: 0,
      stageElapsedSec: 0,
      prevPercent: 0,
    });
    expect(p).toBe(12);
  });

  it('never decreases even if prompt_progress reports a smaller ratio after floor creep', () => {
    const crept = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 1,
      completedPages: 0,
      promptProcessed: 0,
      promptTotal: 0,
      tokensGenerated: 0,
      stageElapsedSec: 10,
      prevPercent: 12,
    });
    expect(crept).toBeGreaterThan(12);

    const afterLowReal = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 1,
      completedPages: 0,
      promptProcessed: 1,
      promptTotal: 1000,
      tokensGenerated: 0,
      stageElapsedSec: 11,
      prevPercent: crept,
    });
    expect(afterLowReal).toBeGreaterThanOrEqual(crept);
  });

  it('scales smoothly and monotonically across multi-page PDFs (e.g. 3 pages)', () => {
    let prev = 12;
    const page1Mid = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 3,
      completedPages: 0,
      promptProcessed: 500,
      promptTotal: 1000,
      tokensGenerated: 0,
      stageElapsedSec: 2,
      prevPercent: prev,
    });
    expect(page1Mid).toBeGreaterThan(12);
    expect(page1Mid).toBeLessThan(40);
    prev = page1Mid;

    const page2Start = computeOcrProgressPercent({
      phase: 'running',
      stage: 'encoding',
      totalPages: 3,
      completedPages: 1,
      promptProcessed: 0,
      promptTotal: 1000,
      tokensGenerated: 0,
      stageElapsedSec: 0,
      prevPercent: prev,
    });
    expect(page2Start).toBeGreaterThan(prev);
    expect(page2Start).toBeGreaterThanOrEqual(41);
    prev = page2Start;

    const page3Gen = computeOcrProgressPercent({
      phase: 'running',
      stage: 'generating',
      totalPages: 3,
      completedPages: 2,
      promptProcessed: 1000,
      promptTotal: 1000,
      tokensGenerated: 400,
      stageElapsedSec: 10,
      prevPercent: prev,
    });
    expect(page3Gen).toBeGreaterThan(prev);
    expect(page3Gen).toBeLessThanOrEqual(96);

    const allDone = computeOcrProgressPercent({
      phase: 'done',
      stage: 'generating',
      totalPages: 3,
      completedPages: 3,
      promptProcessed: 1000,
      promptTotal: 1000,
      tokensGenerated: 400,
      stageElapsedSec: 12,
      prevPercent: page3Gen,
    });
    expect(allDone).toBe(100);
  });
});
