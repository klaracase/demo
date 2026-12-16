/**
 * Idiot-proof human-readable Summary view for extracted German accounting JSON.
 *
 * Formats all integer `*_cents` amounts cleanly via Intl.NumberFormat, renders
 * document-type badges, IBAN Mod-97 verification status, VAT breakdowns, line items,
 * signed S/H bank transactions, hospitality tips, and payroll breakdowns.
 * Clicking any key field copies its formatted value directly to clipboard.
 */

import { useState } from 'react';
import type { AppCopy } from '../lib/i18n.ts';
import {
  validateIban,
  type Locale,
  type VerificationResult,
} from '../lib/verify.ts';

interface ResultSummaryProps {
  data: Record<string, unknown> | null;
  verification: VerificationResult | null;
  copy: AppCopy;
}

export function formatCurrencyCents(
  cents: number,
  currency: string,
  locale: Locale,
): string {
  const cur = (currency || 'EUR').toUpperCase();
  const intlLocale = locale === 'de' ? 'de-DE' : 'en-IE';
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: 'currency',
      currency: cur,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${cur}`;
  }
}

export function formatIbanGrouped(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

function asStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function asInt(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null;
}

function CopyableValue({
  label,
  value,
  copyText,
  copiedLabel,
  badge,
  badgeTone,
  mono,
  highlight,
}: {
  label: string;
  value: string;
  copyText?: string;
  copiedLabel: string;
  badge?: string;
  badgeTone?: 'ok' | 'fail' | 'neutral';
  mono?: boolean;
  highlight?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(copyText ?? value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  };

  return (
    <button
      type="button"
      className={`summary-field${highlight ? ' summary-field-highlight' : ''}`}
      onClick={() => void handleClick()}
      title={value}
    >
      <span className="summary-field-top">
        <span className="summary-field-label">{label}</span>
        {copied ? (
          <span className="summary-copied-tag">{copiedLabel}</span>
        ) : badge ? (
          <span className={`summary-mini-badge ${badgeTone ?? 'neutral'}`}>
            {badge}
          </span>
        ) : null}
      </span>
      <span className={`summary-field-val${mono ? ' mono' : ''}`}>{value}</span>
    </button>
  );
}

export function ResultSummary({
  data,
  verification,
  copy,
}: ResultSummaryProps) {
  const L = copy.summaryLabels;

  if (!data) {
    return (
      <div className="summary-root">
        <p className="placeholder-text">{L.noStructuredSummary}</p>
      </div>
    );
  }

  const rawDocType = asStr(data.doc_type) || 'other';
  const isBewirtung =
    rawDocType === 'kassenbon' && Boolean(data.is_bewirtungsbeleg);
  const typeKey = isBewirtung ? 'bewirtungsbeleg' : rawDocType;
  const docTypeLabel =
    copy.docTypeLabels[typeKey] ?? copy.docTypeLabels.other ?? rawDocType;
  const cur = asStr(data.currency) || 'EUR';
  const fmt = (cents: number) => formatCurrencyCents(cents, cur, copy.locale);

  const vatBreakdown = Array.isArray(data.vat_breakdown)
    ? (data.vat_breakdown as Record<string, unknown>[])
    : [];

  return (
    <div className="summary-root" data-testid="result-summary">
      {/* Top badge bar: Document Type + Math Reconciliation Pill */}
      <div className="summary-top-bar">
        <span className="doc-type-badge" data-testid="summary-doc-type">
          {docTypeLabel}
        </span>

        {verification && (
          <span className={`verify-badge ${verification.status}`}>
            {verification.status === 'green'
              ? `OK · ${copy.badgeVerified}`
              : verification.status === 'neutral'
                ? copy.badgeNeutral
                : `! · ${copy.badgeMismatch}`}
          </span>
        )}
      </div>

      {/* Key totals hero strip by document type */}
      {rawDocType === 'rechnung' && (
        <div className="summary-totals-grid">
          {asInt(data.total_net_cents) !== null && (
            <CopyableValue
              label={L.netTotal}
              value={fmt(asInt(data.total_net_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.total_vat_cents) !== null && (
            <CopyableValue
              label={L.vatTotal}
              value={fmt(asInt(data.total_vat_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.total_gross_cents) !== null && (
            <CopyableValue
              label={L.grossTotal}
              value={fmt(asInt(data.total_gross_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
              highlight
            />
          )}
        </div>
      )}

      {rawDocType === 'kassenbon' && (
        <div className="summary-totals-grid">
          {asInt(data.total_gross_cents) !== null && (
            <CopyableValue
              label={L.grossTotal}
              value={fmt(asInt(data.total_gross_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
              highlight={asInt(data.total_with_tip_cents) === null}
            />
          )}
          {asInt(data.tip_cents) !== null && (
            <CopyableValue
              label={L.tip}
              value={fmt(asInt(data.tip_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.total_with_tip_cents) !== null && (
            <CopyableValue
              label={L.totalWithTip}
              value={fmt(asInt(data.total_with_tip_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
              highlight
            />
          )}
        </div>
      )}

      {rawDocType === 'kontoauszug' && (
        <div className="summary-totals-grid">
          {asInt(data.opening_balance_cents) !== null && (
            <CopyableValue
              label={L.openingBalance}
              value={fmt(asInt(data.opening_balance_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.closing_balance_cents) !== null && (
            <CopyableValue
              label={L.closingBalance}
              value={fmt(asInt(data.closing_balance_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
              highlight
            />
          )}
        </div>
      )}

      {rawDocType === 'lohnabrechnung' && (
        <div className="summary-totals-grid">
          {asInt(data.total_gross_cents) !== null && (
            <CopyableValue
              label={L.grossSalary}
              value={fmt(asInt(data.total_gross_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.total_taxes_cents) !== null && (
            <CopyableValue
              label={L.taxesTotal}
              value={fmt(-Math.abs(asInt(data.total_taxes_cents)!))}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.total_social_cents) !== null && (
            <CopyableValue
              label={L.socialTotal}
              value={fmt(-Math.abs(asInt(data.total_social_cents)!))}
              copiedLabel={copy.copiedBtn}
              mono
            />
          )}
          {asInt(data.net_payout_cents) !== null && (
            <CopyableValue
              label={L.netPayout}
              value={fmt(asInt(data.net_payout_cents)!)}
              copiedLabel={copy.copiedBtn}
              mono
              highlight
            />
          )}
        </div>
      )}

      {/* Key metadata fields (click any to copy) */}
      <div className="summary-section-head">
        <span className="summary-hint">{copy.clickToCopyHint}</span>
      </div>

      <div className="summary-meta-grid">
        {rawDocType === 'rechnung' && (
          <>
            {asStr(data.vendor_name) && (
              <CopyableValue
                label={L.issuer}
                value={
                  asStr(data.vendor_address)
                    ? `${asStr(data.vendor_name)}, ${asStr(data.vendor_address)}`
                    : asStr(data.vendor_name)
                }
                copyText={asStr(data.vendor_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.invoice_number) && (
              <CopyableValue
                label={L.invoiceNumber}
                value={asStr(data.invoice_number)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.issue_date) && (
              <CopyableValue
                label={L.date}
                value={asStr(data.issue_date)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.service_period) && (
              <CopyableValue
                label={L.servicePeriod}
                value={asStr(data.service_period)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.vendor_iban) && (
              <CopyableValue
                label={L.iban}
                value={formatIbanGrouped(asStr(data.vendor_iban))}
                copyText={asStr(data.vendor_iban).replace(/\s+/g, '').toUpperCase()}
                copiedLabel={copy.copiedBtn}
                badge={
                  validateIban(asStr(data.vendor_iban))
                    ? L.ibanValid
                    : L.ibanInvalid
                }
                badgeTone={validateIban(asStr(data.vendor_iban)) ? 'ok' : 'fail'}
                mono
              />
            )}
            {asStr(data.vendor_bic) && (
              <CopyableValue
                label={L.bic}
                value={asStr(data.vendor_bic)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.vendor_ust_id) && (
              <CopyableValue
                label={L.taxId}
                value={asStr(data.vendor_ust_id)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.vendor_steuernummer) && (
              <CopyableValue
                label={L.taxNumber}
                value={asStr(data.vendor_steuernummer)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.customer_name) && (
              <CopyableValue
                label={L.customer}
                value={asStr(data.customer_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.skonto_note) && (
              <CopyableValue
                label={L.skonto}
                value={asStr(data.skonto_note)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {Boolean(data.reverse_charge) && (
              <CopyableValue
                label={L.reverseCharge}
                value={L.reverseChargeYes}
                copiedLabel={copy.copiedBtn}
              />
            )}
          </>
        )}

        {rawDocType === 'kassenbon' && (
          <>
            {asStr(data.merchant_name) && (
              <CopyableValue
                label={L.issuer}
                value={
                  asStr(data.merchant_address)
                    ? `${asStr(data.merchant_name)}, ${asStr(data.merchant_address)}`
                    : asStr(data.merchant_name)
                }
                copyText={asStr(data.merchant_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.date) && (
              <CopyableValue
                label={L.date}
                value={
                  asStr(data.time)
                    ? `${asStr(data.date)} ${asStr(data.time)}`
                    : asStr(data.date)
                }
                copyText={asStr(data.date)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.receipt_number) && (
              <CopyableValue
                label={L.receiptNumber}
                value={asStr(data.receipt_number)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.tax_id) && (
              <CopyableValue
                label={L.taxId}
                value={asStr(data.tax_id)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.payment_method) && (
              <CopyableValue
                label={L.paymentMethod}
                value={asStr(data.payment_method)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.tse_serial) && (
              <CopyableValue
                label={L.tseSerial}
                value={asStr(data.tse_serial)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.bewirtung_anlass) && (
              <CopyableValue
                label={L.occasion}
                value={asStr(data.bewirtung_anlass)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.bewirtung_teilnehmer) && (
              <CopyableValue
                label={L.attendees}
                value={asStr(data.bewirtung_teilnehmer)}
                copiedLabel={copy.copiedBtn}
              />
            )}
          </>
        )}

        {rawDocType === 'kontoauszug' && (
          <>
            {asStr(data.bank_name) && (
              <CopyableValue
                label={L.bank}
                value={asStr(data.bank_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.account_holder) && (
              <CopyableValue
                label={L.accountHolder}
                value={asStr(data.account_holder)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.iban) && (
              <CopyableValue
                label={L.iban}
                value={formatIbanGrouped(asStr(data.iban))}
                copyText={asStr(data.iban).replace(/\s+/g, '').toUpperCase()}
                copiedLabel={copy.copiedBtn}
                badge={
                  validateIban(asStr(data.iban)) ? L.ibanValid : L.ibanInvalid
                }
                badgeTone={validateIban(asStr(data.iban)) ? 'ok' : 'fail'}
                mono
              />
            )}
            {asStr(data.bic) && (
              <CopyableValue
                label={L.bic}
                value={asStr(data.bic)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.statement_number) && (
              <CopyableValue
                label={L.statementNumber}
                value={asStr(data.statement_number)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {(asStr(data.period_start) || asStr(data.period_end)) && (
              <CopyableValue
                label={L.period}
                value={
                  asStr(data.period_start) && asStr(data.period_end)
                    ? `${asStr(data.period_start)} ${copy.locale === 'en' ? 'to' : 'bis'} ${asStr(data.period_end)}`
                    : asStr(data.period_start) || asStr(data.period_end)
                }
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
          </>
        )}

        {rawDocType === 'lohnabrechnung' && (
          <>
            {asStr(data.employer_name) && (
              <CopyableValue
                label={L.employer}
                value={asStr(data.employer_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.employee_name) && (
              <CopyableValue
                label={L.employee}
                value={asStr(data.employee_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.payroll_month) && (
              <CopyableValue
                label={L.payrollMonth}
                value={asStr(data.payroll_month)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.personal_number) && (
              <CopyableValue
                label={L.personalNumber}
                value={asStr(data.personal_number)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.tax_class) && (
              <CopyableValue
                label={L.taxClass}
                value={asStr(data.tax_class)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
            {asStr(data.health_insurer) && (
              <CopyableValue
                label={L.healthInsurer}
                value={asStr(data.health_insurer)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.employee_iban) && (
              <CopyableValue
                label={L.iban}
                value={formatIbanGrouped(asStr(data.employee_iban))}
                copyText={asStr(data.employee_iban).replace(/\s+/g, '').toUpperCase()}
                copiedLabel={copy.copiedBtn}
                badge={
                  validateIban(asStr(data.employee_iban))
                    ? L.ibanValid
                    : L.ibanInvalid
                }
                badgeTone={
                  validateIban(asStr(data.employee_iban)) ? 'ok' : 'fail'
                }
                mono
              />
            )}
          </>
        )}

        {rawDocType === 'other' && (
          <>
            {asStr(data.document_category) && (
              <CopyableValue
                label={L.category}
                value={asStr(data.document_category)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.title) && (
              <CopyableValue
                label={L.summary}
                value={asStr(data.title)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.issuer_name) && (
              <CopyableValue
                label={L.issuer}
                value={asStr(data.issuer_name)}
                copiedLabel={copy.copiedBtn}
              />
            )}
            {asStr(data.date) && (
              <CopyableValue
                label={L.date}
                value={asStr(data.date)}
                copiedLabel={copy.copiedBtn}
                mono
              />
            )}
          </>
        )}
      </div>

      {rawDocType === 'other' && asStr(data.summary) && (
        <div className="summary-block">
          <div className="summary-block-title">{L.summary}</div>
          <p className="summary-other-text">{asStr(data.summary)}</p>
        </div>
      )}

      {/* VAT breakdown table (rechnung / kassenbon) */}
      {vatBreakdown.length > 0 && (
        <div className="summary-block">
          <div className="summary-block-title">{L.vatBreakdown}</div>
          <div className="summary-table-wrap">
            <table className="summary-table">
              <thead>
                <tr>
                  <th>{L.colVat}</th>
                  <th className="num">{L.netTotal}</th>
                  <th className="num">{L.vatTotal}</th>
                  <th className="num">{L.grossTotal}</th>
                </tr>
              </thead>
              <tbody>
                {vatBreakdown.map((row, idx) => (
                  <tr key={idx}>
                    <td className="mono">{String(row.rate_pct ?? '')} %</td>
                    <td className="num mono">
                      {asInt(row.net_cents) !== null
                        ? fmt(asInt(row.net_cents)!)
                        : ''}
                    </td>
                    <td className="num mono">
                      {asInt(row.vat_cents) !== null
                        ? fmt(asInt(row.vat_cents)!)
                        : ''}
                    </td>
                    <td className="num mono">
                      {asInt(row.gross_cents) !== null
                        ? fmt(asInt(row.gross_cents)!)
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Invoice line items */}
      {rawDocType === 'rechnung' &&
        Array.isArray(data.line_items) &&
        data.line_items.length > 0 && (
          <div className="summary-block">
            <div className="summary-block-title">{L.lineItems}</div>
            <div className="summary-table-wrap">
              <table className="summary-table">
                <thead>
                  <tr>
                    <th>{L.colPos}</th>
                    <th>{L.colDesc}</th>
                    <th className="num">{L.colQty}</th>
                    <th className="num">{L.colUnitPrice}</th>
                    <th className="num">{L.colVat}</th>
                    <th className="num">{L.colAmount}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.line_items as Record<string, unknown>[]).map(
                    (item, idx) => (
                      <tr key={idx}>
                        <td className="mono">{String(item.position ?? idx + 1)}</td>
                        <td>{asStr(item.description)}</td>
                        <td className="num mono">
                          {String(item.quantity ?? '')}{' '}
                          {asStr(item.unit)}
                        </td>
                        <td className="num mono">
                          {asInt(item.unit_price_cents) !== null
                            ? fmt(asInt(item.unit_price_cents)!)
                            : ''}
                        </td>
                        <td className="num mono">
                          {item.vat_rate_pct !== undefined
                            ? `${String(item.vat_rate_pct)} %`
                            : ''}
                        </td>
                        <td className="num mono">
                          {asInt(item.net_cents) !== null
                            ? fmt(asInt(item.net_cents)!)
                            : ''}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* Receipt items */}
      {rawDocType === 'kassenbon' &&
        Array.isArray(data.items) &&
        data.items.length > 0 && (
          <div className="summary-block">
            <div className="summary-block-title">{L.lineItems}</div>
            <div className="summary-table-wrap">
              <table className="summary-table">
                <thead>
                  <tr>
                    <th>{L.colDesc}</th>
                    <th className="num">{L.colQty}</th>
                    <th className="num">{L.colVat}</th>
                    <th className="num">{L.colAmount}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items as Record<string, unknown>[]).map((item, idx) => (
                    <tr key={idx}>
                      <td>{asStr(item.description)}</td>
                      <td className="num mono">{String(item.quantity ?? '')}</td>
                      <td className="num mono">
                        {item.vat_rate_pct !== undefined
                          ? `${String(item.vat_rate_pct)} %`
                          : ''}
                      </td>
                      <td className="num mono">
                        {asInt(item.gross_cents) !== null
                          ? fmt(asInt(item.gross_cents)!)
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* Bank statement signed S/H transactions */}
      {rawDocType === 'kontoauszug' &&
        Array.isArray(data.transactions) &&
        data.transactions.length > 0 && (
          <div className="summary-block">
            <div className="summary-block-title">{L.transactions}</div>
            <div className="summary-table-wrap">
              <table className="summary-table">
                <thead>
                  <tr>
                    <th>{L.colDate}</th>
                    <th>{L.colCounterparty}</th>
                    <th className="num">{L.colAmount}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.transactions as Record<string, unknown>[]).map(
                    (tx, idx) => {
                      const amt = asInt(tx.amount_cents);
                      const isDebit = amt !== null && amt < 0;
                      const purpose = Array.isArray(tx.purpose_lines)
                        ? (tx.purpose_lines as unknown[])
                            .map((s) => String(s))
                            .join(' · ')
                        : '';
                      return (
                        <tr key={idx}>
                          <td className="mono">{asStr(tx.booking_date)}</td>
                          <td>
                            <div className="tx-counterparty">
                              {asStr(tx.counterparty)}
                            </div>
                            {purpose && (
                              <div className="tx-purpose">{purpose}</div>
                            )}
                          </td>
                          <td className="num mono">
                            {amt !== null && (
                              <span
                                className={
                                  isDebit ? 'tx-amt-debit' : 'tx-amt-credit'
                                }
                              >
                                {fmt(amt)}{' '}
                                <span className="sh-tag">
                                  {isDebit ? L.debitTag : L.creditTag}
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* Payroll earnings + deductions */}
      {rawDocType === 'lohnabrechnung' &&
        Array.isArray(data.earnings) &&
        data.earnings.length > 0 && (
          <div className="summary-block">
            <div className="summary-block-title">{L.earnings}</div>
            <div className="summary-table-wrap">
              <table className="summary-table">
                <thead>
                  <tr>
                    <th>{L.colCode}</th>
                    <th>{L.colDesc}</th>
                    <th className="num">{L.colAmount}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.earnings as Record<string, unknown>[]).map(
                    (item, idx) => (
                      <tr key={idx}>
                        <td className="mono">{asStr(item.code)}</td>
                        <td>{asStr(item.label)}</td>
                        <td className="num mono">
                          {asInt(item.amount_cents) !== null
                            ? fmt(asInt(item.amount_cents)!)
                            : ''}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* Payroll deductions breakdown */}
      {rawDocType === 'lohnabrechnung' &&
        (() => {
          const deductionRows: { label: string; cents: number }[] = [];
          const pairs: [string, string, string][] = [
            ['lohnsteuer_cents', 'Lohnsteuer', 'Income Tax (Lohnsteuer)'],
            ['soli_cents', 'Solidaritätszuschlag', 'Solidarity Surcharge'],
            ['kirchensteuer_cents', 'Kirchensteuer', 'Church Tax'],
            ['kv_cents', 'Krankenversicherung (KV)', 'Health Insurance (KV)'],
            ['rv_cents', 'Rentenversicherung (RV)', 'Pension Insurance (RV)'],
            ['av_cents', 'Arbeitslosenversicherung (AV)', 'Unemployment Insurance (AV)'],
            ['pv_cents', 'Pflegeversicherung (PV)', 'Care Insurance (PV)'],
          ];
          for (const [key, deLbl, enLbl] of pairs) {
            const val = asInt(data[key]);
            if (val !== null && val !== 0) {
              deductionRows.push({
                label: copy.locale === 'en' ? enLbl : deLbl,
                cents: -Math.abs(val),
              });
            }
          }
          if (deductionRows.length === 0) return null;
          return (
            <div className="summary-block">
              <div className="summary-block-title">{L.deductions}</div>
              <div className="summary-table-wrap">
                <table className="summary-table">
                  <thead>
                    <tr>
                      <th>{L.colDesc}</th>
                      <th className="num">{L.colAmount}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deductionRows.map((row) => (
                      <tr key={row.label}>
                        <td>{row.label}</td>
                        <td className="num mono tx-amt-debit">
                          {fmt(row.cents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

      {/* Deterministic accounting checks */}
      {verification && verification.checks.length > 0 && (
        <div className="summary-block">
          <div className="summary-block-title">{L.checksHeading}</div>
          <ul className="check-list">
            {verification.checks.map((chk) => (
              <li key={chk.label} className="check-item">
                <span className={chk.ok ? 'check-ok' : 'check-fail'}>
                  {chk.ok ? '[OK]' : '[!]'}
                </span>
                <span>
                  <strong>{chk.label}:</strong>{' '}
                  <span className="check-detail">{chk.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Generates clean human-readable Markdown from a structured accounting JSON object
 * so the Markdown tab stays immediately useful even when OCR ran in JSON mode.
 */
export function renderSummaryMarkdown(
  data: Record<string, unknown> | null,
  copy: AppCopy,
): string {
  if (!data) return '';
  const L = copy.summaryLabels;
  const rawDocType = asStr(data.doc_type) || 'other';
  const isBewirtung =
    rawDocType === 'kassenbon' && Boolean(data.is_bewirtungsbeleg);
  const typeKey = isBewirtung ? 'bewirtungsbeleg' : rawDocType;
  const docTypeLabel =
    copy.docTypeLabels[typeKey] ?? copy.docTypeLabels.other ?? rawDocType;
  const cur = asStr(data.currency) || 'EUR';
  const fmt = (cents: number) => formatCurrencyCents(cents, cur, copy.locale);

  const lines: string[] = [];
  const heading =
    asStr(data.vendor_name) ||
    asStr(data.merchant_name) ||
    asStr(data.bank_name) ||
    asStr(data.employer_name) ||
    asStr(data.title) ||
    docTypeLabel;

  lines.push(`# ${heading}`);
  lines.push('');
  lines.push(`- **${docTypeLabel}**`);

  const pushField = (label: string, value: string) => {
    if (value) lines.push(`- **${label}:** ${value}`);
  };
  const pushMoney = (label: string, cents: number | null) => {
    if (cents !== null) lines.push(`- **${label}:** ${fmt(cents)}`);
  };

  if (rawDocType === 'rechnung') {
    pushField(L.invoiceNumber, asStr(data.invoice_number));
    pushField(L.date, asStr(data.issue_date));
    pushField(L.servicePeriod, asStr(data.service_period));
    pushField(L.iban, asStr(data.vendor_iban) ? formatIbanGrouped(asStr(data.vendor_iban)) : '');
    pushField(L.taxId, asStr(data.vendor_ust_id));
    pushField(L.customer, asStr(data.customer_name));
    lines.push('');
    pushMoney(L.netTotal, asInt(data.total_net_cents));
    pushMoney(L.vatTotal, asInt(data.total_vat_cents));
    pushMoney(L.grossTotal, asInt(data.total_gross_cents));
  } else if (rawDocType === 'kassenbon') {
    pushField(L.date, asStr(data.date));
    pushField(L.receiptNumber, asStr(data.receipt_number));
    pushField(L.paymentMethod, asStr(data.payment_method));
    pushField(L.occasion, asStr(data.bewirtung_anlass));
    pushField(L.attendees, asStr(data.bewirtung_teilnehmer));
    lines.push('');
    pushMoney(L.grossTotal, asInt(data.total_gross_cents));
    pushMoney(L.tip, asInt(data.tip_cents));
    pushMoney(L.totalWithTip, asInt(data.total_with_tip_cents));
  } else if (rawDocType === 'kontoauszug') {
    pushField(L.accountHolder, asStr(data.account_holder));
    pushField(L.iban, asStr(data.iban) ? formatIbanGrouped(asStr(data.iban)) : '');
    pushField(L.statementNumber, asStr(data.statement_number));
    lines.push('');
    pushMoney(L.openingBalance, asInt(data.opening_balance_cents));
    pushMoney(L.closingBalance, asInt(data.closing_balance_cents));
    if (Array.isArray(data.transactions) && data.transactions.length > 0) {
      lines.push('');
      lines.push(`| ${L.colDate} | ${L.colCounterparty} | ${L.colAmount} |`);
      lines.push('| --- | --- | ---: |');
      for (const tx of data.transactions as Record<string, unknown>[]) {
        const amt = asInt(tx.amount_cents);
        const tag = amt !== null && amt < 0 ? L.debitTag : L.creditTag;
        lines.push(
          `| ${asStr(tx.booking_date)} | ${asStr(tx.counterparty)} | ${amt !== null ? `${fmt(amt)} ${tag}` : ''} |`,
        );
      }
    }
  } else if (rawDocType === 'lohnabrechnung') {
    pushField(L.employee, asStr(data.employee_name));
    pushField(L.payrollMonth, asStr(data.payroll_month));
    pushField(L.personalNumber, asStr(data.personal_number));
    lines.push('');
    pushMoney(L.grossSalary, asInt(data.total_gross_cents));
    pushMoney(L.taxesTotal, asInt(data.total_taxes_cents) !== null ? -Math.abs(asInt(data.total_taxes_cents)!) : null);
    pushMoney(L.socialTotal, asInt(data.total_social_cents) !== null ? -Math.abs(asInt(data.total_social_cents)!) : null);
    pushMoney(L.netPayout, asInt(data.net_payout_cents));
  } else {
    pushField(L.category, asStr(data.document_category));
    pushField(L.issuer, asStr(data.issuer_name));
    pushField(L.date, asStr(data.date));
    if (asStr(data.summary)) {
      lines.push('');
      lines.push(asStr(data.summary));
    }
  }

  return lines.join('\n').trim();
}
