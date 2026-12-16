/**
 * Reusable interactive document image viewer with crisp zoom controls
 * ('-', percentage badge, '+', 'Fit'/'Einpassen'), drag-to-pan when zoomed > 100%,
 * multi-page PDF switcher, and sleek OCR scan-line sweep overlay.
 */

import { useRef, useState } from 'react';
import type { AppCopy } from '../lib/i18n.ts';

export interface ViewerPage {
  pageNumber: number;
  imageUrl: string;
}

const ZOOM_STEPS = [75, 100, 125, 150, 175, 200, 250] as const;

interface DocumentViewerProps {
  title: string;
  pages: readonly ViewerPage[];
  activePageIdx: number;
  onSelectPage?: (idx: number) => void;
  copy: AppCopy;
  scanning?: boolean;
  scanStatusText?: string;
}

export function DocumentViewer({
  title,
  pages,
  activePageIdx,
  onSelectPage,
  copy,
  scanning = false,
  scanStatusText,
}: DocumentViewerProps) {
  const [fitMode, setFitMode] = useState(true);
  const [zoomIdx, setZoomIdx] = useState(1); // 100%
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const activePage = pages[activePageIdx] ?? pages[0] ?? null;
  const zoomPct = ZOOM_STEPS[zoomIdx] ?? 100;
  const canPan = !fitMode && zoomPct > 100;

  const zoomOut = () => {
    setFitMode(false);
    setZoomIdx((i) => Math.max(0, i - 1));
  };

  const zoomIn = () => {
    if (fitMode) {
      setFitMode(false);
      setZoomIdx(2); // jump cleanly from Fit -> 125%
      return;
    }
    setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
  };

  const resetFit = () => {
    setFitMode(true);
    setZoomIdx(1);
    if (stageRef.current) {
      stageRef.current.scrollLeft = 0;
      stageRef.current.scrollTop = 0;
    }
  };

  const toggleDoubleClickZoom = () => {
    if (fitMode) {
      setFitMode(false);
      setZoomIdx(3); // 150%
    } else {
      resetFit();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canPan || !stageRef.current || e.button !== 0) return;
    dragOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: stageRef.current.scrollLeft,
      scrollTop: stageRef.current.scrollTop,
    };
    setDragging(true);
    stageRef.current.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOriginRef.current || !stageRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    stageRef.current.scrollLeft = dragOriginRef.current.scrollLeft - dx;
    stageRef.current.scrollTop = dragOriginRef.current.scrollTop - dy;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    dragOriginRef.current = null;
    stageRef.current?.releasePointerCapture?.(e.pointerId);
  };

  return (
    <div className="split-pane split-pane-left" data-testid="document-viewer">
      <div className="pane-head">
        <span className="pane-label">{title}</span>
        <div className="pane-tools">
          {pages.length > 1 &&
            onSelectPage &&
            pages.map((p, idx) => (
              <button
                key={p.pageNumber}
                type="button"
                className={`v-btn${idx === activePageIdx ? ' active' : ''}`}
                onClick={() => onSelectPage(idx)}
              >
                {copy.pageLabel(p.pageNumber, pages.length)}
              </button>
            ))}

          <div className="zoom-controls" role="group" aria-label="Zoom">
            <button
              type="button"
              className="v-btn"
              onClick={zoomOut}
              disabled={!fitMode && zoomIdx === 0}
              aria-label={copy.zoomOutAria}
            >
              -
            </button>
            <span className="v-zoom-badge" data-testid="zoom-badge">
              {fitMode ? '100%' : `${zoomPct}%`}
            </span>
            <button
              type="button"
              className="v-btn"
              onClick={zoomIn}
              disabled={!fitMode && zoomIdx === ZOOM_STEPS.length - 1}
              aria-label={copy.zoomInAria}
            >
              +
            </button>
            <button
              type="button"
              className={`v-btn${fitMode ? ' active' : ''}`}
              onClick={resetFit}
            >
              {copy.zoomFit}
            </button>
          </div>
        </div>
      </div>

      <div
        ref={stageRef}
        className={`viewer-canvas${canPan ? ' can-pan' : ''}${dragging ? ' is-dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={toggleDoubleClickZoom}
      >
        {activePage && (
          <div
            className={
              fitMode
                ? 'viewer-img-wrap'
                : `viewer-img-wrap zoomed zoom-${zoomPct}`
            }
          >
            {activePage.imageUrl ? (
              <img
                className="viewer-img"
                src={activePage.imageUrl}
                alt={copy.pageLabel(activePage.pageNumber, pages.length)}
                draggable={false}
              />
            ) : null}
            {scanning && (
              <div
                className="scan-overlay"
                data-testid="ocr-scan-overlay"
                aria-hidden="true"
              >
                <div className="scan-beam" />
              </div>
            )}
          </div>
        )}
      </div>

      {(scanning && scanStatusText) || canPan ? (
        <div className="viewer-foot">
          {scanning && scanStatusText ? (
            <span className="scan-pill" role="status">
              <span className="scan-pill-dot" aria-hidden="true" />
              <span>{scanStatusText}</span>
            </span>
          ) : (
            <span className="viewer-pan-hint">{copy.panHint}</span>
          )}
        </div>
      ) : null}
    </div>
  );
}
