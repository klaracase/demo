/**
 * Silent PWA install hook: captures `beforeinstallprompt` without ever showing an automatic banner.
 * Exposes a click handler strictly for the subtle footer "Install app" button + iOS Safari hint.
 */

import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PwaInstallState {
  isStandalone: boolean;
  isIos: boolean;
  hasNativePrompt: boolean;
  hintOpen: boolean;
  triggerInstall(): Promise<void>;
  closeHint(): void;
}

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(display-mode: standalone)').matches;
  }
  return false;
}

export function detectIsIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function usePwaInstall(options?: {
  onInstallClicked?: () => void;
  onInstalled?: () => void;
}): PwaInstallState {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectIsStandalone());
  const [hintOpen, setHintOpen] = useState(false);

  const onInstallClicked = options?.onInstallClicked;
  const onInstalledCallback = options?.onInstalled;

  useEffect(() => {
    const onPrompt = (e: Event) => {
      // Suppress automatic browser install banner; wait for explicit footer button click.
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setIsStandalone(true);
      setHintOpen(false);
      onInstalledCallback?.();
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [onInstalledCallback]);

  async function triggerInstall(): Promise<void> {
    onInstallClicked?.();
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferred(null);
      }
      return;
    }
    setHintOpen((prev) => !prev);
  }

  return {
    isStandalone,
    isIos: detectIsIos(),
    hasNativePrompt: deferred !== null,
    hintOpen,
    triggerInstall,
    closeHint: () => setHintOpen(false),
  };
}
