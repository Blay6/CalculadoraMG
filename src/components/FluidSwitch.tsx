import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { REDUCED_CROSSFADE, SPRING_TACTILE } from '../utils/motionPresets';

interface FluidSwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function FluidSwitch({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: FluidSwitchProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);

  // Subtle iOS-style thumb stretch on pointer-down before release
  const thumbWidth = !disabled && pressed && !prefersReducedMotion ? 22 : 18;
  const targetX = checked ? 40 - thumbWidth - 3 : 3;

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onPointerDown={() => {
        if (!disabled) setPressed(true);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className="flex w-full items-start justify-between gap-3 text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-md"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 leading-snug">
          {label}
        </span>
        {description && (
          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </span>
        )}
      </span>

      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors duration-150 ${
          checked
            ? 'bg-blue-600 dark:bg-blue-500'
            : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <motion.span
          animate={{
            x: targetX,
            width: thumbWidth,
          }}
          transition={prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_TACTILE}
          className="h-[18px] rounded-full bg-white shadow-xs"
        />
      </span>
    </button>
  );
}
