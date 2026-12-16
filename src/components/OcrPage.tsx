import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  classifyOcrFailureReason,
  durationBucket,
  normalizeAnalyticsDocType,
  type AnalyticsPath,
  type DemoAnalytics,
  type ResultFormat,
} from '../lib/analytics.ts';
import {
  type DocumentLibrary,
  type StoredDocument,
  type StoredPageResult,
} from '../lib/doc-library.ts';
import {
  prepareDocumentInBrowser,
  revokePreparedPages,
  type PreparedPage,
} from '../lib/document-prep.ts';
import {
  downloadModelBundle,
  type DownloadProgress,
} from '../lib/downloader.ts';
import type { AppCopy } from '../lib/i18n.ts';
import {
  MODEL_FILES,
  TOTAL_MODEL_BYTES,
  formatMiB,
  formatSpeedMBs,
} from '../lib/model-manifest.ts';
import {
  computeOcrProgressPercent,
  type OcrProgressPhase,
  type OcrProgressStage,
} from '../lib/ocr-progress.ts';
import {
  detectBrowserRuntimeKind,
  type OcrMode,
  type OcrRuntime,
  type OcrRuntimeKind,
} from '../lib/ocr-runtime.ts';
import type { BundleStorageStatus, ModelStore } from '../lib/opfs-store.ts';
import {
  extractJsonObject,
  normalizeExtractedJson,
  verifyAccountingJson,
} from '../lib/verify.ts';
import { DemoReportModal } from './DemoReportModal.tsx';
import { DownloadDisclaimerModal } from './DownloadDisclaimerModal.tsx';
import { DocumentViewer } from './DocumentViewer.tsx';
import { JsonHighlighter } from './JsonHighlighter.tsx';
import { ResultSummary, renderSummaryMarkdown } from './ResultSummary.tsx';

type ResultTab = 'summary' | 'json' | 'markdown';

interface OcrPageProps {
  copy: AppCopy;
  canonicalPath: AnalyticsPath;
  store: ModelStore | null;
  runtime: OcrRuntime;
  library: DocumentLibrary;
  analytics: DemoAnalytics;
  modelBaseUrl: string;
  storageError: string | null;
}

function resultsToMap(
  list: readonly StoredPageResult[],
): Record<number, StoredPageResult> {
  const out: Record<number, StoredPageResult> = {};
  for (const item of list) {
    out[item.pageNumber] = item;
  }
  return out;
}

