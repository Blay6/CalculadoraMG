import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, Loader2, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AuthStatus } from '../context/AuthContext';
import type { SyncStatus } from '../types';
import {
  REDUCED_CROSSFADE,
  SPRING_MATERIALIZE,
  SPRING_TACTILE,
} from '../utils/motionPresets';

interface AccountControlProps {
  user: User | null;
  authStatus: AuthStatus;
  isSigningIn: boolean;
  syncStatus: SyncStatus;
  onSignIn: () => void;
  onSignOut: () => void;
}

function GoogleMark() {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function getUserInitials(user: User): string {
  const source = user.displayName || user.email || 'U';
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getFirstName(user: User): string {
  if (user.displayName && user.displayName.trim()) {
    return user.displayName.trim().split(/\s+/)[0];
  }
  if (user.email) {
    return user.email.split('@')[0];
  }
  return 'Cuenta';
}

function getSyncLabel(syncStatus: SyncStatus): string {
  switch (syncStatus) {
    case 'loading':
      return 'Cargando perfiles de la nube…';
    case 'saving':
      return 'Guardando cambios…';
    case 'synced':
      return 'Sincronizado en tu cuenta de Google';
    case 'error':
      return 'Error al sincronizar';
    default:
      return 'Guardado en este dispositivo';
  }
}

export function AccountControl({
  user,
  authStatus,
  isSigningIn,
  syncStatus,
  onSignIn,
  onSignOut,
}: AccountControlProps) {
  const prefersReducedMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarFailed(false);
    setMenuOpen(false);
  }, [user?.uid, user?.photoURL]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  if (authStatus === 'loading') {
    return (
      <div
        aria-hidden="true"
        className="h-9 w-28 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse shrink-0"
      />
    );
  }

  if (!user) {
    return (
      <motion.button
        type="button"
        onClick={onSignIn}
        disabled={isSigningIn}
        whileTap={
          isSigningIn || prefersReducedMotion ? undefined : { scale: 0.96 }
        }
        transition={SPRING_TACTILE}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-wait whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {isSigningIn ? (
          <Loader2
            className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400"
            aria-hidden="true"
          />
        ) : (
          <GoogleMark />
        )}
        <span>{isSigningIn ? 'Conectando…' : 'Iniciar sesión'}</span>
      </motion.button>
    );
  }

  const initials = getUserInitials(user);
  const firstName = getFirstName(user);
  const fullName = user.displayName || firstName;
  const showPhoto = Boolean(user.photoURL) && !avatarFailed;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <motion.button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
        transition={SPRING_TACTILE}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-label={`Cuenta de ${fullName}`}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-1.5 pr-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {showPhoto ? (
          <img
            src={user.photoURL!}
            alt={fullName}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            className="h-6 w-6 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
        ) : (
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[11px] font-semibold text-white shrink-0">
            {initials}
          </span>
        )}
        <span className="hidden sm:inline max-w-[110px] truncate">
          {firstName}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${
            menuOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </motion.button>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            role="menu"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -4, scale: 0.98 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -4, scale: 0.98 }
            }
            transition={
              prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
            }
            className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg z-50 overflow-hidden"
          >
            <div className="px-4 py-3.5 space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {fullName}
              </p>
              {user.email && (
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              )}
              <p
                className={`pt-1 text-xs ${
                  syncStatus === 'error'
                    ? 'text-rose-600 dark:text-rose-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {getSyncLabel(syncStatus)}
              </p>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
