/**
 * Visual PDF text field extraction helper for side-by-side PDF-vs-XML consistency display.
 *
 * Mirrors the extraction rules in `klaracase-erechnung/src/crosscheck.rs` so the
 * browser UI can display the visually printed IBAN, gross/net/VAT amounts, currency,
 * invoice number, issue date, and VAT ID right next to the legally authoritative
 * embedded XML fields (BMF 15.10.2024, Rn. 31–32).
 */

import type { ErechnungInvoice } from './erechnung-runtime.ts';
import { validateIban } from './verify.ts';

export interface VisualPdfFacts {
  ibans: string[];
  amountsCents: number[];
  dominantCurrency: string | null;
  matchedGrossCents: number | null;
  matchedNetCents: number | null;
  matchedVatCents: number | null;
  largestAmountCents: number | null;
  invoiceNumberFound: boolean;
  visibleDates: string[];
  matchedIssueDate: string | null;
  visibleUstIds: string[];
  matchedUstId: string | null;
}

const DEBIT_LINE_RE =
  /\b(lastschrift|sepa-?mandat|sepa-?basislastschrift|ihrem\s+konto|ihr\s+konto|abbuchung\s+von|einzugsermächtigung|eingezogen)\b/i;

const IBAN_CAND_RE = /\b([A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]){10,30})\b/g;

const DE_MONEY_RE = /-?\d{1,3}(?:[.\s\u00a0]\d{3})*,\d{2}|-?\d+,\d{2}/g;
const EN_MONEY_RE = /-?\d{1,3}(?:[,\s\u00a0]\d{3})*\.\d{2}|-?\d+\.\d{2}/g;
const WHOLE_CURR_RE =
  /(?:(?:€|\$|£|EUR|USD|GBP|CHF)[ \t]*(\d{1,6})|(\d{1,6})[ \t]*(?:€|\$|£|EUR|USD|GBP|CHF))/g;

const DE_DATE_RE = /\b(\d{1,2})\.(\d{1,2})\.((?:19|20)\d{2})\b/g;
const ISO_DATE_RE = /\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/g;

// German and EU VAT IDs (e.g. DE123456789, DE 123 456 789, ATU12345678)
const UST_ID_RE =
  /\b((?:DE|AT|BE|BG|CY|CZ|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI|CH)(?:[ \t-]?[A-Z0-9]){7,12})\b/gi;

const CURR_PATTERNS: readonly [string, RegExp][] = [
  ['EUR', /(€|\bEUR\b|\bEuro\b)/gi],
  ['USD', /(\$\s*\d|\bUSD\b|\bUS\$|\bUS-Dollar\b)/gi],
  ['GBP', /(£|\bGBP\b)/gi],
  ['CHF', /(\bCHF\b|\bSFr\.?)/gi],
];

function isLeftBoundary(text: string, start: number): boolean {
  if (start === 0) return true;
  const prev = text[start - 1] ?? ' ';
  return !/[A-Za-z0-9.,]/.test(prev);
}

function isRightBoundary(text: string, end: number): boolean {
  if (end >= text.length) return true;
  const next = text[end] ?? ' ';
  return !/[0-9.,]/.test(next);
}

function decimalStringToAbsCents(cleaned: string): number | null {
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.abs(Math.round(num * 100));
}

export function extractVisualIbans(text: string): string[] {
  if (!text.trim()) return [];
  const found: string[] = [];

  for (const line of text.split(/\r?\n/)) {
    if (DEBIT_LINE_RE.test(line)) continue;
    const upper = line.toUpperCase();
    IBAN_CAND_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = IBAN_CAND_RE.exec(upper)) !== null) {
      const compact = (match[1] ?? '').replace(/[^A-Z0-9]/g, '');
      const candidates = [compact];
      if (compact.startsWith('DE') && compact.length > 22) {
        candidates.push(compact.slice(0, 22));
      }
      for (const cand of candidates) {
        if (
          cand.length >= 15 &&
          cand.length <= 34 &&
          !found.includes(cand) &&
          validateIban(cand)
        ) {
          found.push(cand);
          break;
        }
      }
    }
  }

  return found;
}

export function extractVisualAmountsCents(text: string): number[] {
  if (!text.trim()) return [];
  const set = new Set<number>();

  DE_MONEY_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DE_MONEY_RE.exec(text)) !== null) {
    if (!isLeftBoundary(text, m.index) || !isRightBoundary(text, m.index + m[0].length)) {
      continue;
    }
    const cleaned = m[0].replace(/[\s\u00a0.]/g, '').replace(',', '.');
    const cents = decimalStringToAbsCents(cleaned);
    if (cents !== null) set.add(cents);
  }

  EN_MONEY_RE.lastIndex = 0;
  while ((m = EN_MONEY_RE.exec(text)) !== null) {
    if (!isLeftBoundary(text, m.index) || !isRightBoundary(text, m.index + m[0].length)) {
      continue;
    }
    const cleaned = m[0].replace(/[\s\u00a0,]/g, '');
    const cents = decimalStringToAbsCents(cleaned);
    if (cents !== null) set.add(cents);
  }

  WHOLE_CURR_RE.lastIndex = 0;
  while ((m = WHOLE_CURR_RE.exec(text)) !== null) {
    if (!isLeftBoundary(text, m.index) || !isRightBoundary(text, m.index + m[0].length)) {
      continue;
    }
    const rawVal = m[1] ?? m[2];
    if (!rawVal) continue;
    const val = Number.parseInt(rawVal, 10);
    if (Number.isFinite(val) && (val < 1990 || val > 2035)) {
      set.add(val * 100);
    }
  }

  return Array.from(set).sort((a, b) => a - b);
}

