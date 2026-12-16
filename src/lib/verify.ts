/**
 * Deterministic German accounting verification (ISO 13616 Mod-97 IBAN,
 * VAT arithmetic, S/H bank balance reconciliation, hospitality tip check, payroll net check).
 */

export type Locale = 'de' | 'en';

export interface VerificationCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface VerificationResult {
  status: 'green' | 'neutral' | 'red';
  reconciled: boolean;
  checks: VerificationCheck[];
  errors: string[];
}

export function formatEurDe(cents: number, currency = 'EUR'): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const euros = Math.floor(abs / 100);
  const rem = abs % 100;
  const euroStr = euros.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const num = `${neg ? '-' : ''}${euroStr},${rem.toString().padStart(2, '0')}`;
  return currency ? `${num} ${currency.toUpperCase()}` : num;
}

export function validateIban(iban: string): boolean {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) return false;
  if (clean.startsWith('DE') && clean.length !== 22) return false;
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let digits = '';
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      digits += String(code - 55);
    } else {
      digits += ch;
    }
  }
  let remainder = 0;
  for (const ch of digits) {
    remainder = (remainder * 10 + Number(ch)) % 97;
  }
  return remainder === 1;
}

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  let s = (raw || '').trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```[a-zA-Z0-9_-]*\n?/, '').replace(/\n?```$/, '').trim();
  }
  s = s.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  try {
    const parsed = JSON.parse(s);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const match = /\{[\s\S]*\}/.exec(s);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

export function normalizeExtractedJson(
  obj: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!obj) return null;
  const out: Record<string, unknown> = { ...obj };
  for (const key of ['issue_date', 'date', 'period_start', 'period_end']) {
    const val = out[key];
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
    if (iso) {
      out[key] = `${iso[3]!.padStart(2, '0')}.${iso[2]!.padStart(2, '0')}.${iso[1]}`;
      continue;
    }
    const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(trimmed);
    if (de) {
      out[key] = `${de[1]!.padStart(2, '0')}.${de[2]!.padStart(2, '0')}.${de[3]}`;
    }
  }
  if (out.doc_type === 'kassenbon') {
    const g = out.total_gross_cents;
    const tip = out.tip_cents;
    const totTip = out.total_with_tip_cents;
    if (typeof g === 'number' && typeof tip === 'number' && tip > 0) {
      if (totTip == null || totTip === g) {
        out.total_with_tip_cents = g + tip;
      }
      if (!out.is_bewirtungsbeleg) {
        out.is_bewirtungsbeleg = true;
      }
    }
  }
  return out;
}

const isInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v);

