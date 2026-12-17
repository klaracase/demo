import { useCallback, useEffect, useMemo, useState } from 'react';
import { ErechnungPage } from './components/ErechnungPage.tsx';
import { HubPage } from './components/HubPage.tsx';
import { Layout, type ActiveRoute } from './components/Layout.tsx';
import { OcrPage } from './components/OcrPage.tsx';
import {
  createDemoAnalytics,
  type AnalyticsPath,
  type DemoAnalytics,
} from './lib/analytics.ts';
import {
  createDocumentLibrary,
  type DocumentLibrary,
} from './lib/doc-library.ts';
import type { PdfInspector } from './lib/erechnung-pdf.ts';
import {
  createWasmErechnungRuntime,
  type ErechnungRuntime,
} from './lib/erechnung-runtime.ts';
import { getCopy } from './lib/i18n.ts';
import { DEFAULT_MODEL_BASE_URL } from './lib/model-manifest.ts';
import { createWllamaRuntime, type OcrRuntime } from './lib/ocr-runtime.ts';
import { createBrowserModelStore, type ModelStore } from './lib/opfs-store.ts';
import { usePwaInstall } from './lib/pwa-install.ts';
import type { Locale } from './lib/verify.ts';

export function parseRoute(pathname: string): {
  locale: Locale;
  view: ActiveRoute;
  canonicalPath: AnalyticsPath;
  isAlias: boolean;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/en') {
    return { locale: 'en', view: 'hub', canonicalPath: '/en', isAlias: false };
  }
  if (clean === '/en/ocr') {
    return {
      locale: 'en',
      view: 'ocr',
      canonicalPath: '/en/ocr',
      isAlias: false,
    };
  }
  if (clean === '/ocr') {
    return { locale: 'de', view: 'ocr', canonicalPath: '/ocr', isAlias: false };
  }
  if (clean === '/en/erechnung' || clean === '/en/zugferd') {
    return {
      locale: 'en',
      view: 'erechnung',
      canonicalPath: '/en/erechnung',
      isAlias: clean === '/en/zugferd',
    };
  }
  if (clean === '/erechnung' || clean === '/zugferd') {
    return {
      locale: 'de',
      view: 'erechnung',
      canonicalPath: '/erechnung',
      isAlias: clean === '/zugferd',
    };
  }
  return { locale: 'de', view: 'hub', canonicalPath: '/', isAlias: false };
}

export interface AppProps {
  initialPath?: string;
  injectedStore?: ModelStore;
  injectedRuntime?: OcrRuntime;
  injectedErechnungRuntime?: ErechnungRuntime;
  injectedPdfInspector?: PdfInspector;
  injectedLibrary?: DocumentLibrary;
  injectedAnalytics?: DemoAnalytics;
  injectedModelBaseUrl?: string;
}

export function App({
  initialPath,
  injectedStore,
  injectedRuntime,
  injectedErechnungRuntime,
  injectedPdfInspector,
  injectedLibrary,
  injectedAnalytics,
  injectedModelBaseUrl,
}: AppProps) {
  const [pathname, setPathname] = useState<string>(
    () =>
      initialPath ??
      (typeof window !== 'undefined' ? window.location.pathname : '/'),
  );
  const [store, setStore] = useState<ModelStore | null>(injectedStore ?? null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [modelBaseUrl, setModelBaseUrl] = useState<string>(
    injectedModelBaseUrl ?? DEFAULT_MODEL_BASE_URL,
  );

  const runtime = useMemo(
    () => injectedRuntime ?? createWllamaRuntime(),
    [injectedRuntime],
  );
  const erechnungRuntime = useMemo(
    () => injectedErechnungRuntime ?? createWasmErechnungRuntime(),
    [injectedErechnungRuntime],
  );
  const library = useMemo(
    () => injectedLibrary ?? createDocumentLibrary(),
    [injectedLibrary],
  );
  const analytics = useMemo(
    () => injectedAnalytics ?? createDemoAnalytics(),
    [injectedAnalytics],
  );

  const { locale, view, canonicalPath, isAlias } = parseRoute(pathname);
  const copy = getCopy(locale);

  // Normalize /zugferd -> /erechnung and /en/zugferd -> /en/erechnung in the browser bar
  useEffect(() => {
    if (!isAlias || typeof window === 'undefined') return;
    const browserClean = window.location.pathname.replace(/\/+$/, '') || '/';
    if (browserClean === '/zugferd' || browserClean === '/en/zugferd') {
      window.history.replaceState({}, '', canonicalPath);
    }
  }, [isAlias, canonicalPath]);

  const handleInstallClicked = useCallback(() => {
    analytics.track({
      event: 'pwa_install_clicked',
      path: canonicalPath,
      locale,
    });
  }, [analytics, canonicalPath, locale]);

  const handleInstalled = useCallback(() => {
    analytics.track({
      event: 'pwa_installed',
      path: canonicalPath,
      locale,
    });
  }, [analytics, canonicalPath, locale]);

  const pwa = usePwaInstall({
    onInstallClicked: handleInstallClicked,
    onInstalled: handleInstalled,
  });

  useEffect(() => {
    analytics.track({
      event: 'pageview',
      path: canonicalPath,
      locale,
    });
  }, [analytics, canonicalPath, locale]);

  useEffect(() => {
    void library.init();
    return () => {
      if (!injectedLibrary) {
        void library.destroy();
      }
    };
  }, [library, injectedLibrary]);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (injectedStore) return;
    let active = true;
    createBrowserModelStore()
      .then((s) => {
        if (active) setStore(s);
      })
      .catch((err) => {
        if (active) {
          setStorageError(
            err instanceof Error ? err.message : 'Browser storage unavailable',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [injectedStore]);

  useEffect(() => {
    if (injectedModelBaseUrl) return;
    let active = true;
    fetch('/config.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: { modelBaseUrl?: string } | null) => {
        if (active && cfg?.modelBaseUrl) {
          setModelBaseUrl(cfg.modelBaseUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [injectedModelBaseUrl]);

  useEffect(() => {
    if (view === 'ocr') {
      document.title = `${copy.ocrTitle} | demo.klaracase.de`;
    } else if (view === 'erechnung') {
      document.title = `${copy.erechnung.title} | demo.klaracase.de`;
    } else {
      document.title = 'demo.klaracase.de | klaracase';
    }
  }, [view, copy.ocrTitle, copy.erechnung.title]);

  const navigate = (nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
  };

  return (
    <Layout
      copy={copy}
      activeRoute={view}
      canonicalPath={canonicalPath}
      onNavigate={navigate}
      pwa={pwa}
      analytics={analytics}
    >
      {view === 'ocr' ? (
        <OcrPage
          copy={copy}
          canonicalPath={canonicalPath}
          store={store}
          runtime={runtime}
          library={library}
          analytics={analytics}
          modelBaseUrl={modelBaseUrl}
          storageError={storageError}
        />
      ) : view === 'erechnung' ? (
        <ErechnungPage
          copy={copy}
          canonicalPath={canonicalPath}
          runtime={erechnungRuntime}
          pdfInspector={injectedPdfInspector}
          analytics={analytics}
          onNavigate={navigate}
        />
      ) : (
        <HubPage
          copy={copy}
          canonicalPath={canonicalPath}
          analytics={analytics}
          onNavigate={navigate}
        />
      )}
    </Layout>
  );
}