export function extractDominantCurrency(text: string): string | null {
  if (!text.trim()) return null;
  let bestCode: string | null = null;
  let bestCount = 0;

  for (const [code, re] of CURR_PATTERNS) {
    re.lastIndex = 0;
    const matches = text.match(re);
    const count = matches ? matches.length : 0;
    if (count > bestCount) {
      bestCount = count;
      bestCode = code;
    }
  }

  return bestCode;
}

function normalizeDateTuple(raw: string): string | null {
  const trimmed = raw.trim();
  const de = /^(\d{1,2})\.(\d{1,2})\.((?:19|20)\d{2})$/.exec(trimmed);
  if (de) {
    const d = de[1]!.padStart(2, '0');
    const m = de[2]!.padStart(2, '0');
    const y = de[3]!;
    return `${y}-${m}-${d}`;
  }
  const iso = /^((?:19|20)\d{2})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (iso) {
    const y = iso[1]!;
    const m = iso[2]!.padStart(2, '0');
    const d = iso[3]!.padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

export function extractVisualDates(text: string): { display: string; iso: string }[] {
  if (!text.trim()) return [];
  const seen = new Set<string>();
  const out: { display: string; iso: string }[] = [];

  DE_DATE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DE_DATE_RE.exec(text)) !== null) {
    const d = m[1]!.padStart(2, '0');
    const mo = m[2]!.padStart(2, '0');
    const y = m[3]!;
    const iso = `${y}-${mo}-${d}`;
    if (!seen.has(iso)) {
      seen.add(iso);
      out.push({ display: `${d}.${mo}.${y}`, iso });
    }
  }

  ISO_DATE_RE.lastIndex = 0;
  while ((m = ISO_DATE_RE.exec(text)) !== null) {
    const y = m[1]!;
    const mo = m[2]!;
    const d = m[3]!;
    const iso = `${y}-${mo}-${d}`;
    if (!seen.has(iso)) {
      seen.add(iso);
      out.push({ display: `${d}.${mo}.${y}`, iso });
    }
  }

  return out;
}

export function extractVisualUstIds(text: string): string[] {
  if (!text.trim()) return [];
  const found: string[] = [];
  UST_ID_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = UST_ID_RE.exec(text)) !== null) {
    const compact = (m[1] ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    // Skip IBAN prefixes (DE + 20 digits) which are caught separately
    if (compact.length >= 15) continue;
    // German USt-IdNr is DE + 9 digits
    if (compact.startsWith('DE') && !/^DE\d{9}$/.test(compact)) continue;
    if (!/\d{4,}/.test(compact)) continue;
    if (!found.includes(compact)) {
      found.push(compact);
    }
  }
  return found;
}

function matchAmount(amountsCents: readonly number[], targetCents?: number | null): number | null {
  if (typeof targetCents !== 'number' || targetCents === 0) return null;
  const absTarget = Math.abs(targetCents);
  const hit = amountsCents.find((a) => Math.abs(absTarget - a) <= 1);
  return hit !== undefined ? hit : null;
}

function textContainsNormalizedToken(text: string, token: string): boolean {
  const cleanToken = token.trim();
  if (!cleanToken) return false;
  if (text.toLowerCase().includes(cleanToken.toLowerCase())) return true;
  const compactText = text.replace(/[\s\u00a0]+/g, '').toLowerCase();
  const compactToken = cleanToken.replace(/[\s\u00a0]+/g, '').toLowerCase();
  return compactToken.length >= 3 && compactText.includes(compactToken);
}

export function extractVisualPdfFacts(
  visualText: string | null | undefined,
  invoice?: Pick<
    ErechnungInvoice,
    | 'total_gross_cents'
    | 'total_net_cents'
    | 'total_vat_cents'
    | 'invoice_number'
    | 'issue_date'
    | 'vendor_ust_id'
  > | null,
): VisualPdfFacts {
  const text = visualText ?? '';
  const ibans = extractVisualIbans(text);
  const amountsCents = extractVisualAmountsCents(text);
  const dominantCurrency = extractDominantCurrency(text);
  const dateEntries = extractVisualDates(text);
  const visibleUstIds = extractVisualUstIds(text);

  const matchedGrossCents = matchAmount(amountsCents, invoice?.total_gross_cents);
  const matchedNetCents = matchAmount(amountsCents, invoice?.total_net_cents);
  const matchedVatCents = matchAmount(amountsCents, invoice?.total_vat_cents);

  const largestAmountCents =
    amountsCents.length > 0 ? amountsCents[amountsCents.length - 1]! : null;

  const invoiceNumberFound = Boolean(
    invoice?.invoice_number && textContainsNormalizedToken(text, invoice.invoice_number),
  );

  const targetIsoDate = invoice?.issue_date
    ? normalizeDateTuple(invoice.issue_date)
    : null;
  const matchedDateEntry = targetIsoDate
    ? dateEntries.find((d) => d.iso === targetIsoDate) ?? null
    : null;

  const normalizedXmlUst = invoice?.vendor_ust_id
    ? invoice.vendor_ust_id.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    : null;
  const matchedUstId =
    normalizedXmlUst && visibleUstIds.includes(normalizedXmlUst)
      ? normalizedXmlUst
      : null;

  return {
    ibans,
    amountsCents,
    dominantCurrency,
    matchedGrossCents,
    matchedNetCents,
    matchedVatCents,
    largestAmountCents,
    invoiceNumberFound,
    visibleDates: dateEntries.map((d) => d.display),
    matchedIssueDate: matchedDateEntry?.display ?? null,
    visibleUstIds,
    matchedUstId,
  };
}
