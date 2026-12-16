/**
 * Pinned model files for klaracase/beleg-ocr-0.8b (Q4_K_M + F16 mmproj, ~711 MiB total).
 * Exact byte lengths and SHA-256 digests match beleg-ocr/SHA256SUMS.txt.
 */

export interface PinnedModelFile {
  readonly id: 'weights' | 'mmproj';
  readonly name: string;
  readonly labelDe: string;
  readonly labelEn: string;
  readonly size: number;
  readonly sha256: string;
}

export const MODEL_VERSION = 'beleg-ocr-0.8b-v10-q4km';

export const MODEL_FILES: readonly PinnedModelFile[] = [
  {
    id: 'weights',
    name: 'klaracase-beleg-ocr-0.8b-Q4_K_M.gguf',
    labelDe: 'Sprachmodell (Q4_K_M)',
    labelEn: 'Language weights (Q4_K_M)',
    size: 539_997_792,
    sha256: '2c865e50e6863e552358f2288fe5dbfa809306be5bca23c357141115af8ebf75',
  },
  {
    id: 'mmproj',
    name: 'mmproj-klaracase-beleg-ocr-0.8b-F16.gguf',
    labelDe: 'Vision-Projektor (F16)',
    labelEn: 'Vision projector (F16)',
    size: 204_986_560,
    sha256: '2950bcb32abbda2163ea87403b7976598ffa8d89fff2ffec325f209ce41f19b6',
  },
] as const;

export const TOTAL_MODEL_BYTES = MODEL_FILES.reduce((sum, f) => sum + f.size, 0);

export const DEFAULT_MODEL_BASE_URL = '/models';

export function buildModelFileUrl(baseUrl: string, fileName: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/${fileName}`;
}

export function formatMiB(bytes: number, decimals = 0): string {
  const mib = bytes / (1024 * 1024);
  if (decimals > 0) return mib.toFixed(decimals);
  // 744,984,352 bytes = 710.47 MiB -> display consistent 711 MiB ceiling for full bundle.
  return Math.ceil(mib).toString();
}

export function formatSpeedMBs(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0.0 MB/s';
  const mb = bytesPerSec / (1024 * 1024);
  return `${mb.toFixed(1)} MB/s`;
}
