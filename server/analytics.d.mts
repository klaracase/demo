export const NEUTRAL_MATOMO_UA: string;
export const ANALYTICS_MAX_BODY_BYTES: number;

export interface ValidatedAnalyticsEvent {
  event: string;
  path: string;
  locale: 'de' | 'en';
  detail: string;
}

export type AnalyticsValidationResult =
  | { ok: true; value: ValidatedAnalyticsEvent }
  | { ok: false; error: string };

export function validateAnalyticsPayload(raw: unknown): AnalyticsValidationResult;
export function buildMatomoParams(
  validated: ValidatedAnalyticsEvent,
  siteId: string | number,
): URLSearchParams;
export function forwardToMatomo(options: {
  validated: ValidatedAnalyticsEvent;
  matomoUrl?: string;
  matomoSiteId?: string | number;
  fetchImpl?: typeof globalThis.fetch;
}): boolean;
