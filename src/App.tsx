import { useCallback, useEffect, useMemo, useState } from 'react';
import { HubPage } from './components/HubPage.tsx';
import { Layout } from './components/Layout.tsx';
import { OcrPage } from './components/OcrPage.tsx';
import {
  createDemoAnalytics,
  type AnalyticsPath,
  type DemoAnalytics,
} from './lib/analytics.ts';
import { getCopy } from './lib/i18n.ts';
import {
  createDocumentLibrary,
  type DocumentLibrary,
} from './lib/doc-library.ts';
import { DEFAULT_MODEL_BASE_URL } from './lib/model-manifest.ts';
import { createWllamaRuntime, type OcrRuntime } from './lib/ocr-runtime.ts';
import { createBrowserModelStore, type ModelStore } from './lib/opfs-store.ts';
import { usePwaInstall } from './lib/pwa-install.ts';
import type { Locale } from './lib/verify.ts';

function parseRoute(pathname: string): {
  locale: Locale;
  view: 'hub' | 'ocr';
  canonicalPath: AnalyticsPath;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/en') return { locale: 'en', view: 'hub', canonicalPath: '/en' };
  if (clean === '/en/ocr') {
    return { locale: 'en', view: 'ocr', canonicalPath: '/en/ocr' };
  }
  if (clean === '/ocr') {
    return { locale: 'de', view: 'ocr', canonicalPath: '/ocr' };
  }
  return { locale: 'de', view: 'hub', canonicalPath: '/' };
}

export interface AppProps {
  initialPath?: string;
  injectedStore?: ModelStore;
  injectedRuntime?: OcrRuntime;
  injectedLibrary?: DocumentLibrary;
  injectedAnalytics?: DemoAnalytics;
  injectedModelBaseUrl?: string;
}

export function App({
  initialPath,
  injectedStore,
  injectedRuntime,
  injectedLibrary,
  injectedAnalytics,
  injectedModelBaseUrl,
}: AppProps) {
  const [pathname, setPathname] = useState<string>(
    () => initialPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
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
  const library = useMemo(
    () => injectedLibrary ?? createDocumentLibrary(),
    [injectedLibrary],
  );
  const analytics = useMemo(
    () => injectedAnalytics ?? createDemoAnalytics(),
    [injectedAnalytics],
  );

  const { locale, view, canonicalPath } = parseRoute(pathname);
  const copy = getCopy(locale);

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
    document.title =
      view === 'ocr'
        ? `${copy.ocrTitle} | demo.klaracase.de`
        : 'demo.klaracase.de | klaracase';
  }, [view, copy.ocrTitle]);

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
