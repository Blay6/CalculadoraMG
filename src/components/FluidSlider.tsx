import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
} from 'motion/react';
import { projectMomentum, rubberBand, SPRING_TACTILE } from '../utils/motionPresets';

interface FluidSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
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
}: FluidSliderProps) {
  const prefersReducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationPlaybackControls | null>(null);
  const draggingRef = useRef(false);
  const grabOffsetRef = useRef(0);
  const samplesRef = useRef<VelocitySample[]>([]);
  const lastCommittedRef = useRef(value);

  const [trackWidth, setTrackWidth] = useState(0);
  const [isPressed, setIsPressed] = useState(false);

  const usableWidth = Math.max(1, trackWidth - THUMB_SIZE);
  const thumbX = useMotionValue(0);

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
    // Find sample ~40-90ms prior for stable velocity estimate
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
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const track = trackRef.current;
    if (!track) return;

    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    // Interrupt any running spring immediately from live on-screen position
    animRef.current?.stop();
    draggingRef.current = true;
    setIsPressed(true);

    const rect = track.getBoundingClientRect();
    const pointerInTrack = e.clientX - rect.left;
    const currentThumbCenter = thumbX.get() + THUMB_SIZE / 2;
    const distFromThumb = pointerInTrack - currentThumbCenter;

    if (Math.abs(distFromThumb) <= THUMB_SIZE * 0.9) {
      // Grabbed the thumb: respect exact grab offset so it never jumps
      grabOffsetRef.current = distFromThumb;
    } else {
      // Tapped along the track: glide immediately toward tapped level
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
    // Keep last ~120ms window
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
    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 select-none">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className="text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
        <span className="font-mono text-sm font-semibold tabular-nums text-blue-600 dark:text-blue-400">
          {value} niveles
        </span>
      </div>

      <div
        id={id}
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-labelledby={`${id}-label`}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} niveles`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onKeyDown={handleKeyDown}
        className="relative flex h-9 w-full items-center touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none group"
      >
        {/* Rail */}
        <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <motion.div
            style={{ width: fillWidth }}
            className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
          />
        </div>

        {/* Direct-manipulation thumb */}
        <motion.div
          style={{ x: thumbX, width: THUMB_SIZE, height: THUMB_SIZE }}
          animate={{
            scale: isPressed && !prefersReducedMotion ? 1.12 : 1,
          }}
          transition={SPRING_TACTILE}
          className={`pointer-events-none absolute left-0 rounded-full border-2 border-white dark:border-slate-900 bg-blue-600 dark:bg-blue-500 shadow-sm group-focus-visible:ring-4 group-focus-visible:ring-blue-600/25 ${
            isPressed ? 'ring-4 ring-blue-600/20 dark:ring-blue-400/25' : ''
          }`}
        />
      </div>

      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
        <span>{min}</span>
        <span>{Math.round((min + max) / 2)}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
