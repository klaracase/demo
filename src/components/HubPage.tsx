import type { AnalyticsPath, DemoAnalytics } from '../lib/analytics.ts';
import type { AppCopy } from '../lib/i18n.ts';

interface HubPageProps {
  copy: AppCopy;
  canonicalPath: AnalyticsPath;
  analytics: DemoAnalytics;
  onNavigate: (path: string) => void;
}

export function HubPage({
  copy,
  canonicalPath,
  analytics,
  onNavigate,
}: HubPageProps) {
  const ocrPath = copy.locale === 'en' ? '/en/ocr' : '/ocr';

  const openOcr = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(ocrPath);
  };

  return (
    <>
      <section className="hub-hero">
        <div className="wrap">
          <div className="kicker brand-case">
            <span className="kicker-sq" aria-hidden="true" />
            <span>{copy.hubKicker}</span>
          </div>
          <h1 className="hub-title">{copy.hubH1}</h1>
          <p className="hub-lead">{copy.hubLead}</p>

          <div className="hub-cta-row">
            <a className="btn btn-primary" href={ocrPath} onClick={openOcr}>
              {copy.hubCtaOpen} &rarr;
            </a>
            <a
              className="btn"
              href={copy.oemUrl}
              rel="noopener noreferrer"
              onClick={() =>
                analytics.track({
                  event: 'outbound_click',
                  target: 'oem-sdk',
                  path: canonicalPath,
                  locale: copy.locale,
                })
              }
            >
              {copy.hubCtaOem}
            </a>
            <a
              className="btn"
              href={copy.hfUrl}
              rel="noopener noreferrer"
              onClick={() =>
                analytics.track({
                  event: 'outbound_click',
                  target: 'huggingface',
                  path: canonicalPath,
                  locale: copy.locale,
                })
              }
            >
              {copy.hubCtaHf}
            </a>
          </div>
        </div>
      </section>

      <section className="hub-section hub-section-muted">
        <div className="wrap">
          <article className="editorial-card editorial-card-accent">
            <div className="hub-featured-head">
              <div>
                <span className="mono-chip">
                  <span className="status-dot" aria-hidden="true" />
                  <span>{copy.hubCardBadge}</span>
                </span>
                <h2 className="hub-featured-title">{copy.hubCardTitle}</h2>
                <p className="hub-featured-desc">{copy.hubCardDesc}</p>
              </div>
              <a className="btn btn-primary" href={ocrPath} onClick={openOcr}>
                {copy.hubCtaOpen} &rarr;
              </a>
            </div>
          </article>
        </div>
      </section>

      <section className="hub-section">
        <div className="wrap">
          <div className="kicker">
            <span className="kicker-sq" aria-hidden="true" />
            <span>{copy.hubUpcomingKicker}</span>
          </div>

          <div className="upcoming-grid">
            {copy.hubUpcomingItems.map((item) => (
              <article key={item.title} className="editorial-card">
                <span className="mono-chip">{item.tag}</span>
                <h3 className="upcoming-title">{item.title}</h3>
                <p className="upcoming-body">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
