import type { Transition } from 'motion/react';

/**
 * Apple-calibrated spring presets translated to Motion (React).
 * Default posture is critically damped (bounce: 0) for calm, precise focus;
 * bounce is reserved strictly for causal momentum gestures or icon rotation.
 */
export const SPRING_MOVE: Transition = {
  type: 'spring',
  visualDuration: 0.36,
  bounce: 0,
};

export const SPRING_TACTILE: Transition = {
  type: 'spring',
  visualDuration: 0.22,
  bounce: 0,
};

export const SPRING_ROTATE: Transition = {
  type: 'spring',
  visualDuration: 0.38,
  bounce: 0.18,
};

export const SPRING_MATERIALIZE: Transition = {
  type: 'spring',
  visualDuration: 0.26,
  bounce: 0,
};

export const SPRING_SHEET_CALM: Transition = {
  type: 'spring',
  visualDuration: 0.3,
  bounce: 0,
};

export const SPRING_SHEET_MOMENTUM: Transition = {
  type: 'spring',
  visualDuration: 0.3,
  bounce: 0.14,
};

export const REDUCED_CROSSFADE: Transition = {
  duration: 0.12,
  ease: 'easeOut',
};

/**
 * Asymptotic rubber-banding formula inspired by iOS scroll/slider bounds.
 * Prevents harsh stops when dragging past min/max limits.
 */
export function rubberBand(excess: number, limit = 14): number {
  if (excess === 0) return 0;
  const sign = excess < 0 ? -1 : 1;
  const abs = Math.abs(excess);
  return sign * ((abs * limit) / (abs + limit));
}

/**
 * Projects resting coordinate from release velocity using exponential deceleration.
 */
export function projectMomentum(
  position: number,
  velocityPxPerSec: number,
  factor = 0.14
): number {
  return position + velocityPxPerSec * factor;
}
