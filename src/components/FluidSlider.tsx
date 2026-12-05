import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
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
import { ChevronLeft, ChevronRight, Lock, Unlock } from 'lucide-react';
import { projectMomentum, rubberBand, SPRING_TACTILE } from '../utils/motionPresets';

interface FluidSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  headerRight?: ReactNode;
  footer?: ReactNode;
  showPrecisionArrows?: boolean;
  enableWheel?: boolean;
  valuePrefix?: string;
  valueSuffix?: string;
  disabled?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
}

interface VelocitySample {
  x: number;
  t: number;
}

const THUMB_SIZE = 22;

export function FluidSlider({
  id,
  label,
  min,
  max,
  value,
  onChange,
  formatValue = (v) => `${v} niveles`,
  headerRight,
  footer,
  showPrecisionArrows = false,
  enableWheel = true,
  valuePrefix,
  valueSuffix,
  disabled = false,
  locked = false,
  onToggleLock,
}: FluidSliderProps) {
  const isDisabled = disabled || locked;
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationPlaybackControls | null>(null);
  const draggingRef = useRef(false);
  const grabOffsetRef = useRef(0);
  const samplesRef = useRef<VelocitySample[]>([]);
  const lastCommittedRef = useRef(value);
  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const [trackWidth, setTrackWidth] = useState(0);
  const [isPressed, setIsPressed] = useState(false);

  const usableWidth = Math.max(1, trackWidth - THUMB_SIZE);
  const thumbX = useMotionValue(0);

  const clampValue = useCallback(
    (v: number) => Math.min(max, Math.max(min, Math.round(v))),
    [min, max]
  );

  const valueToX = useCallback(
    (v: number) => {
      const clamped = Math.min(max, Math.max(min, v));
      const ratio = (clamped - min) / Math.max(1, max - min);
      return ratio * usableWidth;
    },
    [min, max, usableWidth]
  );

  const xToValue = useCallback(
    (x: number) => {
      const ratio = Math.min(1, Math.max(0, x / usableWidth));
      return Math.round(min + ratio * (max - min));
    },
    [min, max, usableWidth]
  );

  // Fill width follows live thumbX 1:1 without React re-render delay
  const fillWidth = useTransform(thumbX, (x) => {
    const clampedCenter = Math.max(
      THUMB_SIZE / 2,
      Math.min(trackWidth, x + THUMB_SIZE / 2)
    );
    return clampedCenter;
  });

  // Measure track width responsively
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => setTrackWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Mouse wheel ("ruedita") precision adjustment on hover
  useEffect(() => {
    if (!enableWheel || isDisabled) return;
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (max <= min) return;
      // Avoid hijacking horizontal scroll gestures if deltaY is 0
      const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
      if (delta === 0) return;

      e.preventDefault();
      const step = delta < 0 ? 1 : -1;
      const next = clampValue(valueRef.current + step);
      if (next !== valueRef.current) {
        lastCommittedRef.current = next;
        onChange(next);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [enableWheel, isDisabled, min, max, clampValue, onChange]);

  const stopHoldRepeat = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => stopHoldRepeat, [stopHoldRepeat]);

  useEffect(() => {
    if (isDisabled) {
      stopHoldRepeat();
    }
  }, [isDisabled, stopHoldRepeat]);

  const stepBy = useCallback(
    (delta: number) => {
      if (isDisabled) return;
      const next = clampValue(valueRef.current + delta);
      if (next !== valueRef.current) {
        lastCommittedRef.current = next;
        onChange(next);
      }
    },
    [clampValue, isDisabled, onChange]
  );

  const startHoldStep = (delta: number) => {
    if (isDisabled) return;
    stopHoldRepeat();
    stepBy(delta);
    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        stepBy(delta);
      }, 85);
    }, 340);
  };

  // Keep thumb synced when external value or track width changes (outside drag)
  useEffect(() => {
    lastCommittedRef.current = value;
    if (draggingRef.current || trackWidth <= 0) return;
    const target = valueToX(value);
    animRef.current?.stop();
    if (prefersReducedMotion) {
      thumbX.set(target);
    } else {
      animRef.current = animate(thumbX, target, {
        type: 'spring',
        visualDuration: 0.28,
        bounce: 0,
      });
    }
  }, [value, trackWidth, valueToX, thumbX, prefersReducedMotion]);

  const computeVelocity = (): number => {
    const samples = samplesRef.current;
    if (samples.length < 2) return 0;
    const latest = samples[samples.length - 1];
    let prev = samples[0];
    for (let i = samples.length - 2; i >= 0; i--) {
      if (latest.t - samples[i].t >= 30) {
        prev = samples[i];
        break;
      }
    }
    const dt = (latest.t - prev.t) / 1000;
    if (dt <= 0.002) return 0;
    return (latest.x - prev.x) / dt;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const track = trackRef.current;
    if (!track) return;

    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    animRef.current?.stop();
    draggingRef.current = true;
    setIsPressed(true);

    const rect = track.getBoundingClientRect();
    const pointerInTrack = e.clientX - rect.left;
    const currentThumbCenter = thumbX.get() + THUMB_SIZE / 2;
    const distFromThumb = pointerInTrack - currentThumbCenter;

    if (Math.abs(distFromThumb) <= THUMB_SIZE * 0.9) {
      grabOffsetRef.current = distFromThumb;
    } else {
      grabOffsetRef.current = 0;
      const rawX = Math.min(usableWidth, Math.max(0, pointerInTrack - THUMB_SIZE / 2));
      const nextVal = xToValue(rawX);
      if (prefersReducedMotion) {
        thumbX.set(valueToX(nextVal));
      } else {
        animRef.current = animate(thumbX, rawX, {
          type: 'spring',
          visualDuration: 0.2,
          bounce: 0,
        });
      }
      if (nextVal !== lastCommittedRef.current) {
        lastCommittedRef.current = nextVal;
        onChange(nextVal);
      }
    }

    samplesRef.current = [{ x: e.clientX, t: performance.now() }];
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const track = trackRef.current;
    if (!track) return;

    animRef.current?.stop();
    const rect = track.getBoundingClientRect();
    const rawX = e.clientX - rect.left - grabOffsetRef.current - THUMB_SIZE / 2;

    let displayX = rawX;
    if (rawX < 0) {
      displayX = prefersReducedMotion ? 0 : rubberBand(rawX, 14);
    } else if (rawX > usableWidth) {
      displayX = prefersReducedMotion
        ? usableWidth
        : usableWidth + rubberBand(rawX - usableWidth, 14);
    }

    thumbX.set(displayX);

    const now = performance.now();
    const nextSamples = samplesRef.current;
    nextSamples.push({ x: e.clientX, t: now });
    while (nextSamples.length > 8 || (nextSamples.length > 2 && now - nextSamples[0].t > 120)) {
      nextSamples.shift();
    }

    const nextVal = xToValue(Math.min(usableWidth, Math.max(0, rawX)));
    if (nextVal !== lastCommittedRef.current) {
      lastCommittedRef.current = nextVal;
      onChange(nextVal);
    }
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsPressed(false);

    try {
      trackRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }

    const currentX = thumbX.get();
    const velocity = cancelled || prefersReducedMotion ? 0 : computeVelocity();

    let targetValue: number;
    if (currentX < 0) {
      targetValue = min;
    } else if (currentX > usableWidth) {
      targetValue = max;
    } else if (Math.abs(velocity) > 120 && !prefersReducedMotion) {
      const projectedX = projectMomentum(currentX, velocity, 0.12);
      targetValue = xToValue(Math.min(usableWidth, Math.max(0, projectedX)));
    } else {
      targetValue = xToValue(currentX);
    }

    if (targetValue !== lastCommittedRef.current) {
      lastCommittedRef.current = targetValue;
      onChange(targetValue);
    }

    const targetX = valueToX(targetValue);
    if (prefersReducedMotion) {
      thumbX.set(targetX);
    } else {
      animRef.current = animate(thumbX, targetX, {
        type: 'spring',
        visualDuration: 0.3,
        bounce: 0,
        velocity: Math.max(-1800, Math.min(1800, velocity)),
      });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isDisabled) return;
    let next = value;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = Math.min(max, value + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = Math.max(min, value - 1);
    } else if (e.key === 'PageUp') {
      next = Math.min(max, value + 5);
    } else if (e.key === 'PageDown') {
      next = Math.max(min, value - 5);
    } else if (e.key === 'Home') {
      next = min;
    } else if (e.key === 'End') {
      next = max;
    } else {
      return;
    }
    e.preventDefault();
    if (next !== value) {
      onChange(next);
    }
  };

  return (
    <div
      ref={containerRef}
      title={
        locked
          ? 'Bloqueado con candado · Pulsa el candado para desbloquear'
          : disabled
            ? 'Control deshabilitado'
            : enableWheel
              ? 'Usa las flechas o la rueda del mouse para ajustar con precisión'
              : undefined
      }
      className={`rounded-lg border p-3.5 select-none transition-colors ${
        locked
          ? 'border-amber-300/80 dark:border-amber-800/70 bg-amber-50/30 dark:bg-amber-950/15'
          : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug"
        >
          {label}
        </label>

        <div className="flex items-center gap-1 shrink-0">
          {headerRight ? (
            headerRight
          ) : showPrecisionArrows ? (
            <div
              className={`flex items-center gap-1 transition-opacity ${
                isDisabled ? 'opacity-55' : ''
              }`}
            >
              <motion.button
                type="button"
                disabled={isDisabled || value <= min}
                whileTap={
                  !isDisabled && value > min && !prefersReducedMotion
                    ? { scale: 0.92 }
                    : undefined
                }
                transition={SPRING_TACTILE}
                onPointerDown={(e) => {
                  if (isDisabled || (e.button !== 0 && e.pointerType === 'mouse'))
                    return;
                  startHoldStep(-1);
                }}
                onPointerUp={stopHoldRepeat}
                onPointerLeave={stopHoldRepeat}
                onPointerCancel={stopHoldRepeat}
                onKeyDown={(e) => {
                  if (isDisabled) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    stepBy(-1);
                  }
                }}
                aria-label={`Disminuir ${label.toLowerCase()}`}
                title={
                  isDisabled
                    ? 'Bloqueado con candado'
                    : 'Bajar 1 (mantén presionado para avanzar rápido)'
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </motion.button>

              <div className="flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 h-7">
                {valuePrefix && (
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 select-none">
                    {valuePrefix}
                  </span>
                )}
                <input
                  id={`${id}-number`}
                  type="number"
                  min={min}
                  max={max}
                  step={1}
                  disabled={isDisabled}
                  aria-label={label}
                  value={value}
                  onChange={(e) => {
                    if (isDisabled) return;
                    const raw = parseInt(e.target.value, 10);
                    if (Number.isNaN(raw)) return;
                    onChange(clampValue(raw));
                  }}
                  className="w-7 bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400 focus:outline-none disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                {valueSuffix && (
                  <span className="ml-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 select-none">
                    {valueSuffix}
                  </span>
                )}
              </div>

              <motion.button
                type="button"
                disabled={isDisabled || value >= max}
                whileTap={
                  !isDisabled && value < max && !prefersReducedMotion
                    ? { scale: 0.92 }
                    : undefined
                }
                transition={SPRING_TACTILE}
                onPointerDown={(e) => {
                  if (isDisabled || (e.button !== 0 && e.pointerType === 'mouse'))
                    return;
                  startHoldStep(1);
                }}
                onPointerUp={stopHoldRepeat}
                onPointerLeave={stopHoldRepeat}
                onPointerCancel={stopHoldRepeat}
                onKeyDown={(e) => {
                  if (isDisabled) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    stepBy(1);
                  }
                }}
                aria-label={`Aumentar ${label.toLowerCase()}`}
                title={
                  isDisabled
                    ? 'Bloqueado con candado'
                    : 'Subir 1 (mantén presionado para avanzar rápido)'
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </motion.button>
            </div>
          ) : (
            <span className="font-mono text-sm font-semibold tabular-nums text-blue-600 dark:text-blue-400">
              {formatValue(value)}
            </span>
          )}

          {onToggleLock && (
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              transition={SPRING_TACTILE}
              onClick={onToggleLock}
              aria-pressed={locked}
              aria-label={
                locked
                  ? `Desbloquear ${label.toLowerCase()}`
                  : `Bloquear ${label.toLowerCase()} con candado`
              }
              title={
                locked
                  ? `Candado activo en «${label}» · Pulsa para desbloquear`
                  : `Activar candado en «${label}»`
              }
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                locked
                  ? 'border-amber-400/80 dark:border-amber-600 bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 hover:bg-amber-200/80 dark:hover:bg-amber-900/70'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-blue-300 hover:text-blue-600 dark:hover:border-blue-700 dark:hover:text-blue-400'
              }`}
            >
              {locked ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </motion.button>
          )}
        </div>
      </div>

      <div
        id={id}
        ref={trackRef}
        role="slider"
        tabIndex={isDisabled ? -1 : 0}
        aria-disabled={isDisabled}
        aria-labelledby={`${id}-label`}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formatValue(value)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onKeyDown={handleKeyDown}
        className={`relative flex h-9 w-full items-center touch-none focus-visible:outline-none group transition-opacity ${
          isDisabled
            ? 'opacity-50 cursor-not-allowed'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {/* Rail */}
        <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <motion.div
            style={{ width: fillWidth }}
            className={`h-full rounded-full ${
              locked
                ? 'bg-amber-500 dark:bg-amber-500'
                : 'bg-blue-600 dark:bg-blue-500'
            }`}
          />
        </div>

        {/* Direct-manipulation thumb */}
        <motion.div
          style={{ x: thumbX, width: THUMB_SIZE, height: THUMB_SIZE }}
          animate={{
            scale: !isDisabled && isPressed && !prefersReducedMotion ? 1.12 : 1,
          }}
          transition={SPRING_TACTILE}
          className={`pointer-events-none absolute left-0 rounded-full border-2 border-white dark:border-slate-900 shadow-sm group-focus-visible:ring-4 group-focus-visible:ring-blue-600/25 ${
            locked
              ? 'bg-amber-500 dark:bg-amber-500'
              : 'bg-blue-600 dark:bg-blue-500'
          } ${
            !isDisabled && isPressed
              ? 'ring-4 ring-blue-600/20 dark:ring-blue-400/25'
              : ''
          }`}
        />
      </div>

      <div
        className={`mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums transition-opacity ${
          isDisabled ? 'opacity-55' : ''
        }`}
      >
        <span>{min}</span>
        <span>{Math.round((min + max) / 2)}</span>
        <span>{max}</span>
      </div>

      {footer}
    </div>
  );
}
