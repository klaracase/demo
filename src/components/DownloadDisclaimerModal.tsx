import { useEffect } from 'react';
import type { AppCopy, NoticeTone } from '../lib/i18n.ts';

interface DownloadDisclaimerModalProps {
  open: boolean;
  copy: AppCopy;
  onConfirm: () => void;
  onCancel: () => void;
  onOemClick?: () => void;
}

function ToneIcon({ tone }: { tone: NoticeTone }) {
  if (tone === 'warning') {
    return (
      <svg
        className="tone-icon-svg"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8 2.2 14.2 13H1.8L8 2.2Z" />
        <path d="M8 6.3v3.1" />
        <circle cx="8" cy="11.3" r="0.55" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (tone === 'success') {
    return (
      <svg
        className="tone-icon-svg"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3.2 8.4 6.5 11.6 12.8 4.6" />
      </svg>
    );
  }
  if (tone === 'danger') {
    return (
      <svg
        className="tone-icon-svg"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M8 4.8v3.7" />
        <circle cx="8" cy="11.1" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg
      className="tone-icon-svg"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.2v3.7" />
      <circle cx="8" cy="4.9" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DownloadDisclaimerModal({
  open,
  copy,
  onConfirm,
  onCancel,
  onOemClick,
}: DownloadDisclaimerModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-disclaimer-title"
      data-testid="download-disclaimer-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-panel modal-panel-sm modal-panel-warning">
        <div className="modal-header modal-header-warning">
          <div>
            <span
              className="modal-notice-badge"
              data-testid="disclaimer-notice-badge"
            >
              <ToneIcon tone="warning" />
              <span>{copy.downloadDisclaimerBadge}</span>
            </span>
            <h2 id="download-disclaimer-title" className="modal-title">
              {copy.downloadDisclaimerTitle}
            </h2>
            <p className="modal-sub">{copy.downloadDisclaimerSub}</p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onCancel}
            aria-label={copy.closeBtn}
          >
            {copy.closeBtn}
          </button>
        </div>

        <div className="modal-body">
          <ul className="disclaimer-list">
            {copy.downloadDisclaimerItems.map((item) => (
              <li
                key={item.title}
                className={`disclaimer-item tone-${item.tone}`}
                data-tone={item.tone}
              >
                <div className="disclaimer-item-head">
                  <span
                    className={`tone-indicator tone-${item.tone}`}
                    aria-hidden="true"
                  >
                    <ToneIcon tone={item.tone} />
                  </span>
                  <strong className="disclaimer-item-title">
                    {item.title}
                  </strong>
                </div>
                <p className="disclaimer-item-body">{item.body}</p>
              </li>
            ))}
          </ul>

          <div className="disclaimer-footer">
            <a
              className="footer-explainer-link"
              href={copy.oemUrl}
              rel="noopener noreferrer"
              onClick={() => onOemClick?.()}
            >
              {copy.runningOemSpeedLink} &rarr;
            </a>

            <div className="disclaimer-actions">
              <button type="button" className="btn btn-sm" onClick={onCancel}>
                {copy.downloadDisclaimerCancelBtn}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                data-testid="confirm-download-ok"
                onClick={onConfirm}
              >
                {copy.downloadDisclaimerConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