export function OcrPage({
  copy,
  canonicalPath,
  store,
  runtime,
  library,
  analytics,
  modelBaseUrl,
  storageError,
}: OcrPageProps) {
  const [storageStatus, setStorageStatus] = useState<BundleStorageStatus | null>(
    null,
  );
  const [downloadState, setDownloadState] = useState<
    'idle' | 'downloading' | 'paused' | 'verifying'
  >('idle');
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [downloadConfirmOpen, setDownloadConfirmOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // TinyBase persistent local document library state
  const [docs, setDocs] = useState<StoredDocument[]>(() =>
    library.listDocuments(),
  );
  const [activeDocId, setActiveDocId] = useState<string | null>(() =>
    library.getActiveDocId(),
  );
  const [addingNew, setAddingNew] = useState(false);
  const [confirmClearDocs, setConfirmClearDocs] = useState(false);

  // Active document workspace state
  const [pages, setPages] = useState<PreparedPage[]>([]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [mode, setMode] = useState<OcrMode>('json');
  const [resultTab, setResultTab] = useState<ResultTab>('summary');
  const [ocrPhase, setOcrPhase] = useState<
    'idle' | 'loading_model' | 'running'
  >('idle');
  const [ocrStage, setOcrStage] = useState<OcrProgressStage>('idle');
  const [ocrPercent, setOcrPercent] = useState(0);
  const [runtimeKind, setRuntimeKind] = useState<OcrRuntimeKind>(() =>
    runtime.getRuntimeKind(),
  );
  const [runningPageNum, setRunningPageNum] = useState(1);
  const [ocrElapsedSec, setOcrElapsedSec] = useState(0);
  const [streamingText, setStreamingText] = useState('');
  const [liveResultsByPage, setLiveResultsByPage] = useState<
    Record<number, StoredPageResult>
  >({});
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [copied, setCopied] = useState(false);

  const downloadAbortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<'pause' | 'cancel' | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pagesRef = useRef<PreparedPage[]>([]);
  const loadedDocIdRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const progressStateRef = useRef<{
    phase: OcrProgressPhase;
    stage: OcrProgressStage;
    totalPages: number;
    completedPages: number;
    promptProcessed: number;
    promptTotal: number;
    tokensGenerated: number;
    stageStartedAt: number;
    percent: number;
  }>({
    phase: 'idle',
    stage: 'idle',
    totalPages: 1,
    completedPages: 0,
    promptProcessed: 0,
    promptTotal: 0,
    tokensGenerated: 0,
    stageStartedAt: 0,
    percent: 0,
  });

  const refreshOcrPercent = useCallback(() => {
    const st = progressStateRef.current;
    const stageElapsedSec =
      st.stageStartedAt > 0 ? (Date.now() - st.stageStartedAt) / 1000 : 0;
    const next = computeOcrProgressPercent({
      phase: st.phase,
      stage: st.stage,
      totalPages: st.totalPages,
      completedPages: st.completedPages,
      promptProcessed: st.promptProcessed,
      promptTotal: st.promptTotal,
      tokensGenerated: st.tokensGenerated,
      stageElapsedSec,
      prevPercent: st.percent,
    });
    st.percent = next;
    setOcrPercent(next);
  }, []);

  const replacePages = useCallback((nextPages: PreparedPage[]) => {
    const prev = pagesRef.current;
    pagesRef.current = nextPages;
    setPages(nextPages);
    if (prev !== nextPages && prev.length > 0) {
      revokePreparedPages(prev);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pagesRef.current.length > 0) {
        revokePreparedPages(pagesRef.current);
        pagesRef.current = [];
      }
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!store) return;
    const st = await store.getStatus(MODEL_FILES);
    setStorageStatus(st);
  }, [store]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    let active = true;
    if (runtime.isLoaded()) {
      setRuntimeKind(runtime.getRuntimeKind());
      return;
    }
    void detectBrowserRuntimeKind().then((detected) => {
      if (active && !runtime.isLoaded()) {
        setRuntimeKind(detected);
      }
    });
    return () => {
      active = false;
    };
  }, [runtime]);

  // Sync TinyBase document library state & hydrate persisted IndexedDB docs on mount
  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!active) return;
      const list = library.listDocuments();
      const activeId = library.getActiveDocId() ?? list[0]?.id ?? null;
      setDocs(list);
      setActiveDocId(activeId);
    };

    const unsub = library.subscribe(sync);
    void library.init().then(sync);

    return () => {
      active = false;
      unsub();
    };
  }, [library]);

  const activeDoc = useMemo(() => {
    if (addingNew || !activeDocId) return null;
    return docs.find((d) => d.id === activeDocId) ?? null;
  }, [addingNew, activeDocId, docs]);

  // Restore page blobs & results whenever the active document changes (e.g. reload or doc switch)
  useEffect(() => {
    if (!activeDoc) {
      loadedDocIdRef.current = null;
      replacePages([]);
      setLiveResultsByPage({});
      return;
    }

    setMode(activeDoc.mode);
    setLiveResultsByPage(resultsToMap(activeDoc.results));
    if (activeDoc.results.length > 0) {
      setResultTab(
        activeDoc.results[0]?.mode === 'markdown' ? 'markdown' : 'summary',
      );
    } else {
      setResultTab('summary');
    }

    if (loadedDocIdRef.current === activeDoc.id) {
      return;
    }

    const seq = ++loadSeqRef.current;
    loadedDocIdRef.current = activeDoc.id;
    setActivePageIdx(0);
    setOcrError(activeDoc.errorMessage || null);
    setStreamingText('');

    void library.loadDocumentPages(activeDoc.id).then((restored) => {
      if (loadSeqRef.current !== seq) {
        revokePreparedPages(restored);
        return;
      }
      replacePages(restored);
    });
  }, [activeDoc, library, replacePages]);

  useEffect(() => {
    if (ocrPhase === 'idle') {
      setOcrElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      setOcrElapsedSec(Math.floor((Date.now() - started) / 1000));
      refreshOcrPercent();
    }, 500);
    return () => clearInterval(id);
  }, [ocrPhase, refreshOcrPercent]);

  const openDemoReport = () => {
    setDemoModalOpen(true);
    analytics.track({
      event: 'demo_report_opened',
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  const startOrResumeDownload = async () => {
    if (!store) return;
    const isResuming =
      Boolean(storageStatus?.partial) || downloadState === 'paused';
    analytics.track({
      event: isResuming ? 'model_download_resumed' : 'model_download_started',
      path: canonicalPath,
      locale: copy.locale,
    });
    setDownloadError(null);
    abortReasonRef.current = null;
    const ac = new AbortController();
    downloadAbortRef.current = ac;
    setDownloadState('downloading');

    try {
      await downloadModelBundle({
        store,
        modelBaseUrl,
        files: MODEL_FILES,
        signal: ac.signal,
        onProgress: (p) => {
          setProgress(p);
          setDownloadState(p.phase === 'verifying' ? 'verifying' : 'downloading');
        },
      });
      await refreshStatus();
      setDownloadState('idle');
      setProgress(null);
      analytics.track({
        event: 'model_download_completed',
        path: canonicalPath,
        locale: copy.locale,
      });
    } catch (err) {
      const reason = abortReasonRef.current;
      await refreshStatus();
      if (reason === 'pause') {
        setDownloadState('paused');
        analytics.track({
          event: 'model_download_paused',
          path: canonicalPath,
          locale: copy.locale,
        });
      } else if (reason === 'cancel') {
        await store.deleteAll();
        await refreshStatus();
        setDownloadState('idle');
        setProgress(null);
      } else {
        setDownloadState('paused');
        setDownloadError(
          err instanceof Error ? err.message : 'Download interrupted',
        );
      }
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const handlePause = () => {
    abortReasonRef.current = 'pause';
    downloadAbortRef.current?.abort();
  };

  const handleCancelDownload = async () => {
    if (downloadAbortRef.current) {
      abortReasonRef.current = 'cancel';
      downloadAbortRef.current.abort();
      return;
    }
    if (store) {
      await store.deleteAll();
      await refreshStatus();
    }
    setDownloadState('idle');
    setProgress(null);
    setDownloadError(null);
  };

  const handleDeleteModel = async () => {
    if (!store) return;
    ocrAbortRef.current?.abort();
    await runtime.unload();
    await store.deleteAll();
    analytics.track({
      event: 'model_deleted',
      path: canonicalPath,
      locale: copy.locale,
    });
    setConfirmDelete(false);
    setDownloadState('idle');
    setProgress(null);
    await refreshStatus();
  };

  const handleDocumentChosen = async (file: File | null | undefined) => {
    if (!file) return;
    setOcrError(null);
    try {
      const prepared = await prepareDocumentInBrowser(file);
      const created = await library.addDocument({
        name: file.name,
        mimeType: file.type,
        pages: prepared.pages,
        truncatedFromPages: prepared.truncatedFromPages,
        mode,
      });
      loadedDocIdRef.current = created.id;
      loadSeqRef.current += 1;
      replacePages(prepared.pages);
      setActivePageIdx(0);
      setLiveResultsByPage({});
      setStreamingText('');
      setResultTab('summary');
      setAddingNew(false);
      setActiveDocId(created.id);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNSUPPORTED_FILE_TYPE') {
        setOcrError(copy.unsupportedFileError);
      } else {
        setOcrError(
          err instanceof Error ? err.message : copy.unsupportedFileError,
        );
      }
    }
  };

  const handleSelectDoc = async (docId: string) => {
    if (ocrPhase !== 'idle') return;
    setAddingNew(false);
    setConfirmClearDocs(false);
    setOcrError(null);
    await library.setActiveDocId(docId);
    setActiveDocId(docId);
  };

  const handleDeleteDoc = async (docId: string) => {
    if (ocrPhase !== 'idle') return;
    setConfirmClearDocs(false);
    if (loadedDocIdRef.current === docId) {
      loadedDocIdRef.current = null;
    }
    await library.deleteDocument(docId);
    const remaining = library.listDocuments();
    if (remaining.length === 0) {
      setAddingNew(false);
      replacePages([]);
      setLiveResultsByPage({});
    }
  };

  const handleClearAllDocs = async () => {
    if (ocrPhase !== 'idle') return;
    loadedDocIdRef.current = null;
    await library.clearAll();
    setAddingNew(false);
    setConfirmClearDocs(false);
    replacePages([]);
    setLiveResultsByPage({});
    setStreamingText('');
    setOcrError(null);
  };

  const handleChangeMode = (nextMode: OcrMode) => {
    setMode(nextMode);
    if (activeDoc) {
      void library.updateDocumentMode(activeDoc.id, nextMode);
    }
  };

  const handleRunOcr = async (overrideMode?: OcrMode) => {
    if (!store || !activeDoc || pages.length === 0) return;
    const targetMode = overrideMode ?? mode;
    if (overrideMode && overrideMode !== mode) {
      handleChangeMode(overrideMode);
    }

    const docId = activeDoc.id;
    const isPdf =
      activeDoc.mimeType === 'application/pdf' ||
      activeDoc.name.toLowerCase().endsWith('.pdf');
    const trackedPages = Math.min(3, Math.max(1, pages.length)) as 1 | 2 | 3;
    analytics.track({
      event: 'ocr_started',
      mode: targetMode,
      file_kind: isPdf ? 'pdf' : 'image',
      pages: trackedPages,
      path: canonicalPath,
      locale: copy.locale,
    });

    setOcrError(null);
    setLiveResultsByPage({});
    setStreamingText('');

    const alreadyLoaded = runtime.isLoaded();
    const initialPhase: 'loading_model' | 'running' = alreadyLoaded
      ? 'running'
      : 'loading_model';
    const initialStage: OcrProgressStage = alreadyLoaded ? 'encoding' : 'idle';
    const initialPct = alreadyLoaded ? 12 : 2;

    progressStateRef.current = {
      phase: initialPhase,
      stage: initialStage,
      totalPages: pages.length,
      completedPages: 0,
      promptProcessed: 0,
      promptTotal: 0,
      tokensGenerated: 0,
      stageStartedAt: Date.now(),
      percent: initialPct,
    };
    setOcrPhase(initialPhase);
    setOcrStage(initialStage);
    setOcrPercent(initialPct);

    const ac = new AbortController();
    ocrAbortRef.current = ac;
    const collected: StoredPageResult[] = [];
    let totalLatencyMs = 0;

    try {
      await runtime.ensureLoaded(store, () => {
        progressStateRef.current.phase = 'loading_model';
        progressStateRef.current.stage = 'idle';
        progressStateRef.current.stageStartedAt = Date.now();
        setOcrPhase('loading_model');
        setOcrStage('idle');
        refreshOcrPercent();
      });

      progressStateRef.current.phase = 'running';
      progressStateRef.current.stage = 'encoding';
      progressStateRef.current.stageStartedAt = Date.now();
      setRuntimeKind(runtime.getRuntimeKind());
      setOcrPhase('running');
      setOcrStage('encoding');
      refreshOcrPercent();

      for (let i = 0; i < pages.length; i++) {
        if (ac.signal.aborted) break;
        const page = pages[i]!;
        setActivePageIdx(i);
        setRunningPageNum(page.pageNumber);
        setStreamingText('');
        progressStateRef.current.completedPages = i;
        progressStateRef.current.stage = 'encoding';
        progressStateRef.current.promptProcessed = 0;
        progressStateRef.current.promptTotal = 0;
        progressStateRef.current.tokensGenerated = 0;
        progressStateRef.current.stageStartedAt = Date.now();
        setOcrStage('encoding');
        refreshOcrPercent();

        const { rawText, latencyMs } = await runtime.extractPage({
          jpegBytes: page.jpegBytes,
          mode: targetMode,
          signal: ac.signal,
          onProgress: (upd) => {
            const st = progressStateRef.current;
            if (upd.stage === 'encoding') {
              if (st.stage !== 'encoding') {
                st.stage = 'encoding';
                st.stageStartedAt = Date.now();
                setOcrStage('encoding');
              }
              if (upd.promptTotal !== undefined) {
                st.promptTotal = upd.promptTotal;
              }
              if (upd.promptProcessed !== undefined) {
                st.promptProcessed = upd.promptProcessed;
              }
              refreshOcrPercent();
            } else if (upd.stage === 'generating') {
              if (st.stage !== 'generating') {
                st.stage = 'generating';
                st.stageStartedAt = Date.now();
                setOcrStage('generating');
              }
              st.tokensGenerated = upd.tokensGenerated ?? st.tokensGenerated;
              refreshOcrPercent();
            }
          },
          onToken: (text) => setStreamingText(text),
        });

        const parsedJson =
          targetMode === 'json'
            ? normalizeExtractedJson(extractJsonObject(rawText))
            : null;

        const pageRes: StoredPageResult = {
          pageNumber: page.pageNumber,
          mode: targetMode,
          rawText,
          parsedJson,
          latencyMs,
        };
        collected.push(pageRes);
        totalLatencyMs += latencyMs;

        progressStateRef.current.completedPages = i + 1;
        refreshOcrPercent();

        setLiveResultsByPage((prev) => ({
          ...prev,
          [page.pageNumber]: pageRes,
        }));
        setStreamingText('');
      }

      if (!ac.signal.aborted || collected.length > 0) {
        progressStateRef.current.phase = 'done';
        refreshOcrPercent();
        await library.saveDocumentResults(docId, {
          mode: targetMode,
          status: 'done',
          results: collected,
          latencyMs: totalLatencyMs,
        });
        setResultTab(targetMode === 'markdown' ? 'markdown' : 'summary');
        const firstDocType = normalizeAnalyticsDocType(
          collected[0]?.parsedJson?.doc_type,
        );
        analytics.track({
          event: 'ocr_completed',
          mode: targetMode,
          doc_type: firstDocType,
          runtime: runtime.getRuntimeKind(),
          duration_bucket: durationBucket(totalLatencyMs),
          path: canonicalPath,
          locale: copy.locale,
        });
      } else if (ac.signal.aborted) {
        analytics.track({
          event: 'ocr_failed',
          reason_code: 'aborted',
          path: canonicalPath,
          locale: copy.locale,
        });
      }
    } catch (err) {
      analytics.track({
        event: 'ocr_failed',
        reason_code: classifyOcrFailureReason(err, ac.signal.aborted),
        path: canonicalPath,
        locale: copy.locale,
      });
      if (!ac.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Local OCR failed';
        setOcrError(msg);
        await library.saveDocumentResults(docId, {
          mode: targetMode,
          status: 'error',
          results: collected,
          latencyMs: totalLatencyMs,
          errorMessage: msg,
        });
      }
    } finally {
      ocrAbortRef.current = null;
      progressStateRef.current.phase = 'idle';
      progressStateRef.current.stage = 'idle';
      progressStateRef.current.percent = 0;
      setOcrPhase('idle');
      setOcrStage('idle');
      setOcrPercent(0);
    }
  };

  const handleStopOcr = () => {
    ocrAbortRef.current?.abort();
  };

  const totalMiB = formatMiB(TOTAL_MODEL_BYTES);
  const storedBytes =
    progress?.receivedBytes ?? storageStatus?.storedBytes ?? 0;
  const storedMiB = formatMiB(storedBytes);
  const percent =
    progress?.percent ??
    (TOTAL_MODEL_BYTES > 0
      ? Math.min(100, (storedBytes / TOTAL_MODEL_BYTES) * 100)
      : 0);

  const isReady = Boolean(storageStatus?.ready);
  const hasPartial = Boolean(storageStatus?.partial) || downloadState === 'paused';
  const isDownloading =
    downloadState === 'downloading' || downloadState === 'verifying';

  const activePage = pages[activePageIdx] ?? null;
  const activeResult = activePage
    ? liveResultsByPage[activePage.pageNumber] ?? null
    : null;

  const activeVerification = useMemo(() => {
    if (!activeResult || activeResult.mode !== 'json') return null;
    return verifyAccountingJson(activeResult.parsedJson, copy.locale);
  }, [activeResult, copy.locale]);

  const jsonOutputText = useMemo(() => {
    if (!activeResult || activeResult.mode !== 'json') return '';
    if (activeResult.parsedJson) {
      return JSON.stringify(activeResult.parsedJson, null, 2);
    }
    return activeResult.rawText;
  }, [activeResult]);

  const markdownOutputText = useMemo(() => {
    if (!activeResult) return '';
    if (activeResult.mode === 'markdown') return activeResult.rawText;
    return renderSummaryMarkdown(activeResult.parsedJson, copy);
  }, [activeResult, copy]);

  const copyPayload =
    resultTab === 'markdown'
      ? markdownOutputText
      : jsonOutputText || markdownOutputText;

  const ocrStageLabel =
    ocrPhase === 'loading_model'
      ? copy.ocrStageLoading
      : ocrStage === 'generating'
        ? copy.ocrStageGenerating
        : copy.ocrStageEncoding;

  const scanStatusText =
    ocrPhase === 'idle'
      ? ''
      : copy.formatOcrProgress(
          ocrPercent,
          ocrStageLabel,
          ocrElapsedSec,
          runningPageNum,
          pages.length,
        );

  const viewerPages = useMemo(
    () =>
      pages.map((p) => ({
        pageNumber: p.pageNumber,
        imageUrl: p.previewUrl,
      })),
    [pages],
  );

  const showFloatingRunBar =
    Boolean(activeDoc) &&
    !addingNew &&
    pages.length > 0 &&
    activeDoc!.status === 'pending' &&
    ocrPhase === 'idle';
  const showFloatingRunningBar = Boolean(activeDoc) && ocrPhase !== 'idle';

  const trackResultCopied = (format: ResultFormat) => {
    analytics.track({
      event: 'result_copied',
      format,
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  const handleCopy = async () => {
    if (!copyPayload) return;
    try {
      await navigator.clipboard.writeText(copyPayload);
      setCopied(true);
      trackResultCopied(resultTab);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures.
    }
  };

  const handleDownloadResult = () => {
    if (!copyPayload || !activePage) return;
    const isMd = resultTab === 'markdown';
    const ext = isMd ? 'md' : 'json';
    const mime = isMd ? 'text/markdown' : 'application/json';
    const blob = new Blob([copyPayload], {
      type: `${mime};charset=utf-8`,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `beleg-ocr-page-${activePage.pageNumber}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    analytics.track({
      event: 'result_downloaded',
      format: resultTab,
      path: canonicalPath,
      locale: copy.locale,
    });
  };

  return (
    <>
      {!isReady ? (
        <section className="onboarding-stage" data-testid="onboarding-view">
          <div className="onboarding-card">
            <div className="kicker brand-case">
              <span className="kicker-sq" aria-hidden="true" />
              <span>{copy.ocrKicker}</span>
            </div>

            <h1 className="onboarding-title">{copy.ocrTitle}</h1>
            <p className="onboarding-promise">{copy.ocrPromise}</p>

            {storageError && (
              <div className="inline-error" role="alert">
                {storageError}
              </div>
            )}

            {isDownloading || downloadState === 'paused' ? (
              <div className="download-box" data-testid="download-progress">
                <div className="download-top">
                  <span className="download-file">
                    {downloadState === 'verifying' && progress
                      ? copy.verifyingFile(progress.fileName)
                      : downloadState === 'paused'
                        ? copy.pausedLabel(storedMiB, totalMiB)
                        : progress
                          ? copy.downloadingFile(
                              progress.fileIndex + 1,
                              progress.fileCount,
                              progress.fileName,
                            )
                          : copy.downloadBtn}
                  </span>
                  <span className="download-speed">
                    {downloadState === 'downloading' && progress
                      ? formatSpeedMBs(progress.speedBytesPerSec)
                      : ''}
                  </span>
                </div>

                <progress
                  className="progress-native"
                  max={100}
                  value={Math.round(percent)}
                  aria-label="Model download progress"
                />

                <div className="download-meta">
                  <span>{Math.round(percent)} %</span>
                  <span>
                    {storedMiB} / {totalMiB} MiB
                  </span>
                </div>

                <div className="download-controls">
                  {downloadState === 'downloading' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handlePause}
                    >
                      {copy.pauseBtn}
                    </button>
                  )}
                  {downloadState === 'paused' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void startOrResumeDownload()}
                    >
                      {copy.continueBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleCancelDownload()}
                  >
                    {copy.cancelBtn}
                  </button>
                </div>
              </div>
            ) : (
              <div className="onboarding-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!store}
                  onClick={() => {
                    if (hasPartial) {
                      void startOrResumeDownload();
                    } else {
                      setDownloadConfirmOpen(true);
                    }
                  }}
                >
                  {hasPartial
                    ? copy.resumeBtn(storedMiB, totalMiB)
                    : copy.downloadBtn}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={openDemoReport}
                >
                  {copy.viewDemoReport}
                </button>
                {hasPartial && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleCancelDownload()}
                  >
                    {copy.cancelBtn}
                  </button>
                )}
              </div>
            )}

            {isDownloading && (
              <div className="onboarding-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={openDemoReport}
                >
                  {copy.viewDemoReport}
                </button>
              </div>
            )}

            {downloadError && (
              <div className="inline-error" role="alert">
                {downloadError}
              </div>
            )}

            <p className="onboarding-footnote">
              {storageStatus?.backend === 'indexeddb'
                ? copy.storageMetaFallback
                : copy.storageMetaOpfs}
            </p>
          </div>
        </section>
      ) : (
        <section
          className={`workspace-stage${showFloatingRunBar || showFloatingRunningBar ? ' has-floating-bar' : ''}`}
          data-testid="workspace-view"
        >
          <div className="wrap-wide">
            <div className="device-bar">
              <div className="device-bar-left">
                <span className="status-dot" aria-hidden="true" />
                <span>{copy.readyStatus(totalMiB)}</span>
                <span className="runtime-badge" data-testid="runtime-badge">
                  {copy.runtimeLabels[runtimeKind]}
                </span>
              </div>

              <div className="device-bar-right">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={openDemoReport}
                >
                  {copy.demoReportLink}
                </button>

                {!confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn-danger-text btn-sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    {copy.deleteModelBtn}
                  </button>
                ) : (
                  <span className="confirm-inline">
                    <span>{copy.confirmDeleteText}</span>
                    <button
                      type="button"
                      className="btn btn-danger-text btn-sm"
                      onClick={() => void handleDeleteModel()}
                    >
                      {copy.confirmDeleteYes}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      {copy.confirmDeleteNo}
                    </button>
                  </span>
                )}
              </div>
            </div>

            {/* Compact local document switcher strip (only shown once >= 1 doc is stored) */}
            {docs.length > 0 && (
              <div className="doc-strip" data-testid="doc-library-strip">
                <div className="doc-strip-list">
                  <button
                    type="button"
                    className={`doc-new-btn${addingNew ? ' active' : ''}`}
                    disabled={ocrPhase !== 'idle'}
                    onClick={() => {
                      setAddingNew(true);
                      setConfirmClearDocs(false);
                    }}
                  >
                    {copy.newDocumentBtn}
                  </button>

                  {docs.map((doc) => {
                    const isSelected = !addingNew && activeDoc?.id === doc.id;
                    return (
                      <div
                        key={doc.id}
                        className={`doc-chip${isSelected ? ' active' : ''}`}
                      >
                        <button
                          type="button"
                          className="doc-chip-main"
                          disabled={ocrPhase !== 'idle'}
                          onClick={() => void handleSelectDoc(doc.id)}
                          aria-current={isSelected ? 'true' : undefined}
                        >
                          <span
                            className={`doc-chip-dot ${doc.status}`}
                            aria-hidden="true"
                          />
                          <span className="doc-chip-name">{doc.name}</span>
                          {doc.pageCount > 1 && (
                            <span className="doc-chip-pages">
                              {doc.pageCount}p
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="doc-chip-del"
                          disabled={ocrPhase !== 'idle'}
                          aria-label={copy.deleteDocAria(doc.name)}
                          onClick={() => void handleDeleteDoc(doc.id)}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="doc-strip-actions">
                  {!confirmClearDocs ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={ocrPhase !== 'idle'}
                      onClick={() => setConfirmClearDocs(true)}
                    >
                      {copy.clearAllDocsBtn}
                    </button>
                  ) : (
                    <span className="confirm-inline">
                      <span>{copy.confirmClearDocsText}</span>
                      <button
                        type="button"
                        className="btn btn-danger-text btn-sm"
                        onClick={() => void handleClearAllDocs()}
                      >
                        {copy.confirmDeleteYes}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setConfirmClearDocs(false)}
                      >
                        {copy.confirmDeleteNo}
                      </button>
                    </span>
                  )}
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              className="sr-only-input"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                void handleDocumentChosen(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={cameraInputRef}
              className="sr-only-input"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                void handleDocumentChosen(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {!activeDoc || addingNew ? (
              <div
                className={`upload-card${dragOver ? ' drag-over' : ''}`}
                data-testid="upload-dropzone"
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleDocumentChosen(e.dataTransfer.files?.[0]);
                }}
              >
                <div className="upload-title">{copy.dropTitle}</div>
                <div className="upload-sub">{copy.dropSub}</div>
                <div className="upload-btns">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {copy.chooseFileBtn}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    {copy.takePhotoBtn}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Compact workspace toolbar (shown once extracted or while running) */}
                {(activeDoc.status !== 'pending' || ocrPhase !== 'idle') && (
                  <div className="run-bar">
                    <div className="run-bar-group">
                      <div
                        className="mode-seg"
                        role="group"
                        aria-label="OCR output mode"
                      >
                        <button
                          type="button"
                          className={`mode-seg-btn${mode === 'json' ? ' active' : ''}`}
                          aria-pressed={mode === 'json'}
                          disabled={ocrPhase !== 'idle'}
                          onClick={() => handleChangeMode('json')}
                        >
                          {copy.modeJson}
                        </button>
                        <button
                          type="button"
                          className={`mode-seg-btn${mode === 'markdown' ? ' active' : ''}`}
                          aria-pressed={mode === 'markdown'}
                          disabled={ocrPhase !== 'idle'}
                          onClick={() => handleChangeMode('markdown')}
                        >
                          {copy.modeMarkdown}
                        </button>
                      </div>

                      {ocrPhase === 'idle' ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleRunOcr()}
                        >
                          {copy.rerunOcrBtn}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={handleStopOcr}
                        >
                          {copy.stopOcrBtn}
                        </button>
                      )}
                    </div>

                    <div className="run-bar-group">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={ocrPhase !== 'idle'}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {copy.changeFileBtn}
                      </button>
                    </div>
                  </div>
                )}

                {activeDoc.truncatedFromPages > 0 && (
                  <div className="status-strip">
                    {copy.pdfTruncatedNote(
                      activeDoc.pageCount,
                      activeDoc.truncatedFromPages,
                    )}
                  </div>
                )}

                {ocrPhase !== 'idle' && (
                  <div
                    className="ocr-progress-card"
                    data-testid="ocr-progress-card"
                    role="status"
                  >
                    <div className="ocr-progress-top">
                      <span className="ocr-progress-text">
                        <span className="scan-pill-dot" aria-hidden="true" />
                        <span>{scanStatusText}</span>
                      </span>
                      <span className="ocr-progress-model">
                        <span>{copy.modelSlugLabel}</span>
                        <span className="runtime-badge">
                          {copy.runtimeLabels[runtimeKind]}
                        </span>
                      </span>
                    </div>
                    <progress
                      className="progress-native ocr-progress-bar"
                      max={100}
                      value={ocrPercent}
                      aria-label={scanStatusText}
                    />
                    <p
                      className="ocr-running-oem-note"
                      data-testid="ocr-running-oem-note"
                    >
                      {copy.runningOemSpeedNote}{' '}
                      <a
                        className="ocr-running-oem-link"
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
                        {copy.runningOemSpeedLink} &rarr;
                      </a>
                    </p>
                  </div>
                )}

                <div className="split-grid">
                  <DocumentViewer
                    key={activeDoc.id}
                    title={activeDoc.name || copy.previewHeading}
                    pages={viewerPages}
                    activePageIdx={activePageIdx}
                    onSelectPage={setActivePageIdx}
                    copy={copy}
                    scanning={ocrPhase !== 'idle'}
                    scanStatusText={scanStatusText}
                  />

                  <div className="split-pane">
                    <div className="pane-head">
                      <div className="result-tabs" role="tablist">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={resultTab === 'summary'}
                          className={`result-tab${resultTab === 'summary' ? ' active' : ''}`}
                          onClick={() => setResultTab('summary')}
                        >
                          {copy.tabSummary}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={resultTab === 'json'}
                          className={`result-tab${resultTab === 'json' ? ' active' : ''}`}
                          onClick={() => setResultTab('json')}
                        >
                          {copy.tabJson}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={resultTab === 'markdown'}
                          className={`result-tab${resultTab === 'markdown' ? ' active' : ''}`}
                          onClick={() => setResultTab('markdown')}
                        >
                          {copy.tabMarkdown}
                        </button>
                      </div>

                      <div className="pane-tools">
                        {activeResult && (
                          <span className="mono-chip">
                            {(activeResult.latencyMs / 1000).toFixed(1)} s
                          </span>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!copyPayload}
                          onClick={() => void handleCopy()}
                        >
                          {copied ? copy.copiedBtn : copy.copyBtn}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!copyPayload}
                          onClick={handleDownloadResult}
                        >
                          {copy.downloadResultBtn}
                        </button>
                      </div>
                    </div>

                    <div className="output-scroll">
                      {ocrPhase !== 'idle' ? (
                        streamingText ? (
                          <pre className="code-block">{streamingText}</pre>
                        ) : (
                          <div className="scan-placeholder" role="status">
                            <span className="scan-spinner" aria-hidden="true" />
                            <p className="placeholder-text">{scanStatusText}</p>
                          </div>
                        )
                      ) : activeResult ? (
                        resultTab === 'summary' ? (
                          activeResult.mode === 'json' ? (
                            <ResultSummary
                              data={activeResult.parsedJson}
                              verification={activeVerification}
                              copy={copy}
                            />
                          ) : (
                            <div className="summary-root">
                              <p className="placeholder-text">
                                {copy.summaryLabels.noStructuredSummary}
                              </p>
                              <div className="summary-rerun-row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => void handleRunOcr('json')}
                                >
                                  {copy.modeJson}
                                </button>
                              </div>
                            </div>
                          )
                        ) : resultTab === 'json' ? (
                          activeResult.mode === 'json' &&
                          activeResult.parsedJson ? (
                            <JsonHighlighter text={jsonOutputText} />
                          ) : activeResult.mode === 'json' ? (
                            <pre className="code-block">
                              {activeResult.rawText}
                            </pre>
                          ) : (
                            <div className="summary-root">
                              <p className="placeholder-text">
                                {copy.summaryLabels.noStructuredSummary}
                              </p>
                              <div className="summary-rerun-row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => void handleRunOcr('json')}
                                >
                                  {copy.modeJson}
                                </button>
                              </div>
                            </div>
                          )
                        ) : (
                          <>
                            {activeResult.mode === 'markdown' && (
                              <div className="verify-box-inline">
                                <span className="verify-badge neutral">
                                  {copy.badgeMarkdown}
                                </span>
                              </div>
                            )}
                            <pre className="code-block">
                              {markdownOutputText}
                            </pre>
                          </>
                        )
                      ) : (
                        <p className="placeholder-text">
                          {copy.resultPlaceholder}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {ocrError && (
              <div className="inline-error" role="alert">
                {ocrError}
              </div>
            )}
          </div>

          {/* Prominent sticky/floating primary OCR CTA before OCR has run */}
          {showFloatingRunBar && (
            <div className="floating-ocr-bar" data-testid="floating-ocr-bar">
              <div className="wrap-wide floating-ocr-inner">
                <div className="floating-ocr-left">
                  <div
                    className="mode-seg"
                    role="group"
                    aria-label="OCR output mode"
                  >
                    <button
                      type="button"
                      className={`mode-seg-btn${mode === 'json' ? ' active' : ''}`}
                      aria-pressed={mode === 'json'}
                      onClick={() => handleChangeMode('json')}
                    >
                      {copy.modeJson}
                    </button>
                    <button
                      type="button"
                      className={`mode-seg-btn${mode === 'markdown' ? ' active' : ''}`}
                      aria-pressed={mode === 'markdown'}
                      onClick={() => handleChangeMode('markdown')}
                    >
                      {copy.modeMarkdown}
                    </button>
                  </div>
                  <span className="floating-ocr-hint">
                    {copy.readyToScanHint}
                  </span>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-run-hero"
                  onClick={() => void handleRunOcr()}
                >
                  <svg
                    className="btn-hero-icon"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M3 7V4a1 1 0 0 1 1-1h3M17 7V4a1 1 0 0 0-1-1h-3M3 13v3a1 1 0 0 0 1 1h3M17 13v3a1 1 0 0 1-1 1h-3M3 10h14" />
                  </svg>
                  <span>{copy.runOcrBtn}</span>
                </button>
              </div>
            </div>
          )}
          {/* Sticky floating progress bar while OCR is running */}
          {showFloatingRunningBar && (
            <div
              className="floating-ocr-bar floating-ocr-running"
              data-testid="floating-ocr-running-bar"
            >
              <div className="wrap-wide floating-running-inner">
                <div className="floating-running-progress">
                  <div className="ocr-progress-top">
                    <span className="ocr-progress-text">
                      <span className="scan-pill-dot" aria-hidden="true" />
                      <span>{scanStatusText}</span>
                    </span>
                  </div>
                  <progress
                    className="progress-native ocr-progress-bar"
                    max={100}
                    value={ocrPercent}
                    aria-label={scanStatusText}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleStopOcr}
                >
                  {copy.stopOcrBtn}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <DownloadDisclaimerModal
        open={downloadConfirmOpen}
        copy={copy}
        onCancel={() => setDownloadConfirmOpen(false)}
        onConfirm={() => {
          setDownloadConfirmOpen(false);
          void startOrResumeDownload();
        }}
        onOemClick={() =>
          analytics.track({
            event: 'outbound_click',
            target: 'oem-sdk',
            path: canonicalPath,
            locale: copy.locale,
          })
        }
      />

      <DemoReportModal
        open={demoModalOpen}
        copy={copy}
        onClose={() => setDemoModalOpen(false)}
        onCopyResult={trackResultCopied}
      />
    </>
  );
}
