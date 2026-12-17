import { useEffect, useState, type ReactNode } from 'react';
import type {
  AnalyticsPath,
  CountingState,
  DemoAnalytics,
  OutboundTarget,
} from '../lib/analytics.ts';
import type { AppCopy } from '../lib/i18n.ts';
import type { PwaInstallState } from '../lib/pwa-install.ts';

export type ActiveRoute = 'hub' | 'ocr' | 'erechnung';

interface LayoutProps {
  copy: AppCopy;
  activeRoute: ActiveRoute;
  canonicalPath: AnalyticsPath;
  onNavigate: (path: string) => void;
  pwa: PwaInstallState;
  analytics: DemoAnalytics;
  children: ReactNode;
}

export function Layout({
  copy,
  activeRoute,
  canonicalPath,
  onNavigate,
  pwa,
  analytics,
  children,
}: LayoutProps) {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false,
  );
  const [countingState, setCountingState] = useState<CountingState>(() =>
    analytics.state(),
  );

  useEffect(() => {
    setCountingState(analytics.state());
    return analytics.subscribe(() => setCountingState(analytics.state()));
  }, [analytics]);

  const trackOutbound = (target: OutboundTarget) => {
    analytics.track({
      event: 'outbound_click',
      target,
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  useEffect(() => {
    document.documentElement.lang = copy.locale;
  }, [copy.locale]);

  const homePath = copy.locale === 'en' ? '/en' : '/';
  const ocrPath = copy.locale === 'en' ? '/en/ocr' : '/ocr';
  const erechnungPath = copy.locale === 'en' ? '/en/erechnung' : '/erechnung';
  const dePath =
    activeRoute === 'ocr'
      ? '/ocr'
      : activeRoute === 'erechnung'
        ? '/erechnung'
        : '/';
  const enPath =
    activeRoute === 'ocr'
      ? '/en/ocr'
      : activeRoute === 'erechnung'
        ? '/en/erechnung'
        : '/en';

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('kc-demo-theme', next ? 'dark' : 'light');
    } catch {
      // Ignore storage errors.
    }
  };

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <>
      <header className="site-header" data-slot="klaracase-header">
        <div className="wrap-wide header-inner">
          <div className="header-left">
            <a
              className="brand-link"
              href={homePath}
              onClick={(e) => handleLink(e, homePath)}
              aria-label="klaracase"
            >
              <svg
                className="brand-wordmark"
                viewBox="0 0 500.37 184"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M42.075 58.48 L31.995 58.48 L31.995 130.3 L42.075 130.3"
                  fill="none"
                  stroke="#D50303"
                  strokeWidth="3.99"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M255.523 58.48 L265.603 58.48 L265.603 130.3 L255.523 130.3"
                  fill="none"
                  stroke="#D50303"
                  strokeWidth="3.99"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <text
                  x="50.79"
                  y="124"
                  fontFamily="'Space Grotesk Variable', 'Space Grotesk', sans-serif"
                  fontSize="84"
                  fontWeight="500"
                  fill="currentColor"
                >
                  klara
                </text>
                <text
                  x="279.36"
                  y="124"
                  fontFamily="'Space Grotesk Variable', 'Space Grotesk', sans-serif"
                  fontSize="84"
                  fontWeight="500"
                  fill="currentColor"
                  fillOpacity="0.5"
                >
                  case
                </text>
              </svg>
            </a>

            <span className="header-divider" aria-hidden="true" />

            <nav className="header-nav" aria-label="Primary">
              <a
                href={homePath}
                onClick={(e) => handleLink(e, homePath)}
                aria-current={activeRoute === 'hub' ? 'page' : undefined}
                className={`nav-link${activeRoute === 'hub' ? ' active' : ''}`}
              >
                {copy.navDemos}
              </a>
              <a
                href={ocrPath}
                onClick={(e) => handleLink(e, ocrPath)}
                aria-current={activeRoute === 'ocr' ? 'page' : undefined}
                className={`nav-link${activeRoute === 'ocr' ? ' active' : ''}`}
              >
                {copy.navOcr}
              </a>
              <a
                href={erechnungPath}
                onClick={(e) => handleLink(e, erechnungPath)}
                aria-current={activeRoute === 'erechnung' ? 'page' : undefined}
                className={`nav-link${activeRoute === 'erechnung' ? ' active' : ''}`}
              >
                {copy.navErechnung}
              </a>
            </nav>
          </div>

          <div className="header-controls">
            <div className="seg-ctrl" role="group" aria-label="Language">
              <a
                href={dePath}
                hrefLang="de"
                onClick={(e) => handleLink(e, dePath)}
                aria-current={copy.locale === 'de' ? 'true' : undefined}
                className={`seg-ctrl-item${copy.locale === 'de' ? ' active' : ''}`}
              >
                DE
              </a>
              <a
                href={enPath}
                hrefLang="en"
                onClick={(e) => handleLink(e, enPath)}
                aria-current={copy.locale === 'en' ? 'true' : undefined}
                className={`seg-ctrl-item${copy.locale === 'en' ? ' active' : ''}`}
              >
                EN
              </a>
            </div>
            <button
              type="button"
              className="ctrl-btn"
              onClick={toggleTheme}
              aria-pressed={isDark}
            >
              {isDark ? copy.themeLight : copy.themeDark}
            </button>
          </div>
        </div>
      </header>

      <main className="site-main">{children}</main>

      <footer className="site-footer">
        {activeRoute !== 'erechnung' && (
          <section
            className="footer-explainer"
            aria-labelledby="footer-good-to-know"
            data-testid="footer-good-to-know"
          >
            <div className="wrap-wide">
              <h2 id="footer-good-to-know" className="footer-explainer-heading">
                <span className="kicker-sq" aria-hidden="true" />
                <span>{copy.footerGoodToKnowTitle}</span>
              </h2>
              <div className="footer-explainer-grid">
                {copy.footerGoodToKnowItems.map((item) => (
                  <div
                    key={item.title}
                    className={`footer-explainer-card tone-${item.tone}`}
                    data-tone={item.tone}
                  >
                    <div className="footer-explainer-head">
                      <span
                        className={`footer-tone-dot tone-${item.tone}`}
                        aria-hidden="true"
                      />
                      <h3 className="footer-explainer-title">{item.title}</h3>
                    </div>
                    <p className="footer-explainer-body">{item.body}</p>
                    {item.linkLabel && item.linkHref && (
                      <a
                        className="footer-explainer-link"
                        href={item.linkHref}
                        rel="noopener noreferrer"
                        onClick={() => trackOutbound('oem-sdk')}
                      >
                        {item.linkLabel} &rarr;
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <div className="footer-utility-bar">
          <div className="wrap-wide footer-inner">
            <span>
              {activeRoute === 'erechnung'
                ? copy.footerPrivacyNoteErechnung
                : copy.footerPrivacyNote}
            </span>

            <nav className="footer-links" aria-label="Footer">
              <a
                href={copy.klaracaseUrl}
                rel="noopener noreferrer"
                onClick={() => trackOutbound('klaracase')}
              >
                klaracase.de
              </a>
              <a
                href={copy.oemUrl}
                rel="noopener noreferrer"
                onClick={() => trackOutbound('oem-sdk')}
              >
                {copy.navOem}
              </a>
              <a
                href={copy.hfUrl}
                rel="noopener noreferrer"
                onClick={() => trackOutbound('huggingface')}
              >
                {copy.navHf}
              </a>
              <a href={copy.imprintUrl} rel="noopener noreferrer">
                {copy.footerImprint}
              </a>
              <a href={copy.privacyUrl} rel="noopener noreferrer">
                {copy.footerPrivacy}
              </a>

              <label
                className={`footer-optout${countingState.byBrowserSignal ? ' is-locked' : ''}`}
                title={
                  countingState.byBrowserSignal
                    ? copy.optOutByBrowserSignalHint
                    : undefined
                }
              >
                <input
                  type="checkbox"
                  className="footer-optout-input"
                  checked={countingState.off}
                  disabled={countingState.byBrowserSignal}
                  onChange={(e) => analytics.setOff(e.target.checked)}
                />
                <span>{copy.optOutCountingLabel}</span>
              </label>

              {!pwa.isStandalone && (
                <div className="footer-install-wrap">
                  <button
                    type="button"
                    className="footer-install-btn"
                    onClick={() => void pwa.triggerInstall()}
                    aria-expanded={pwa.hintOpen}
                  >
                    {copy.installAppBtn}
                  </button>
                  {pwa.hintOpen && (
                    <div
                      className="install-popover"
                      role="dialog"
                      aria-label={copy.installAppBtn}
                    >
                      <div className="install-popover-title">
                        {pwa.isIos ? copy.iosInstallTitle : copy.installAppBtn}
                      </div>
                      <p className="install-popover-body">
                        {pwa.isIos ? copy.iosInstallBody : copy.genericInstallBody}
                      </p>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={pwa.closeHint}
                      >
                        {copy.closeBtn}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </nav>
          </div>
        </div>
      </footer>
    </>
  );
}
