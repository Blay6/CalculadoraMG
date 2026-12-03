import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AuthStatus } from '../context/AuthContext';
import type { SyncStatus, ThemeMode } from '../types';
import {
  REDUCED_CROSSFADE,
  SPRING_ROTATE,
  SPRING_TACTILE,
} from '../utils/motionPresets';
import { AccountControl } from './AccountControl';

interface HeaderProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileConfig: () => void;
  user: User | null;
  authStatus: AuthStatus;
  isSigningIn: boolean;
  syncStatus: SyncStatus;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenMobileConfig,
  user,
  authStatus,
  isSigningIn,
  syncStatus,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const isDark = theme === 'dark';
  const prefersReducedMotion = useReducedMotion();

  return (
    <header className="sticky top-0 z-30 w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-white/78 dark:bg-slate-900/76 backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 sm:text-xl truncate">
          Calculadora Martingala Pro
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          {/* Mobile / Tablet trigger for direct-manipulation configuration sheet */}
          <motion.button
            type="button"
            onClick={onOpenMobileConfig}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            transition={SPRING_TACTILE}
            className="inline-flex lg:hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Configurar</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onToggleTheme}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
            transition={SPRING_TACTILE}
            aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/90 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <span className="relative flex h-4 w-4 items-center justify-center">
              <AnimatePresence mode="wait" initial={false}>
                {isDark ? (
                  <motion.span
                    key="sun"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, rotate: -60, scale: 0.7 }
                    }
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, rotate: 60, scale: 0.7 }
                    }
                    transition={
                      prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_ROTATE
                    }
                    className="inline-flex"
                  >
                    <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="moon"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, rotate: 60, scale: 0.7 }
                    }
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, rotate: -60, scale: 0.7 }
                    }
                    transition={
                      prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_ROTATE
                    }
                    className="inline-flex"
                  >
                    <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <span className="hidden md:inline">
              {isDark ? 'Modo claro' : 'Modo oscuro'}
            </span>
          </motion.button>

          <AccountControl
            user={user}
            authStatus={authStatus}
            isSigningIn={isSigningIn}
            syncStatus={syncStatus}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
          />
        </div>
      </div>
    </header>
  );
}
