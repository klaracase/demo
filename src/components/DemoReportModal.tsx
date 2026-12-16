import { useEffect, useState } from 'react';
import type { ResultFormat } from '../lib/analytics.ts';
import { DEMO_REPORT } from '../lib/demo-report.ts';
import type { AppCopy } from '../lib/i18n.ts';
import { verifyAccountingJson } from '../lib/verify.ts';
import { DocumentViewer } from './DocumentViewer.tsx';
import { JsonHighlighter } from './JsonHighlighter.tsx';
import { ResultSummary } from './ResultSummary.tsx';

type DemoTab = ResultFormat;

interface DemoReportModalProps {
  open: boolean;
  copy: AppCopy;
  onClose: () => void;
  onCopyResult?: (format: ResultFormat) => void;
}

export function DemoReportModal({
  open,
  copy,
  onClose,
  onCopyResult,
}: DemoReportModalProps) {
  const [tab, setTab] = useState<DemoTab>('summary');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const jsonObj = DEMO_REPORT.json as unknown as Record<string, unknown>;
  const jsonText = JSON.stringify(DEMO_REPORT.json, null, 2);
  const outputText = tab === 'markdown' ? DEMO_REPORT.markdown : jsonText;
  const verification = verifyAccountingJson(jsonObj, copy.locale);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      onCopyResult?.(tab);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures.
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-report-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="demo-report-title" className="modal-title">
              {copy.demoModalTitle}
            </h2>
            <p className="modal-sub">{copy.demoModalSub}</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {copy.closeBtn}
          </button>
        </div>

        <div className="modal-body">
          <div className="split-grid modal-split">
            <DocumentViewer
              title={
                copy.locale === 'en' ? DEMO_REPORT.titleEn : DEMO_REPORT.titleDe
              }
              pages={[{ pageNumber: 1, imageUrl: DEMO_REPORT.imageUrl }]}
              activePageIdx={0}
              copy={copy}
            />

            <div className="split-pane">
              <div className="pane-head">
                <div className="result-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'summary'}
                    className={`result-tab${tab === 'summary' ? ' active' : ''}`}
                    onClick={() => setTab('summary')}
                  >
                    {copy.tabSummary}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'json'}
                    className={`result-tab${tab === 'json' ? ' active' : ''}`}
                    onClick={() => setTab('json')}
                  >
                    {copy.tabJson}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'markdown'}
                    className={`result-tab${tab === 'markdown' ? ' active' : ''}`}
                    onClick={() => setTab('markdown')}
                  >
                    {copy.tabMarkdown}
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopy()}
                >
                  {copied ? copy.copiedBtn : copy.copyBtn}
                </button>
              </div>

              <div className="output-scroll">
                {tab === 'summary' ? (
                  <ResultSummary
                    data={jsonObj}
                    verification={verification}
                    copy={copy}
                  />
                ) : tab === 'json' ? (
                  <JsonHighlighter text={jsonText} />
                ) : (
                  <pre className="code-block">{DEMO_REPORT.markdown}</pre>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