export function verifyAccountingJson(
  obj: Record<string, unknown> | null,
  locale: Locale = 'de',
): VerificationResult {
  const en = locale === 'en';
  if (!obj) {
    const msg = en ? 'No valid JSON object detected' : 'Kein gültiges JSON erkannt';
    return {
      status: 'red',
      reconciled: false,
      checks: [{ label: 'JSON Schema', ok: false, detail: msg }],
      errors: [msg],
    };
  }

  const dt = obj.doc_type;
  const checks: VerificationCheck[] = [];
  const errors: string[] = [];

  if (dt === 'other') {
    const cat = String(obj.document_category || 'sonstiges');
    const title = String(obj.title || (en ? 'Non-booking document' : 'Kein Buchungsbeleg'));
    checks.push({
      label: 'JSON Schema',
      ok: true,
      detail: en ? `Type: other (${cat})` : `Typ: other (${cat})`,
    });
    checks.push({
      label: en ? 'Classification' : 'Klassifikation',
      ok: true,
      detail: en
        ? `${title}: abstained as non-booking document`
        : `${title}: als Nicht-Beleg eingestuft`,
    });
    return { status: 'neutral', reconciled: false, checks, errors: [] };
  }

  if (
    dt !== 'rechnung' &&
    dt !== 'kontoauszug' &&
    dt !== 'kassenbon' &&
    dt !== 'lohnabrechnung'
  ) {
    const msg = en ? `Unknown doc_type: ${String(dt)}` : `Unbekannter Belegtyp: ${String(dt)}`;
    return {
      status: 'red',
      reconciled: false,
      checks: [{ label: en ? 'Document type' : 'Belegtyp', ok: false, detail: msg }],
      errors: [msg],
    };
  }

  const cur = String(obj.currency || 'EUR').toUpperCase();
  checks.push({
    label: 'JSON Schema',
    ok: true,
    detail: en ? `Type: ${dt} (${cur})` : `Typ: ${dt} (${cur})`,
  });

  if (dt === 'rechnung') {
    const n = obj.total_net_cents;
    const v = obj.total_vat_cents;
    const g = obj.total_gross_cents;
    const lbl = en
      ? 'VAT arithmetic (Net + VAT = Gross)'
      : 'MwSt-Prüfung (Netto + MwSt = Brutto)';
    if (isInt(n) && isInt(v) && isInt(g)) {
      const diff = n + v - g;
      const ok = diff === 0;
      const detail = ok
        ? `${formatEurDe(n, cur)} + ${formatEurDe(v, cur)} = ${formatEurDe(g, cur)} (0,00 Diff)`
        : `${formatEurDe(n, cur)} + ${formatEurDe(v, cur)} != ${formatEurDe(g, cur)}`;
      checks.push({ label: lbl, ok, detail });
      if (!ok) errors.push(detail);
    } else {
      const msg = en ? 'Summary totals missing' : 'Summenfelder fehlen';
      checks.push({ label: lbl, ok: false, detail: msg });
      errors.push(msg);
    }

    const lines = obj.line_items;
    if (Array.isArray(lines) && lines.length > 0 && isInt(n)) {
      const sum = lines.reduce(
        (acc, item) =>
          acc +
          (item && typeof item === 'object' && isInt((item as Record<string, unknown>).net_cents)
            ? Number((item as Record<string, unknown>).net_cents)
            : 0),
        0,
      );
      const ok = sum === n;
      const detail = ok
        ? en
          ? `Sum of ${lines.length} line items = ${formatEurDe(sum, cur)}`
          : `Summe aus ${lines.length} Positionen = ${formatEurDe(sum, cur)}`
        : en
          ? `Line items sum ${formatEurDe(sum, cur)} != net ${formatEurDe(n, cur)}`
          : `Positionssumme ${formatEurDe(sum, cur)} != Netto ${formatEurDe(n, cur)}`;
      checks.push({
        label: en ? 'Line items vs net total' : 'Positionen vs. Netto',
        ok,
        detail,
      });
      if (!ok) errors.push(detail);
    }

    if (typeof obj.vendor_iban === 'string' && obj.vendor_iban.trim()) {
      const ok = validateIban(obj.vendor_iban);
      const detail = ok
        ? en
          ? `${obj.vendor_iban} valid`
          : `${obj.vendor_iban} gültig`
        : en
          ? `Invalid IBAN checksum: ${obj.vendor_iban}`
          : `Ungültige IBAN-Prüfziffer: ${obj.vendor_iban}`;
      checks.push({
        label: en ? 'IBAN (ISO 13616 Mod-97)' : 'IBAN-Prüfziffer (Mod-97)',
        ok,
        detail,
      });
      if (!ok) errors.push(detail);
    }
  } else if (dt === 'kontoauszug') {
    const op = obj.opening_balance_cents;
    const cl = obj.closing_balance_cents;
    const txs = obj.transactions;
    const lbl = en
      ? 'Balance check (Opening + Transactions = Closing)'
      : 'Saldoabgleich (Anfang + Buchungen = Ende)';
    if (isInt(op) && isInt(cl) && Array.isArray(txs) && txs.length > 0) {
      const sum = txs.reduce(
        (acc, tx) =>
          acc +
          (tx && typeof tx === 'object' && isInt((tx as Record<string, unknown>).amount_cents)
            ? Number((tx as Record<string, unknown>).amount_cents)
            : 0),
        0,
      );
      const ok = op + sum === cl;
      const detail = ok
        ? `${formatEurDe(op, cur)} + (${formatEurDe(sum, cur)}) = ${formatEurDe(cl, cur)} (0,00 Diff)`
        : `${formatEurDe(op + sum, cur)} != ${formatEurDe(cl, cur)}`;
      checks.push({ label: lbl, ok, detail });
      if (!ok) errors.push(detail);
    } else {
      const msg = en ? 'Balances or transactions missing' : 'Salden oder Buchungen fehlen';
      checks.push({ label: lbl, ok: false, detail: msg });
      errors.push(msg);
    }
    if (typeof obj.iban === 'string' && obj.iban.trim()) {
      const ok = validateIban(obj.iban);
      checks.push({
        label: en ? 'IBAN (ISO 13616 Mod-97)' : 'IBAN-Prüfziffer (Mod-97)',
        ok,
        detail: ok ? `${obj.iban} valid` : `Invalid IBAN: ${obj.iban}`,
      });
      if (!ok) errors.push(`Invalid IBAN: ${obj.iban}`);
    }
  } else if (dt === 'kassenbon') {
    const g = obj.total_gross_cents;
    const tip = obj.tip_cents;
    const tot = obj.total_with_tip_cents;
    if (isInt(g) && isInt(tip) && isInt(tot)) {
      const ok = g + tip === tot;
      const detail = ok
        ? `${formatEurDe(g, cur)} + ${formatEurDe(tip, cur)} = ${formatEurDe(tot, cur)} (0,00 Diff)`
        : `${formatEurDe(g + tip, cur)} != ${formatEurDe(tot, cur)}`;
      checks.push({
        label: en ? 'Receipt + Tip = Total' : 'Bon + Trinkgeld = Gesamt',
        ok,
        detail,
      });
      if (!ok) errors.push(detail);
    }
  } else if (dt === 'lohnabrechnung') {
    const gr = obj.total_gross_cents;
    const tx = obj.total_taxes_cents;
    const sv = obj.total_social_cents;
    const net = obj.net_payout_cents;
    const lbl = en
      ? 'Payroll net check (Gross - Taxes - Social = Net)'
      : 'Brutto-Netto-Abgleich (Brutto - Steuern - SV = Netto)';
    if (isInt(gr) && isInt(tx) && isInt(sv) && isInt(net)) {
      const ok = gr - tx - sv === net;
      const detail = ok
        ? `${formatEurDe(gr, cur)} - ${formatEurDe(tx, cur)} - ${formatEurDe(sv, cur)} = ${formatEurDe(net, cur)} (0,00 Diff)`
        : `${formatEurDe(gr - tx - sv, cur)} != ${formatEurDe(net, cur)}`;
      checks.push({ label: lbl, ok, detail });
      if (!ok) errors.push(detail);
    } else {
      const msg = en ? 'Payroll totals missing' : 'Lohnsummen fehlen';
      checks.push({ label: lbl, ok: false, detail: msg });
      errors.push(msg);
    }
  }

  const reconciled = errors.length === 0 && checks.length >= 2;
  return {
    status: reconciled ? 'green' : 'red',
    reconciled,
    checks,
    errors,
  };
}
