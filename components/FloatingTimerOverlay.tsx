'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  GripHorizontal,
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  X,
  PictureInPicture2,
  Move,
} from 'lucide-react';
import { useMeeting } from './MeetingProvider';
import { SECTION_ACCENTS, SECTION_LABELS } from '@/lib/meeting-templates';
import {
  formatCountdown,
  formatElapsedForward,
  getSemaphoreStatus,
} from '@/lib/timer-utils';
import { useIsMobile } from '@/hooks/use-mobile';

interface DocumentPictureInPictureApi {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}

interface CaptureStreamVideoElement extends HTMLVideoElement {
  captureStream?: (frameRate?: number) => MediaStream;
}

interface CaptureStreamCanvasElement extends HTMLCanvasElement {
  captureStream(frameRate?: number): MediaStream;
}

const DESKTOP_MARGIN = 12;
const MOBILE_MARGIN = 8;

function getDocumentPipApi(): DocumentPictureInPictureApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window as unknown as {
      documentPictureInPicture?: DocumentPictureInPictureApi;
    }
  ).documentPictureInPicture;
}

export default function FloatingTimerOverlay() {
  const {
    hydrated,
    meetings,
    settings,
    timer,
    visibleParts,
    currentPart,
    startWholeMeeting,
    startTargetPart,
    pauseCurrentPart,
    resumeCurrentPart,
    nextPartAndStart,
    resetMeetingTimers,
    setPresidentFloatingTimerEnabled,
  } = useMeeting();

  const isMobile = useIsMobile();
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null
  );
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [pipTarget, setPipTarget] = useState<{
    win: Window;
    container: HTMLElement;
  } | null>(null);
  const [videoPipActive, setVideoPipActive] = useState(false);
  const [overlayNotice, setOverlayNotice] = useState<string | null>(null);

  const hiddenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasDrawIntervalRef = useRef<number | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const activeMeeting = meetings.midweek;
  const isEnabled = hydrated && settings.autoTimeChairmanParts;

  const timedParts = useMemo(
    () => visibleParts.filter((p) => !p.isInfoOnly),
    [visibleParts]
  );

  const activeTimedIndex = useMemo(() => {
    if (!currentPart) return -1;
    return timedParts.findIndex((p) => p.id === currentPart.id);
  }, [currentPart, timedParts]);

  const hasTimedParts = timedParts.length > 0 && !activeMeeting.noTimedParts;
  const hasNextTimedPart =
    activeTimedIndex >= 0 && activeTimedIndex < timedParts.length - 1;

  const partRemaining = currentPart
    ? currentPart.durationSeconds - currentPart.actualSeconds
    : 0;

  const semaphore = currentPart
    ? getSemaphoreStatus(partRemaining, settings.warningThresholdSeconds)
    : 'green';

  const countdownColorClass =
    semaphore === 'red'
      ? 'text-rose-400 animate-overtime-subtle'
      : semaphore === 'amber'
        ? 'text-amber-400'
        : 'text-[#5EC498]';

  const getSafeInsets = useCallback(() => {
    if (typeof window === 'undefined') {
      return { top: 0, bottom: 0, left: 0, right: 0 };
    }
    const header = document.querySelector('header');
    const headerStyle = header ? window.getComputedStyle(header) : null;
    const top = headerStyle ? parseFloat(headerStyle.paddingTop) || 0 : 0;
    const leftFromHeader = headerStyle
      ? parseFloat(headerStyle.paddingLeft) || 0
      : 0;
    const rightFromHeader = headerStyle
      ? parseFloat(headerStyle.paddingRight) || 0
      : 0;
    const rootStyle = window.getComputedStyle(document.documentElement);
    const bottom = parseFloat(rootStyle.getPropertyValue('--safe-bottom')) || 0;
    const left =
      leftFromHeader || parseFloat(rootStyle.getPropertyValue('--safe-left')) || 0;
    const right =
      rightFromHeader ||
      parseFloat(rootStyle.getPropertyValue('--safe-right')) ||
      0;
    return { top, bottom, left, right };
  }, []);

  const clampPosition = useCallback(
    (rawX: number, rawY: number) => {
      if (typeof window === 'undefined') return { x: rawX, y: rawY };
      const margin = isMobile ? MOBILE_MARGIN : DESKTOP_MARGIN;
      const safe = getSafeInsets();
      const el = overlayRef.current;
      const cardWidth =
        el?.offsetWidth ||
        (isMobile ? Math.min(328, Math.floor(window.innerWidth * 0.9)) : 336);
      const cardHeight = el?.offsetHeight || 226;

      const minX = margin + safe.left;
      const minY = margin + safe.top;
      const maxX = Math.max(
        minX,
        window.innerWidth - cardWidth - margin - safe.right
      );
      const maxY = Math.max(
        minY,
        window.innerHeight - cardHeight - margin - safe.bottom
      );

      return {
        x: Math.min(Math.max(minX, rawX), maxX),
        y: Math.min(Math.max(minY, rawY), maxY),
      };
    },
    [isMobile, getSafeInsets]
  );

  // Initialize and keep position within viewport bounds when toggled or resized
  useEffect(() => {
    if (!isEnabled || typeof window === 'undefined') return;

    const frameId = window.requestAnimationFrame(() => {
      const margin = isMobile ? MOBILE_MARGIN : DESKTOP_MARGIN;
      const safe = getSafeInsets();
      const el = overlayRef.current;
      const cardWidth =
        el?.offsetWidth ||
        (isMobile ? Math.min(328, Math.floor(window.innerWidth * 0.9)) : 336);
      const cardHeight = el?.offsetHeight || 226;

      setPosition((prev) => {
        if (!prev) {
          const defaultX = isMobile
            ? Math.max(margin + safe.left, Math.round((window.innerWidth - cardWidth) / 2))
            : Math.max(margin + safe.left, window.innerWidth - cardWidth - 20 - safe.right);
          const defaultY = isMobile
            ? safe.top + 14
            : Math.max(margin + safe.top, window.innerHeight - cardHeight - 92 - safe.bottom);
          return clampPosition(defaultX, defaultY);
        }
        return clampPosition(prev.x, prev.y);
      });
    });

    let orientationTimeout: number | null = null;
    const handleResize = () => {
      setPosition((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    };
    const handleOrientationChange = () => {
      handleResize();
      if (orientationTimeout !== null) {
        window.clearTimeout(orientationTimeout);
      }
      orientationTimeout = window.setTimeout(handleResize, 150);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientationChange);
    return () => {
      window.cancelAnimationFrame(frameId);
      if (orientationTimeout !== null) {
        window.clearTimeout(orientationTimeout);
      }
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, [isEnabled, isMobile, clampPosition, getSafeInsets]);

  const stopVideoPipResources = useCallback(() => {
    if (canvasDrawIntervalRef.current !== null) {
      window.clearInterval(canvasDrawIntervalRef.current);
      canvasDrawIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (hiddenVideoRef.current) {
      hiddenVideoRef.current.srcObject = null;
    }
    setVideoPipActive(false);
  }, []);

  const closeAllExternalPip = useCallback(() => {
    try {
      const docPip = getDocumentPipApi();
      if (docPip?.window && !docPip.window.closed) {
        docPip.window.close();
      }
      if (pipTarget?.win && !pipTarget.win.closed) {
        pipTarget.win.close();
      }
    } catch {
      // Ignore cross-window close errors
    }
    setPipTarget(null);

    try {
      if (
        typeof document !== 'undefined' &&
        document.pictureInPictureElement
      ) {
        void document.exitPictureInPicture().catch(() => {});
      }
    } catch {
      // Ignore PiP exit errors
    }
    stopVideoPipResources();
  }, [pipTarget, stopVideoPipResources]);

  // Close external PiP immediately if toggle is switched off
  useEffect(() => {
    if (!isEnabled) {
      const timerId = window.setTimeout(() => {
        closeAllExternalPip();
        setPosition(null);
        setOverlayNotice(null);
      }, 0);
      return () => window.clearTimeout(timerId);
    }
  }, [isEnabled, closeAllExternalPip]);

  // Clean up external PiP on unmount
  useEffect(() => {
    return () => {
      closeAllExternalPip();
    };
  }, [closeAllExternalPip]);

  // Listen for user closing the Video Picture-in-Picture window
  useEffect(() => {
    const videoEl = hiddenVideoRef.current;
    if (!videoEl) return;
    const handleLeavePip = () => {
      stopVideoPipResources();
    };
    videoEl.addEventListener('leavepictureinpicture', handleLeavePip);
    return () => {
      videoEl.removeEventListener('leavepictureinpicture', handleLeavePip);
    };
  }, [isEnabled, stopVideoPipResources]);

  const drawCanvasFrame = useCallback(() => {
    const canvas = hiddenCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = '#18171C';
    ctx.fillRect(0, 0, width, height);

    // Top accent line
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#2756CA');
    grad.addColorStop(0.5, '#765528');
    grad.addColorStop(1, '#244437');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, 6);

    // Header label
    ctx.fillStyle = 'rgba(244, 244, 246, 0.65)';
    ctx.font = '600 22px system-ui, sans-serif';
    const sectionText = currentPart
      ? SECTION_LABELS[currentPart.section].toUpperCase()
      : 'REUNIÃO';
    const stepText =
      activeTimedIndex >= 0
        ? ` • PARTE ${activeTimedIndex + 1}/${timedParts.length}`
        : '';
    ctx.fillText(`${sectionText}${stepText}`.slice(0, 44), 32, 48);

    // Part title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 26px system-ui, sans-serif';
    const titleLabel = currentPart
      ? `${currentPart.partNumber !== undefined ? `${currentPart.partNumber}. ` : ''}${currentPart.title}`
      : 'Nenhuma parte ativa';
    ctx.fillText(titleLabel.slice(0, 40), 32, 92);

    if (currentPart?.assignee) {
      ctx.fillStyle = 'rgba(244, 244, 246, 0.72)';
      ctx.font = '500 20px system-ui, sans-serif';
      ctx.fillText(
        (currentPart.assistant
          ? `${currentPart.assignee} / ${currentPart.assistant}`
          : currentPart.assignee
        ).slice(0, 46),
        32,
        126
      );
    }

    // Main countdown
    const statusColor =
      semaphore === 'red'
        ? '#FB7185'
        : semaphore === 'amber'
          ? '#FBBF24'
          : '#5EC498';
    ctx.fillStyle = statusColor;
    ctx.font = '700 84px ui-monospace, monospace';
    ctx.fillText(formatCountdown(partRemaining), 32, 232);

    // Sub timers
    ctx.fillStyle = 'rgba(244, 244, 246, 0.7)';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText('Decorrido', 32, 290);
    ctx.fillText('Total Reunião', 240, 290);

    ctx.fillStyle = '#F4F4F6';
    ctx.font = '700 32px ui-monospace, monospace';
    ctx.fillText(
      formatElapsedForward(currentPart?.actualSeconds ?? 0),
      32,
      328
    );
    ctx.fillText(
      formatElapsedForward(timer.meetingElapsedSeconds, true),
      240,
      328
    );
  }, [
    currentPart,
    activeTimedIndex,
    timedParts.length,
    semaphore,
    partRemaining,
    timer.meetingElapsedSeconds,
  ]);

  // Keep canvas live-updated while Video PiP is active
  useEffect(() => {
    if (!videoPipActive) return;
    drawCanvasFrame();
    const id = window.setInterval(drawCanvasFrame, 250);
    canvasDrawIntervalRef.current = id;
    return () => {
      window.clearInterval(id);
      if (canvasDrawIntervalRef.current === id) {
        canvasDrawIntervalRef.current = null;
      }
    };
  }, [videoPipActive, drawCanvasFrame]);

  // Register MediaSession controls while Video PiP is active
  useEffect(() => {
    if (!videoPipActive || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({
      title: currentPart?.title ?? 'G.M Works Pro',
      artist: currentPart?.assignee ?? 'Presidente',
      album: currentPart ? SECTION_LABELS[currentPart.section] : 'Reunião',
    });

    try {
      ms.setActionHandler('play', () => {
        if (timer.phase === 'idle') {
          startWholeMeeting();
        } else if (timer.phase === 'meeting_started') {
          startTargetPart();
        } else if (timer.phase === 'part_paused') {
          resumeCurrentPart();
        }
      });
      ms.setActionHandler('pause', () => {
        if (timer.phase === 'part_running') {
          pauseCurrentPart();
        }
      });
      ms.setActionHandler('nexttrack', () => {
        if (hasNextTimedPart) {
          nextPartAndStart();
        }
      });
    } catch {
      // Some browsers restrict specific MediaSession handlers
    }

    return () => {
      try {
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('nexttrack', null);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [
    videoPipActive,
    currentPart,
    timer.phase,
    hasNextTimedPart,
    startWholeMeeting,
    startTargetPart,
    resumeCurrentPart,
    pauseCurrentPart,
    nextPartAndStart,
  ]);

  const handleToggleExternalPip = async () => {
    setOverlayNotice(null);

    if (pipTarget || videoPipActive) {
      closeAllExternalPip();
      return;
    }

    // 1. Prefer Document Picture-in-Picture (interactive OS Always-on-Top window)
    const docPip = getDocumentPipApi();
    if (docPip) {
      try {
        const pipWin = await docPip.requestWindow({
          width: 344,
          height: 256,
        });

        // Copy styles into the Document PiP window
        for (const styleSheet of Array.from(document.styleSheets)) {
          try {
            const rules = Array.from(styleSheet.cssRules)
              .map((r) => r.cssText)
              .join('\n');
            if (rules) {
              const styleEl = pipWin.document.createElement('style');
              styleEl.textContent = rules;
              pipWin.document.head.appendChild(styleEl);
            }
          } catch {
            if (styleSheet.href) {
              const linkEl = pipWin.document.createElement('link');
              linkEl.rel = 'stylesheet';
              linkEl.href = styleSheet.href;
              pipWin.document.head.appendChild(linkEl);
            }
          }
        }

        pipWin.document.title = 'G.M Works Pro — Cronômetro';
        pipWin.document.documentElement.className =
          document.documentElement.className;
        pipWin.document.body.className =
          'bg-[#111015] text-[#F4F4F6] m-0 p-2.5 overflow-hidden select-none';

        const container = pipWin.document.createElement('div');
        container.id = 'gm-pip-root';
        pipWin.document.body.appendChild(container);

        pipWin.addEventListener('pagehide', () => {
          setPipTarget(null);
        });

        setPipTarget({ win: pipWin, container });
        return;
      } catch {
        // Fallback to Canvas Video PiP if Document PiP is unavailable or blocked
      }
    }

    // 2. Fallback: Canvas + Video Picture-in-Picture (supported on Android Chrome & Safari/Desktop)
    const videoEl = hiddenVideoRef.current as CaptureStreamVideoElement | null;
    const canvasEl =
      hiddenCanvasRef.current as CaptureStreamCanvasElement | null;
    if (
      videoEl &&
      canvasEl &&
      typeof document !== 'undefined' &&
      document.pictureInPictureEnabled &&
      typeof videoEl.requestPictureInPicture === 'function' &&
      typeof canvasEl.captureStream === 'function'
    ) {
      try {
        drawCanvasFrame();
        const stream = canvasEl.captureStream(4);
        mediaStreamRef.current = stream;
        videoEl.srcObject = stream;
        await videoEl.play();
        await videoEl.requestPictureInPicture();
        setVideoPipActive(true);
        return;
      } catch {
        stopVideoPipResources();
      }
    }

    setOverlayNotice(
      'Sobreposição externa requer Picture-in-Picture ativo ou app Android nativo (SYSTEM_ALERT_WINDOW). Janela flutuante ativa no app.'
    );
  };

  const handleCloseAndDeactivate = () => {
    closeAllExternalPip();
    setPresidentFloatingTimerEnabled(false);
  };

  // Drag handlers (Tablet full 2D drag + Smartphone bounded drag)
  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!position) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: position.x,
      originY: position.y,
    };
    setIsDragging(true);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    setPosition(clampPosition(drag.originX + dx, drag.originY + dy));
  };

  const handleDragPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handlePrimaryTimerAction = () => {
    if (!hasTimedParts) return;
    if (timer.phase === 'idle') {
      startWholeMeeting();
    } else if (timer.phase === 'meeting_started') {
      startTargetPart();
    } else if (timer.phase === 'part_running') {
      pauseCurrentPart();
    } else {
      resumeCurrentPart();
    }
  };

  if (!isEnabled) {
    return null;
  }

  const renderCardContent = (inPipWindow: boolean) => {
    const primaryLabel =
      timer.phase === 'idle'
        ? 'Começar'
        : timer.phase === 'meeting_started'
          ? 'Iniciar'
          : timer.phase === 'part_running'
            ? 'Pausar'
            : 'Retomar';

    return (
      <div className="rounded-2xl bg-[#18171C]/[0.97] text-[#F4F4F6] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-md overflow-hidden select-none">
        {/* Top accent line */}
        <div className="h-[3px] w-full bg-gradient-to-r from-[#2756CA] via-[#765528] to-[#244437]" />

        {/* Header / Drag Handle */}
        <div
          onPointerDown={inPipWindow ? undefined : handleDragPointerDown}
          onPointerMove={inPipWindow ? undefined : handleDragPointerMove}
          onPointerUp={inPipWindow ? undefined : handleDragPointerEnd}
          onPointerCancel={inPipWindow ? undefined : handleDragPointerEnd}
          className={`px-3 py-2 bg-white/[0.04] border-b border-white/[0.08] flex items-center justify-between gap-2 ${
            inPipWindow
              ? ''
              : 'touch-none cursor-grab active:cursor-grabbing'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!inPipWindow && (
              <GripHorizontal className="w-4 h-4 text-[#F4F4F6]/50 shrink-0" />
            )}
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                timer.phase === 'part_running'
                  ? 'bg-[#5EC498] animate-pulse'
                  : timer.phase === 'part_paused'
                    ? 'bg-amber-400'
                    : timer.phase === 'meeting_started'
                      ? 'bg-[#7AA2FF]'
                      : 'bg-white/35'
              }`}
            />
            <span className="text-[11px] font-semibold tracking-wide uppercase text-[#F4F4F6]/80 truncate">
              Cronômetro Flutuante
            </span>
            {!inPipWindow && !isMobile && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-[#F4F4F6]/45 shrink-0">
                <Move className="w-3 h-3" />
                <span>Arraste</span>
              </span>
            )}
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {!inPipWindow && (
              <button
                type="button"
                onClick={handleToggleExternalPip}
                title="Fixar sobre outros aplicativos (Picture-in-Picture)"
                aria-label="Fixar sobre outros aplicativos"
                className={`min-h-[44px] min-w-[44px] px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                  pipTarget || videoPipActive
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#F4F4F6]/70 hover:text-white hover:bg-white/[0.1]'
                }`}
              >
                <PictureInPicture2 className="w-4 h-4 shrink-0" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCloseAndDeactivate}
              title="Desativar janela flutuante e parar cronômetro"
              aria-label="Fechar e desativar"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#F4F4F6]/70 hover:text-white hover:bg-rose-500/25 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Stage Indicator + Real-Time Timer + Controls */}
        <div className="p-3 sm:p-3.5 space-y-3">
          {/* Indicador de Etapa / Parte */}
          {hasTimedParts && currentPart ? (
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span
                  className={`font-semibold uppercase tracking-wider truncate ${SECTION_ACCENTS[currentPart.section]}`}
                >
                  {SECTION_LABELS[currentPart.section]}
                </span>
                {activeTimedIndex >= 0 && (
                  <span className="font-mono tabular-nums text-[#F4F4F6]/60 shrink-0">
                    Parte {activeTimedIndex + 1}/{timedParts.length}
                  </span>
                )}
              </div>
              <p className="font-display text-sm font-semibold text-white leading-snug line-clamp-2 break-words">
                {currentPart.partNumber !== undefined && (
                  <span className="text-[#7AA2FF] mr-1">
                    {currentPart.partNumber}.
                  </span>
                )}
                {currentPart.title}
              </p>
              {currentPart.assignee && (
                <p className="text-xs text-[#F4F4F6]/65 truncate">
                  {currentPart.assistant
                    ? `${currentPart.assignee} / ${currentPart.assistant}`
                    : currentPart.assignee}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#F4F4F6]/70">
              {activeMeeting.noTimedParts
                ? activeMeeting.specialEventLabel ||
                  'Semana sem partes cronometradas'
                : 'Nenhuma parte carregada para cronometrar.'}
            </p>
          )}

          {/* Display Numérico em Tempo Real */}
          <div className="flex items-end justify-between gap-3 px-3 py-2 rounded-xl bg-[#111015] border border-white/[0.08]">
            <div className="min-w-0">
              <span className="block text-[10px] uppercase tracking-wider text-[#F4F4F6]/50">
                Restante
              </span>
              <span
                className={`font-display font-bold tabular-nums text-2xl sm:text-[28px] leading-tight ${countdownColorClass}`}
              >
                {formatCountdown(partRemaining)}
              </span>
            </div>

            <div className="flex items-center gap-3 text-right shrink-0">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F4F6]/50">
                  Parte
                </span>
                <span className="font-display font-semibold tabular-nums text-sm text-[#F4F4F6]">
                  {formatElapsedForward(currentPart?.actualSeconds ?? 0)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F4F6]/50">
                  Total
                </span>
                <span className="font-display font-semibold tabular-nums text-sm text-[#5EC498]">
                  {formatElapsedForward(timer.meetingElapsedSeconds, true)}
                </span>
              </div>
            </div>
          </div>

          {/* Botões de Controle Funcionais */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!hasTimedParts}
              onClick={handlePrimaryTimerAction}
              className={`min-h-[44px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                timer.phase === 'part_running'
                  ? 'bg-[#765528] hover:bg-[#614520] text-white'
                  : timer.phase === 'idle'
                    ? 'bg-[#2756CA] hover:bg-[#1E46AD] text-white'
                    : 'bg-[#244437] hover:bg-[#1D372C] text-white'
              }`}
            >
              {timer.phase === 'part_running' ? (
                <Pause className="w-3.5 h-3.5 fill-current shrink-0" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              )}
              <span className="truncate">{primaryLabel}</span>
            </button>

            <button
              type="button"
              disabled={
                !hasTimedParts ||
                !hasNextTimedPart ||
                timer.phase === 'idle' ||
                timer.phase === 'meeting_started'
              }
              onClick={nextPartAndStart}
              className="min-h-[44px] px-2.5 rounded-xl bg-[#2756CA]/25 hover:bg-[#2756CA]/40 disabled:opacity-35 text-[#7AA2FF] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Próximo</span>
            </button>

            <button
              type="button"
              disabled={!hasTimedParts}
              onClick={() => resetMeetingTimers('midweek')}
              className="min-h-[44px] px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-[#F4F4F6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#D4A359] shrink-0" />
              <span className="truncate">Reset</span>
            </button>
          </div>

          {overlayNotice && !inPipWindow && (
            <p className="text-[11px] leading-snug text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
              {overlayNotice}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Hidden Canvas & Video elements used for OS-level Canvas Picture-in-Picture fallback */}
      <canvas
        ref={hiddenCanvasRef}
        width={640}
        height={360}
        className="hidden"
        aria-hidden="true"
      />
      <video
        ref={hiddenVideoRef}
        muted
        playsInline
        className="hidden"
        aria-hidden="true"
      />

      {/* In-app draggable Floating Window Overlay */}
      {!pipTarget && (
        <div
          ref={overlayRef}
          style={{
            transform: position
              ? `translate3d(${position.x}px, ${position.y}px, 0)`
              : 'translate3d(12px, 14px, 0)',
          }}
          className={`fixed left-0 top-0 z-50 ${
            isMobile
              ? 'w-[min(328px,90vw)]'
              : 'w-[336px]'
          } ${isDragging ? '' : 'transition-transform duration-150 ease-out'}`}
        >
          {renderCardContent(false)}
        </div>
      )}

      {/* Document Picture-in-Picture OS Always-on-Top Portal */}
      {pipTarget &&
        createPortal(renderCardContent(true), pipTarget.container)}
    </>
  );
}
