import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { SoundEngine } from './audio';
import {
  ClearModal,
  DetectorStrip,
  HeaderBar,
  HintDrawer,
  MobileActionBar,
  PaletteBar,
  PhaseCycleRing,
  StageSelectModal,
  ToastBanner,
  type ToastMessage,
  type ToastTone,
} from './components';
import {
  solveBoard,
  TICK_DURATION,
  type Coord,
  type PlacedPiece,
  type SolveResult,
} from './engine';
import {
  TunnelSplitRenderer,
  type DragPreview,
  type HoverPreview,
  type RenderState,
} from './renderer';
import {
  getStageById,
  STAGES,
  type InventoryKind,
  type StageDefinition,
} from './stages';
import {
  canPlaceAt,
  canRedo,
  canUndo,
  createHistory,
  defaultPieceKindForTool,
  getRemainingInventory,
  INVENTORY_ORDER,
  isRotatablePiece,
  isStageUnlocked,
  loadPersistedState,
  parseQueryFlags,
  pushHistory,
  recordStageClear,
  redoHistory,
  resetBoardHistory,
  rotatePieceKind,
  savePersistedState,
  undoHistory,
  type HistoryState,
  type PersistedState,
} from './state';

type PlaybackState = 'idle' | 'running' | 'completed';

interface ActiveDrag {
  readonly pointerId: number;
  readonly from: Coord;
  readonly piece: PlacedPiece;
  readonly startClientX: number;
  readonly startClientY: number;
  isDragging: boolean;
}

function getFirstAvailableTool(stage: StageDefinition): InventoryKind | null {
  for (const kind of INVENTORY_ORDER) {
    if ((stage.inventory[kind] ?? 0) > 0) {
      return kind;
    }
  }
  return null;
}

function computeLiveIntensities(
  result: SolveResult,
  upToTick: number,
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const det of Object.values(result.detectors)) {
    let sum = 0;
    for (const hit of det.hits) {
      if (hit.tick <= upToTick) {
        sum += hit.intensity;
      }
    }
    map[det.id] = sum;
  }
  return map;
}

function computeDetectorProgress(
  result: SolveResult,
  liveIntensities: Readonly<Record<string, number>>,
): number {
  const dets = Object.values(result.detectors);
  if (dets.length === 0) {
    return 0;
  }
  let acc = 0;
  for (const det of dets) {
    const val = liveIntensities[det.id] ?? 0;
    if (det.kind === 'detector') {
      acc += Math.min(1, det.threshold > 0 ? val / det.threshold : 1);
    } else {
      acc += val <= det.threshold ? 1 : 0;
    }
  }
  return acc / dets.length;
}

