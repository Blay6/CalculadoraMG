import { useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AlertCircle, X } from 'lucide-react';
import { FluidMobileSheet } from './components/FluidMobileSheet';
import { Header } from './components/Header';
import { ResultsPanel } from './components/ResultsPanel';
import { SidebarPanel } from './components/SidebarPanel';
import { useAuth } from './context/AuthContext';
import { useSessionPersistence } from './hooks/useSessionPersistence';
import type { RiskZone, ThemeMode } from './types';
import { calculateMartingalePlan } from './utils/martingaleEngine';
import { loadTheme, saveTheme } from './utils/storage';

export default function App() {
  const {
    user,
    authStatus,
    isSigningIn,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOutUser,
  } = useAuth();

  const {
    profiles,
    currentProfileName,
    currentProfile,
    strategy,
    syncStatus,
    syncError,
    isCloudLoading,
    clearSyncError,
    handleSelectProfile,
    handleCreateProfile,
    handleRenameProfile,
    handleDeleteProfile,
    handleAddChip,
    handleRemoveChip,
    handleToggleHasX2,
    handleUpdateStrategy,
    handleToggleTwoDozens,
    handleResetStrategy: resetPersistedStrategy,
  } = useSessionPersistence(user, authStatus);

  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [zoneFilter, setZoneFilter] = useState<'all' | RiskZone>('all');
  const [activeLevel, setActiveLevel] = useState<number | null>(null);
  const [mobileConfigOpen, setMobileConfigOpen] = useState(false);
  const [isMaxLevelsLocked, setIsMaxLevelsLocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('martingaleTabLockMaxLevels') === '1';
    } catch {
      return false;
    }
  });
  const [isStartLevelLocked, setIsStartLevelLocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('martingaleTabLockStartLevel') === '1';
    } catch {
      return false;
    }
  });

  // Sync per-tab padlock states independently per Chrome tab
  useEffect(() => {
    try {
      sessionStorage.setItem(
        'martingaleTabLockMaxLevels',
        isMaxLevelsLocked ? '1' : '0'
      );
    } catch {
      // Ignore sessionStorage errors
    }
  }, [isMaxLevelsLocked]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        'martingaleTabLockStartLevel',
        isStartLevelLocked ? '1' : '0'
      );
    } catch {
      // Ignore sessionStorage errors
    }
  }, [isStartLevelLocked]);

  // Sync theme class on <html> (remains local per device)
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  const calculationResult = useMemo(
    () => calculateMartingalePlan(strategy, currentProfile),
    [strategy, currentProfile]
  );

  // Clear active row highlight if it exceeds calculated levels or becomes skipped
  useEffect(() => {
    if (
      activeLevel !== null &&
      !calculationResult.rows.some(
        (r) => r.level === activeLevel && !r.isSkipped
      )
    ) {
      setActiveLevel(null);
    }
  }, [activeLevel, calculationResult.rows]);

  // Reset zone filter if active zone has zero rows after changing startLevel
  useEffect(() => {
    if (
      zoneFilter !== 'all' &&
      calculationResult.zoneCounts[zoneFilter] === 0
    ) {
      setZoneFilter('all');
    }
  }, [zoneFilter, calculationResult.zoneCounts]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleResetStrategy = () => {
    resetPersistedStrategy({
      maxLevels: isMaxLevelsLocked ? strategy.maxLevels : undefined,
      startLevel: isStartLevelLocked ? strategy.startLevel : undefined,
    });
    setZoneFilter('all');
    setActiveLevel(null);
  };

  const handleGuardedUpdateStrategy: typeof handleUpdateStrategy = (patch) => {
    const nextPatch = { ...patch };
    if (isMaxLevelsLocked) {
      delete nextPatch.maxLevels;
    }
    if (isStartLevelLocked) {
      delete nextPatch.startLevel;
      if (
        nextPatch.maxLevels !== undefined &&
        nextPatch.maxLevels < strategy.startLevel
      ) {
        nextPatch.maxLevels = strategy.startLevel;
      }
    }
    if (Object.keys(nextPatch).length === 0) return;
    handleUpdateStrategy(nextPatch);
  };

  const handleToggleActiveLevel = (level: number) => {
    setActiveLevel((prev) => (prev === level ? null : level));
  };

  const activeBannerError = authError || syncError;

  const handleDismissBanner = () => {
    if (authError) clearAuthError();
    if (syncError) clearSyncError();
  };

  const handleSelectStartLevel = (level: number, bypassLock = false) => {
    if (isStartLevelLocked && !bypassLock) return;
    const clamped = Math.min(
      strategy.maxLevels,
      Math.max(1, Math.round(level))
    );
    const nextStart =
      clamped === strategy.startLevel && strategy.startLevel > 1 ? 1 : clamped;
    handleUpdateStrategy({ startLevel: nextStart });
  };

  const handleToggleMaxLevelsLock = () => {
    setIsMaxLevelsLocked((prev) => !prev);
  };

  const handleToggleStartLevelLock = () => {
    setIsStartLevelLocked((prev) => !prev);
  };

  const sidebarSharedProps = {
    profiles,
    currentProfileName,
    currentProfile,
    strategy,
    calculatedBaseBet: calculationResult.summary?.calculatedBaseBet ?? null,
    isMaxLevelsLocked,
    isStartLevelLocked,
    syncStatus,
    isCloudLoading,
    onSelectProfile: handleSelectProfile,
    onCreateProfile: handleCreateProfile,
    onRenameProfile: handleRenameProfile,
    onDeleteProfile: handleDeleteProfile,
    onAddChip: handleAddChip,
    onRemoveChip: handleRemoveChip,
    onToggleHasX2: handleToggleHasX2,
    onUpdateStrategy: handleGuardedUpdateStrategy,
    onToggleTwoDozens: handleToggleTwoDozens,
    onResetStrategy: handleResetStrategy,
    onToggleMaxLevelsLock: handleToggleMaxLevelsLock,
    onToggleStartLevelLock: handleToggleStartLevelLock,
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
        <Header
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenMobileConfig={() => setMobileConfigOpen(true)}
          user={user}
          authStatus={authStatus}
          isSigningIn={isSigningIn}
          syncStatus={syncStatus}
          onSignIn={() => {
            void signInWithGoogle();
          }}
          onSignOut={() => {
            void signOutUser();
          }}
        />

        {activeBannerError && (
          <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/35 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <span className="leading-relaxed">{activeBannerError}</span>
              </div>
              <button
                type="button"
                onClick={handleDismissBanner}
                aria-label="Cerrar aviso"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
            {/* Desktop sidebar (immediate 2-column visibility) */}
            <div className="hidden lg:block">
              <SidebarPanel {...sidebarSharedProps} idPrefix="desktop" />
            </div>

            <ResultsPanel
              result={calculationResult}
              strategy={strategy}
              isStartLevelLocked={isStartLevelLocked}
              zoneFilter={zoneFilter}
              onChangeZoneFilter={setZoneFilter}
              activeLevel={activeLevel}
              onToggleActiveLevel={handleToggleActiveLevel}
              onClearActiveLevel={() => setActiveLevel(null)}
              onSelectStartLevel={handleSelectStartLevel}
              onResetStartLevel={() =>
                handleGuardedUpdateStrategy({ startLevel: 1 })
              }
            />
          </div>
        </div>

        {/* Mobile / tablet direct-manipulation configuration sheet */}
        <FluidMobileSheet
          open={mobileConfigOpen}
          onClose={() => setMobileConfigOpen(false)}
          title="Perfil y estrategia"
        >
          <SidebarPanel {...sidebarSharedProps} idPrefix="mobile" />
        </FluidMobileSheet>
      </div>
    </MotionConfig>
  );
}
