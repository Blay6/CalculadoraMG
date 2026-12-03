import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
} from 'motion/react';
import { X } from 'lucide-react';
import {
  projectMomentum,
  REDUCED_CROSSFADE,
  rubberBand,
  SPRING_SHEET_CALM,
  SPRING_SHEET_MOMENTUM,
  SPRING_TACTILE,
} from '../utils/motionPresets';

interface FluidMobileSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

interface YSample {
  y: number;
  t: number;
}

const HYSTERESIS_PX = 10;

export function FluidMobileSheet({
  open,
  onClose,
  title,
  children,
}: FluidMobileSheetProps) {
  const prefersReducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const sheetRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationPlaybackControls | null>(null);
  const draggingRef = useRef(false);
  const dragCommittedRef = useRef(false);
  const startPointerYRef = useRef(0);
  const startSheetYRef = useRef(0);
  const samplesRef = useRef<YSample[]>([]);
  const sheetHeightRef = useRef(620);

  const sheetY = useMotionValue(open ? 0 : 700);
  const scrimOpacity = useTransform(sheetY, (y) => {
    const h = Math.max(240, sheetHeightRef.current);
    const ratio = 1 - Math.max(0, y) / h;
    return Math.max(0, Math.min(1, ratio));
  });

  const animateClose = useCallback(
    (velocity = 0) => {
      const h = Math.max(320, sheetRef.current?.offsetHeight || sheetHeightRef.current);
      sheetHeightRef.current = h;
      animRef.current?.stop();

      if (prefersReducedMotion) {
        onClose();
        setMounted(false);
        return;
      }

      const useMomentum = Math.abs(velocity) > 550;
      animRef.current = animate(sheetY, h + 32, {
        ...(useMomentum ? SPRING_SHEET_MOMENTUM : SPRING_SHEET_CALM),
        velocity: Math.max(-2400, Math.min(2400, velocity)),
        onComplete: () => {
          setMounted(false);
        },
      });
      onClose();
    },
    [onClose, prefersReducedMotion, sheetY]
  );

  // Sync mount and open/close spring transitions from live Y value (interruptible)
  useEffect(() => {
    if (open) {
      setMounted(true);
    } else if (mounted) {
      const h = Math.max(320, sheetRef.current?.offsetHeight || sheetHeightRef.current);
      sheetHeightRef.current = h;
      animRef.current?.stop();
      if (prefersReducedMotion) {
        setMounted(false);
      } else {
        animRef.current = animate(sheetY, h + 32, {
          ...SPRING_SHEET_CALM,
          onComplete: () => setMounted(false),
        });
      }
    }
  }, [open, mounted, prefersReducedMotion, sheetY]);

  // Animate sheet into view once mounted and open
  useEffect(() => {
    if (!mounted || !open) return;
    const h = Math.max(320, sheetRef.current?.offsetHeight || 620);
    sheetHeightRef.current = h;
    animRef.current?.stop();

    if (prefersReducedMotion) {
      sheetY.set(0);
      return;
    }

    if (sheetY.get() <= 0 || sheetY.get() > h + 80) {
      sheetY.set(h + 24);
    }
    animRef.current = animate(sheetY, 0, SPRING_SHEET_CALM);
  }, [mounted, open, prefersReducedMotion, sheetY]);

  // Escape key & scroll lock while sheet is active
  useEffect(() => {
    if (!mounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        animateClose(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mounted, animateClose]);

  const computeVelocityY = (): number => {
    const samples = samplesRef.current;
    if (samples.length < 2) return 0;
    const latest = samples[samples.length - 1];
    let prev = samples[0];
    for (let i = samples.length - 2; i >= 0; i--) {
      if (latest.t - samples[i].t >= 28) {
        prev = samples[i];
        break;
      }
    }
    const dt = (latest.t - prev.t) / 1000;
    if (dt <= 0.002) return 0;
    return (latest.y - prev.y) / dt;
  };

  const handleHeaderPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;

    animRef.current?.stop();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    dragCommittedRef.current = false;
    startPointerYRef.current = e.clientY;
    startSheetYRef.current = sheetY.get();
    samplesRef.current = [{ y: e.clientY, t: performance.now() }];
  };

  const handleHeaderPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const deltaY = e.clientY - startPointerYRef.current;

    // 10px hysteresis before committing to vertical drag
    if (!dragCommittedRef.current) {
      if (Math.abs(deltaY) < HYSTERESIS_PX) return;
      dragCommittedRef.current = true;
      startPointerYRef.current = e.clientY - Math.sign(deltaY) * HYSTERESIS_PX;
    }

    const rawY = startSheetYRef.current + (e.clientY - startPointerYRef.current);
    const nextY =
      rawY < 0
        ? prefersReducedMotion
          ? 0
          : rubberBand(rawY, 18)
        : rawY;
    sheetY.set(nextY);

    const now = performance.now();
    const list = samplesRef.current;
    list.push({ y: e.clientY, t: now });
    while (list.length > 8 || (list.length > 2 && now - list[0].t > 120)) {
      list.shift();
    }
  };

  const finishHeaderDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (!dragCommittedRef.current) return;
    dragCommittedRef.current = false;

    const currentY = sheetY.get();
    const h = Math.max(320, sheetRef.current?.offsetHeight || sheetHeightRef.current);
    sheetHeightRef.current = h;
    const velocityY = cancelled || prefersReducedMotion ? 0 : computeVelocityY();
    const projectedY = projectMomentum(currentY, velocityY, 0.18);

    if (!cancelled && (projectedY > h * 0.32 || velocityY > 650)) {
      animateClose(velocityY);
    } else if (prefersReducedMotion) {
      sheetY.set(0);
    } else {
      const useMomentum = Math.abs(velocityY) > 550;
      animRef.current = animate(sheetY, 0, {
        ...(useMomentum ? SPRING_SHEET_MOMENTUM : SPRING_SHEET_CALM),
        velocity: Math.max(-2400, Math.min(2400, velocityY)),
      });
    }
  };

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Dimming scrim linked 1:1 to live sheet displacement */}
      <motion.div
        style={{ opacity: prefersReducedMotion ? (open ? 1 : 0) : scrimOpacity }}
        transition={prefersReducedMotion ? REDUCED_CROSSFADE : undefined}
        onClick={() => animateClose(0)}
        className="fixed inset-0 bg-slate-950/35 dark:bg-black/55 backdrop-blur-[2px]"
      />

      {/* Sheet container */}
      <motion.div
        ref={sheetRef}
        style={prefersReducedMotion ? undefined : { y: sheetY }}
        initial={prefersReducedMotion ? { opacity: 0 } : undefined}
        animate={prefersReducedMotion ? { opacity: open ? 1 : 0 } : undefined}
        transition={prefersReducedMotion ? REDUCED_CROSSFADE : undefined}
        className="relative z-10 flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border-t border-x border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl"
      >
        {/* Translucent drag handle header */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={(e) => finishHeaderDrag(e, false)}
          onPointerCancel={(e) => finishHeaderDrag(e, true)}
          className="sticky top-0 z-10 flex flex-col border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md backdrop-saturate-150 px-4 pt-2.5 pb-3 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </span>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TACTILE}
              onClick={() => animateClose(0)}
              aria-label="Cerrar panel de configuración"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </motion.button>
          </div>
        </div>

        {/* Clean solid scrollable sheet body */}
        <div className="overflow-y-auto overscroll-contain p-4 pb-8">
          {children}
        </div>
      </motion.div>
    </div>
  );
}