export function App() {
  const queryFlags = useMemo(
    () =>
      parseQueryFlags(
        typeof window !== 'undefined' ? window.location.search : '',
      ),
    [],
  );

  const [persistedState, setPersistedState] = useState<PersistedState>(() =>
    loadPersistedState(),
  );
  const [currentStageId, setCurrentStageId] = useState<string>(
    STAGES[0]?.id ?? '01',
  );
  const stage: StageDefinition = useMemo(
    () => getStageById(currentStageId) ?? STAGES[0]!,
    [currentStageId],
  );

  const [history, setHistory] = useState<HistoryState<readonly PlacedPiece[]>>(
    () => createHistory<readonly PlacedPiece[]>([]),
  );
  const placedPieces = history.present;

  const [selectedTool, setSelectedTool] = useState<InventoryKind | null>(() =>
    getFirstAvailableTool(STAGES[0]!),
  );
  const [selectedCell, setSelectedCell] = useState<Coord | null>(null);
  const [phaseView, setPhaseView] = useState<boolean>(
    () => persistedState.prefs.phaseView,
  );
  const [userMuted, setUserMuted] = useState<boolean>(
    () => persistedState.prefs.muted,
  );
  const [hintOpen, setHintOpen] = useState<boolean>(false);
  const [stageModalOpen, setStageModalOpen] = useState<boolean>(false);
  const [clearModalOpen, setClearModalOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isDraggingUI, setIsDraggingUI] = useState<boolean>(false);

  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [solveResult, setSolveResult] = useState<SolveResult | null>(null);
  const [liveIntensities, setLiveIntensities] = useState<
    Readonly<Record<string, number>> | undefined
  >(undefined);
  const [currentTick, setCurrentTick] = useState<number | undefined>(undefined);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  // Refs for 60fps renderer loop, audio engine, and pointer dragging
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardFrameRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<TunnelSplitRenderer | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef<number>(1);

  const playheadTickRef = useRef<number>(0);
  const lastAudioTickRef = useRef<number>(-1);
  const lastFrameTimeRef = useRef<number | null>(null);
  const hoverPreviewRef = useRef<HoverPreview | null>(null);
  const dragPreviewRef = useRef<DragPreview | null>(null);
  const activeDragRef = useRef<ActiveDrag | null>(null);

  // Keep latest state in a ref so the RAF loop never needs teardown on every state update
  const latestRef = useRef({
    stage,
    placedPieces,
    solveResult,
    playbackState,
    phaseView,
    selectedCell,
    reducedMotion,
    persistedState,
    clearModalOpen,
  });
  latestRef.current = {
    stage,
    placedPieces,
    solveResult,
    playbackState,
    phaseView,
    selectedCell,
    reducedMotion,
    persistedState,
    clearModalOpen,
  };

  // Initialize SoundEngine once
  if (soundRef.current === null) {
    soundRef.current = new SoundEngine({
      forceMuted: queryFlags.mute,
      initialMuted: persistedState.prefs.muted,
    });
  }

  useEffect(() => {
    const engine = soundRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  // Track prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const showToast = useCallback((text: string, tone: ToastTone = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = toastSeqRef.current++;
    setToast({ id, text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const remainingInventory = useMemo(
    () => getRemainingInventory(stage, placedPieces),
    [stage, placedPieces],
  );

  const selectedPiece: PlacedPiece | null = useMemo(() => {
    if (!selectedCell) {
      return null;
    }
    const placed = placedPieces.find(
      (p) => p.x === selectedCell.x && p.y === selectedCell.y,
    );
    if (placed) {
      return placed;
    }
    const fixed = (stage.board.fixedPieces ?? []).find(
      (p) => p.x === selectedCell.x && p.y === selectedCell.y,
    );
    return fixed ? { ...fixed, fixed: true } : null;
  }, [placedPieces, selectedCell, stage.board.fixedPieces]);

  const stopSimulation = useCallback(() => {
    setPlaybackState('idle');
    setSolveResult(null);
    setLiveIntensities(undefined);
    setCurrentTick(undefined);
    setClearModalOpen(false);
    playheadTickRef.current = 0;
    lastAudioTickRef.current = -1;
    latestRef.current = {
      ...latestRef.current,
      playbackState: 'idle',
      solveResult: null,
      clearModalOpen: false,
    };
    rendererRef.current?.resetEffects();
    soundRef.current?.stopAmbient();
  }, []);

  const launchSimulation = useCallback(() => {
    const sound = soundRef.current;
    sound?.unlock();
    sound?.playLaunch();

    const result = solveBoard(stage.board, placedPieces);
    setSolveResult(result);
    setPlaybackState('running');
    setClearModalOpen(false);
    setLiveIntensities(computeLiveIntensities(result, 0));
    setCurrentTick(0);
    playheadTickRef.current = 0;
    lastAudioTickRef.current = -1;
    latestRef.current = {
      ...latestRef.current,
      playbackState: 'running',
      solveResult: result,
      clearModalOpen: false,
    };
    rendererRef.current?.resetEffects();
  }, [placedPieces, stage.board]);

  const recalculateLiveSimulation = useCallback(
    (nextPieces: readonly PlacedPiece[]): boolean => {
      const cur = latestRef.current;
      const nextResult = solveBoard(cur.stage.board, nextPieces);
      const snappedTick = Math.max(1, nextResult.ticksSimulated) + 1;

      playheadTickRef.current = snappedTick;
      lastAudioTickRef.current = snappedTick;
      rendererRef.current?.resetEffects();

      setSolveResult(nextResult);
      setPlaybackState('completed');
      setLiveIntensities(undefined);
      setCurrentTick(undefined);

      let triggeredClear = false;
      if (nextResult.allDetectorsSatisfied && !cur.clearModalOpen) {
        triggeredClear = true;
        const piecesUsed = nextPieces.length;
        const parAchieved = piecesUsed <= cur.stage.par;
        soundRef.current?.playClear(parAchieved);

        setPersistedState((prev) => {
          const updated = recordStageClear(
            prev,
            cur.stage.id,
            piecesUsed,
            cur.stage.par,
          );
          savePersistedState(updated);
          return updated;
        });
        setClearModalOpen(true);
        showToast(
          parAchieved
            ? `PAR CLEAR! (${piecesUsed} / ${cur.stage.par})`
            : `STAGE ${cur.stage.id} CLEAR!`,
          'success',
        );
      }

      latestRef.current = {
        ...cur,
        placedPieces: nextPieces,
        solveResult: nextResult,
        playbackState: 'completed',
        clearModalOpen: triggeredClear ? true : cur.clearModalOpen,
      };

      soundRef.current?.updateAmbient(
        nextResult.resonanceCount,
        nextResult.allDetectorsSatisfied ? 1 : 0,
        false,
      );

      return triggeredClear;
    },
    [showToast],
  );

  const handleToggleSimulate = useCallback(() => {
    if (playbackState !== 'idle') {
      stopSimulation();
    } else {
      launchSimulation();
    }
  }, [launchSimulation, playbackState, stopSimulation]);

  const commitPieces = useCallback(
    (nextPieces: readonly PlacedPiece[]): boolean => {
      setHistory((prev) => pushHistory(prev, nextPieces));
      if (latestRef.current.playbackState !== 'idle') {
        return recalculateLiveSimulation(nextPieces);
      }
      return false;
    },
    [recalculateLiveSimulation],
  );

  const handleUndo = useCallback(() => {
    if (!canUndo(history)) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playUndo();
    const nextHistory = undoHistory(history);
    setHistory(nextHistory);
    setSelectedCell(null);
    let cleared = false;
    if (latestRef.current.playbackState !== 'idle') {
      cleared = recalculateLiveSimulation(nextHistory.present);
    }
    if (!cleared) {
      showToast('1手戻しました', 'info');
    }
  }, [history, recalculateLiveSimulation, showToast]);

  const handleRedo = useCallback(() => {
    if (!canRedo(history)) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playRedo();
    const nextHistory = redoHistory(history);
    setHistory(nextHistory);
    setSelectedCell(null);
    let cleared = false;
    if (latestRef.current.playbackState !== 'idle') {
      cleared = recalculateLiveSimulation(nextHistory.present);
    }
    if (!cleared) {
      showToast('1手進めました', 'info');
    }
  }, [history, recalculateLiveSimulation, showToast]);

  const handleReset = useCallback(() => {
    if (placedPieces.length === 0) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playReset();
    setHistory((prev) => resetBoardHistory(prev));
    setSelectedCell(null);
    if (playbackState !== 'idle') {
      stopSimulation();
    }
    showToast('盤面をリセットしました（Ctrl+Z で復元可能）', 'info');
  }, [placedPieces.length, playbackState, showToast, stopSimulation]);

  const handleTogglePhaseView = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.playSelect();
    setPhaseView((prev) => {
      const next = !prev;
      setPersistedState((statePrev) => {
        const updated: PersistedState = {
          ...statePrev,
          prefs: { ...statePrev.prefs, phaseView: next },
        };
        savePersistedState(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    if (queryFlags.mute) {
      return;
    }
    setUserMuted((prev) => {
      const next = !prev;
      soundRef.current?.setUserMuted(next);
      if (!next) {
        soundRef.current?.unlock();
        soundRef.current?.playSelect();
      }
      setPersistedState((statePrev) => {
        const updated: PersistedState = {
          ...statePrev,
          prefs: { ...statePrev.prefs, muted: next },
        };
        savePersistedState(updated);
        return updated;
      });
      return next;
    });
  }, [queryFlags.mute]);

  const handleSelectStage = useCallback(
    (nextStageId: string) => {
      const target = getStageById(nextStageId);
      if (!target) {
        return;
      }
      if (!isStageUnlocked(target, persistedState, queryFlags.unlockAll)) {
        soundRef.current?.playError();
        showToast('前チャプターのクリア条件を満たすと解放されます', 'warn');
        return;
      }
      soundRef.current?.unlock();
      soundRef.current?.playSelect();
      stopSimulation();
      setCurrentStageId(target.id);
      setHistory(createHistory<readonly PlacedPiece[]>([]));
      setSelectedTool(getFirstAvailableTool(target));
      setSelectedCell(null);
      hoverPreviewRef.current = null;
      dragPreviewRef.current = null;
      activeDragRef.current = null;
      setIsDraggingUI(false);
    },
    [persistedState, queryFlags.unlockAll, showToast, stopSimulation],
  );

  const handleRotateSelected = useCallback(() => {
    if (!selectedPiece || selectedPiece.fixed) {
      return;
    }
    const rotated = rotatePieceKind(selectedPiece.kind);
    if (!rotated) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playRotate();
    const next = placedPieces.map((p) =>
      p.x === selectedPiece.x && p.y === selectedPiece.y
        ? { ...p, kind: rotated }
        : p,
    );
    commitPieces(next);
  }, [commitPieces, placedPieces, selectedPiece]);

  const handleRemoveSelected = useCallback(() => {
    if (!selectedPiece || selectedPiece.fixed) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playRemove();
    const next = placedPieces.filter(
      (p) => !(p.x === selectedPiece.x && p.y === selectedPiece.y),
    );
    commitPieces(next);
    setSelectedCell(null);
  }, [commitPieces, placedPieces, selectedPiece]);

  // Initialize Canvas renderer + ResizeObserver + 60fps animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = boardFrameRef.current;
    if (!canvas || !frame) {
      return;
    }

    const renderer = new TunnelSplitRenderer(canvas);
    rendererRef.current = renderer;

    const syncSize = () => {
      const rect = frame.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        renderer.resize(rect.width, rect.height);
      }
    };
    syncSize();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(syncSize)
        : null;
    observer?.observe(frame);
    window.addEventListener('resize', syncSize);

    let rafId = 0;

    const tickFrame = (nowMs: number) => {
      const cur = latestRef.current;
      const prevMs = lastFrameTimeRef.current;
      const dtSec =
        prevMs === null ? 0 : Math.min(0.05, Math.max(0, (nowMs - prevMs) / 1000));
      lastFrameTimeRef.current = nowMs;

      if (cur.playbackState === 'running' && cur.solveResult) {
        const totalTicks = Math.max(1, cur.solveResult.ticksSimulated);
        const stepSpeed = cur.reducedMotion ? 4.0 : 1.0;
        playheadTickRef.current += (dtSec / TICK_DURATION) * stepSpeed;

        const currentIntTick = Math.floor(playheadTickRef.current);
        if (currentIntTick > lastAudioTickRef.current) {
          const prevTick = lastAudioTickRef.current;
          lastAudioTickRef.current = currentIntTick;

          soundRef.current?.syncSimulationTick(
            cur.solveResult,
            prevTick,
            currentIntTick,
            cur.stage.board,
            cur.placedPieces,
          );

          const live = computeLiveIntensities(cur.solveResult, currentIntTick);
          setLiveIntensities(live);
          setCurrentTick(currentIntTick);

          const activeResonances = cur.solveResult.standingWaves.filter(
            (sw) => sw.tick <= currentIntTick,
          ).length;
          const progress = computeDetectorProgress(cur.solveResult, live);
          soundRef.current?.updateAmbient(activeResonances, progress, true);
        }

        if (playheadTickRef.current >= totalTicks + 0.65) {
          playheadTickRef.current = totalTicks + 1;
          setPlaybackState('completed');
          setLiveIntensities(undefined);
          setCurrentTick(undefined);
          soundRef.current?.updateAmbient(
            cur.solveResult.resonanceCount,
            cur.solveResult.allDetectorsSatisfied ? 1 : 0,
            false,
          );

          if (cur.solveResult.allDetectorsSatisfied) {
            const piecesUsed = cur.placedPieces.length;
            const parAchieved = piecesUsed <= cur.stage.par;
            soundRef.current?.playClear(parAchieved);

            setPersistedState((prev) => {
              const updated = recordStageClear(
                prev,
                cur.stage.id,
                piecesUsed,
                cur.stage.par,
              );
              savePersistedState(updated);
              return updated;
            });
            setClearModalOpen(true);
            showToast(
              parAchieved
                ? `PAR CLEAR! (${piecesUsed} / ${cur.stage.par})`
                : `STAGE ${cur.stage.id} CLEAR!`,
              'success',
            );
          }
        }
      }

      const renderState: RenderState = {
        board: cur.stage.board,
        placedPieces: cur.placedPieces,
        solveResult: cur.solveResult,
        playbackState: cur.playbackState,
        playheadTick: playheadTickRef.current,
        phaseView: cur.phaseView,
        selectedCell: cur.selectedCell,
        hoverPreview: hoverPreviewRef.current,
        dragPreview: dragPreviewRef.current,
        reducedMotion: cur.reducedMotion,
        hasEnergyShifter:
          (cur.stage.inventory.energy_shifter ?? 0) > 0 ||
          (cur.stage.board.fixedPieces?.some((p) => p.kind === 'energy_shifter') ?? false),
      };

      renderer.render(renderState, nowMs);
      rafId = window.requestAnimationFrame(tickFrame);
    };

    rafId = window.requestAnimationFrame(tickFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', syncSize);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (stageModalOpen || clearModalOpen) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key;
      const mod = event.ctrlKey || event.metaKey;

      if (key === ' ' || event.code === 'Space') {
        event.preventDefault();
        handleToggleSimulate();
        return;
      }

      if (mod && key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((mod && key.toLowerCase() === 'y') || (!mod && key.toLowerCase() === 'y')) {
        event.preventDefault();
        handleRedo();
        return;
      }

      if (!mod && key.toLowerCase() === 'r') {
        event.preventDefault();
        handleReset();
        return;
      }

      if (!mod && key.toLowerCase() === 'p') {
        event.preventDefault();
        handleTogglePhaseView();
        return;
      }

      if (!mod && key.toLowerCase() === 'h') {
        event.preventDefault();
        setHintOpen((prev) => !prev);
        return;
      }

      if (!mod && key.toLowerCase() === 'm') {
        event.preventDefault();
        handleToggleMute();
        return;
      }

      if (!mod && (key === 'Delete' || key === 'Backspace')) {
        if (selectedPiece && !selectedPiece.fixed) {
          event.preventDefault();
          handleRemoveSelected();
        }
        return;
      }

      // Numeric keys 1..6 select available tools in palette order
      if (!mod && key >= '1' && key <= '6') {
        const available = INVENTORY_ORDER.filter(
          (k) => (stage.inventory[k] ?? 0) > 0,
        );
        const tool = available[Number(key) - 1];
        if (tool) {
          event.preventDefault();
          soundRef.current?.unlock();
          soundRef.current?.playSelect();
          setSelectedTool(tool);
          setSelectedCell(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    clearModalOpen,
    handleRedo,
    handleRemoveSelected,
    handleReset,
    handleToggleMute,
    handleTogglePhaseView,
    handleToggleSimulate,
    handleUndo,
    selectedPiece,
    stage.inventory,
    stageModalOpen,
  ]);

  // Pointer & Drag handlers on Canvas
  const handleCanvasPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (event.button === 2) {
        return; // Right-click handled in onContextMenu
      }
      if (event.button !== 0) {
        return;
      }

      const renderer = rendererRef.current;
      if (!renderer) {
        return;
      }
      soundRef.current?.unlock();

      const cell = renderer.getCellFromPoint(event.clientX, event.clientY);
      if (!cell) {
        setSelectedCell(null);
        return;
      }

      const existingPlaced = placedPieces.find(
        (p) => p.x === cell.x && p.y === cell.y,
      );
      if (existingPlaced) {
        activeDragRef.current = {
          pointerId: event.pointerId,
          from: cell,
          piece: existingPlaced,
          startClientX: event.clientX,
          startClientY: event.clientY,
          isDragging: false,
        };
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore pointer capture error in synthetic/headless environments
        }
        return;
      }

      const existingFixed = (stage.board.fixedPieces ?? []).find(
        (p) => p.x === cell.x && p.y === cell.y,
      );
      if (existingFixed) {
        setSelectedCell(cell);
        soundRef.current?.playSelect();
        return;
      }

      // Attempt placement on empty cell
      if (!canPlaceAt(stage, placedPieces, cell.x, cell.y)) {
        setSelectedCell(null);
        return;
      }

      if (!selectedTool) {
        return;
      }
      const remaining = remainingInventory[selectedTool] ?? 0;
      if (remaining <= 0) {
        soundRef.current?.playError();
        showToast('選択中パーツの在庫がありません（右クリックで回収可）', 'warn');
        return;
      }

      const newPiece: PlacedPiece = {
        x: cell.x,
        y: cell.y,
        kind: defaultPieceKindForTool(selectedTool),
      };
      commitPieces([...placedPieces, newPiece]);
      setSelectedCell(cell);
      hoverPreviewRef.current = null;
      soundRef.current?.playPlace();
    },
    [
      commitPieces,
      placedPieces,
      remainingInventory,
      selectedTool,
      showToast,
      stage,
    ],
  );

  const handleCanvasPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const renderer = rendererRef.current;
      if (!renderer) {
        return;
      }

      const drag = activeDragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        const dist = Math.hypot(
          event.clientX - drag.startClientX,
          event.clientY - drag.startClientY,
        );
        if (!drag.isDragging && dist >= 8) {
          drag.isDragging = true;
          setIsDraggingUI(true);
          hoverPreviewRef.current = null;
        }
        if (drag.isDragging) {
          const local = renderer.getCanvasLocalPoint(event.clientX, event.clientY);
          const hoverCell = renderer.getCellFromPoint(event.clientX, event.clientY);
          const valid =
            hoverCell !== null &&
            ((hoverCell.x === drag.from.x && hoverCell.y === drag.from.y) ||
              canPlaceAt(
                stage,
                placedPieces,
                hoverCell.x,
                hoverCell.y,
                drag.from,
              ));
          dragPreviewRef.current = {
            from: drag.from,
            currentX: local.x,
            currentY: local.y,
            hoverCell,
            kind: drag.piece.kind,
            valid,
          };
        }
        return;
      }

      // Hover ghost preview (desktop pointer)
      if (event.pointerType === 'touch') {
        hoverPreviewRef.current = null;
        return;
      }
      const cell = renderer.getCellFromPoint(event.clientX, event.clientY);
      if (!cell || !selectedTool) {
        hoverPreviewRef.current = null;
        return;
      }
      const occupiedByPlaced = placedPieces.some(
        (p) => p.x === cell.x && p.y === cell.y,
      );
      if (occupiedByPlaced) {
        hoverPreviewRef.current = null;
        return;
      }
      const remaining = remainingInventory[selectedTool] ?? 0;
      const valid =
        remaining > 0 && canPlaceAt(stage, placedPieces, cell.x, cell.y);
      hoverPreviewRef.current = {
        x: cell.x,
        y: cell.y,
        kind: defaultPieceKindForTool(selectedTool),
        valid,
      };
    },
    [placedPieces, remainingInventory, selectedTool, stage],
  );

  const handleCanvasPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const drag = activeDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      activeDragRef.current = null;
      dragPreviewRef.current = null;
      setIsDraggingUI(false);

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      const renderer = rendererRef.current;
      if (!renderer) {
        return;
      }

      if (drag.isDragging) {
        const dropCell = renderer.getCellFromPoint(event.clientX, event.clientY);
        if (!dropCell) {
          // Dropped outside the board -> remove piece
          const next = placedPieces.filter(
            (p) => !(p.x === drag.from.x && p.y === drag.from.y),
          );
          const cleared = commitPieces(next);
          setSelectedCell(null);
          soundRef.current?.playRemove();
          if (!cleared) {
            showToast('パーツを回収しました', 'info');
          }
          return;
        }

        if (dropCell.x === drag.from.x && dropCell.y === drag.from.y) {
          setSelectedCell(drag.from);
          return;
        }

        if (canPlaceAt(stage, placedPieces, dropCell.x, dropCell.y, drag.from)) {
          const next = placedPieces.map((p) =>
            p.x === drag.from.x && p.y === drag.from.y
              ? { ...p, x: dropCell.x, y: dropCell.y }
              : p,
          );
          commitPieces(next);
          setSelectedCell(dropCell);
          soundRef.current?.playPlace();
        } else {
          soundRef.current?.playError();
          showToast('そのマスには移動できません', 'warn');
        }
        return;
      }

      // Regular click/tap on an existing placed piece -> select + rotate if rotatable
      setSelectedCell(drag.from);
      if (isRotatablePiece(drag.piece.kind)) {
        const rotated = rotatePieceKind(drag.piece.kind);
        if (rotated) {
          const next = placedPieces.map((p) =>
            p.x === drag.from.x && p.y === drag.from.y
              ? { ...p, kind: rotated }
              : p,
          );
          commitPieces(next);
          soundRef.current?.playRotate();
        }
      } else {
        soundRef.current?.playSelect();
      }
    },
    [commitPieces, placedPieces, showToast, stage],
  );

  const handleCanvasPointerLeave = useCallback(() => {
    if (!activeDragRef.current) {
      hoverPreviewRef.current = null;
    }
  }, []);

  const handleCanvasContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLCanvasElement>) => {
      event.preventDefault();
      const renderer = rendererRef.current;
      if (!renderer) {
        return;
      }
      const cell = renderer.getCellFromPoint(event.clientX, event.clientY);
      if (!cell) {
        return;
      }
      const target = placedPieces.find((p) => p.x === cell.x && p.y === cell.y);
      if (!target) {
        return;
      }
      soundRef.current?.unlock();
      soundRef.current?.playRemove();
      const next = placedPieces.filter(
        (p) => !(p.x === cell.x && p.y === cell.y),
      );
      commitPieces(next);
      if (selectedCell && selectedCell.x === cell.x && selectedCell.y === cell.y) {
        setSelectedCell(null);
      }
    },
    [commitPieces, placedPieces, selectedCell],
  );

  const nextStage = useMemo(() => {
    const idx = STAGES.findIndex((s) => s.id === stage.id);
    return idx >= 0 && idx + 1 < STAGES.length ? STAGES[idx + 1] : undefined;
  }, [stage.id]);

  const nextStageLocked = nextStage
    ? !isStageUnlocked(nextStage, persistedState, queryFlags.unlockAll)
    : false;

  const isSimulating = playbackState === 'running';
  const isWaveActive = playbackState !== 'idle';
  const currentProgress = persistedState.stages[stage.id];

  return (
    <div className="ts-app">
      <HeaderBar
        stage={stage}
        totalStages={STAGES.length}
        stageProgress={currentProgress}
        phaseView={phaseView}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        canReset={placedPieces.length > 0}
        hintOpen={hintOpen}
        muted={userMuted}
        forceMuted={queryFlags.mute}
        onOpenStageSelect={() => {
          soundRef.current?.unlock();
          soundRef.current?.playSelect();
          setStageModalOpen(true);
        }}
        onTogglePhaseView={handleTogglePhaseView}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={handleReset}
        onToggleHint={() => {
          soundRef.current?.unlock();
          soundRef.current?.playSelect();
          setHintOpen((prev) => !prev);
        }}
        onToggleMute={handleToggleMute}
      />

      <main className="ts-main">
        <div className="ts-goal-bar">
          <span className="ts-goal-label">GOAL</span>
          <p className="ts-goal-text">{stage.goal}</p>
        </div>

        <DetectorStrip
          stage={stage}
          solveResult={solveResult}
          isSimulating={isSimulating}
          liveIntensities={liveIntensities}
          currentTick={currentTick}
          reducedMotion={reducedMotion}
        />

        <div className="ts-board-stage">
          <div className="ts-board-frame" ref={boardFrameRef}>
            <canvas
              ref={canvasRef}
              className={`ts-canvas${isDraggingUI ? ' ts-canvas--dragging' : ''}`}
              aria-label={`TUNNEL SPLIT 光学ベンチ ステージ ${stage.id} ${stage.title}`}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerLeave}
              onContextMenu={handleCanvasContextMenu}
            />
          </div>

          <PhaseCycleRing phaseViewActive={phaseView} />
        </div>

        <PaletteBar
          stage={stage}
          selectedTool={selectedTool}
          selectedPiece={selectedPiece}
          remainingInventory={remainingInventory}
          placedCount={placedPieces.length}
          isSimulating={isWaveActive}
          onSelectTool={(tool) => {
            soundRef.current?.unlock();
            soundRef.current?.playSelect();
            setSelectedTool(tool);
            setSelectedCell(null);
          }}
          onToggleSimulate={handleToggleSimulate}
          onRotateSelected={handleRotateSelected}
          onRemoveSelected={handleRemoveSelected}
        />

        <MobileActionBar
          selectedPiece={selectedPiece}
          isSimulating={isWaveActive}
          onRotateSelected={handleRotateSelected}
          onRemoveSelected={handleRemoveSelected}
          onToggleSimulate={handleToggleSimulate}
        />

        <HintDrawer
          stage={stage}
          isOpen={hintOpen}
          onClose={() => setHintOpen(false)}
        />
      </main>

      <StageSelectModal
        isOpen={stageModalOpen}
        currentStageId={stage.id}
        persistedState={persistedState}
        unlockAll={queryFlags.unlockAll}
        onSelectStage={handleSelectStage}
        onClose={() => setStageModalOpen(false)}
      />

      <ClearModal
        isOpen={clearModalOpen}
        stage={stage}
        piecesUsed={placedPieces.length}
        bestPieces={currentProgress?.bestPieces}
        hasNextStage={nextStage !== undefined}
        nextStageLocked={nextStageLocked}
        onNextStage={() => {
          if (nextStage) {
            handleSelectStage(nextStage.id);
          }
        }}
        onReviewBoard={() => setClearModalOpen(false)}
        onOpenStageSelect={() => {
          setClearModalOpen(false);
          setStageModalOpen(true);
        }}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
