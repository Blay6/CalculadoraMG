import { useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { FluidMobileSheet } from './components/FluidMobileSheet';
import { Header } from './components/Header';
import { ResultsPanel } from './components/ResultsPanel';
import { SidebarPanel } from './components/SidebarPanel';
import type { ProfilesMap, RiskZone, StrategyConfig, ThemeMode } from './types';
import { calculateMartingalePlan } from './utils/martingaleEngine';
import {
  DEFAULT_STRATEGY,
  loadCurrentProfileName,
  loadProfiles,
  loadStrategyConfig,
  loadTheme,
  saveCurrentProfileName,
  saveProfiles,
  saveStrategyConfig,
  saveTheme,
} from './utils/storage';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [profiles, setProfiles] = useState<ProfilesMap>(() => loadProfiles());
  const [currentProfileName, setCurrentProfileName] = useState<string>(() =>
    loadCurrentProfileName(loadProfiles())
  );
  const [strategy, setStrategy] = useState<StrategyConfig>(() =>
    loadStrategyConfig()
  );
  const [zoneFilter, setZoneFilter] = useState<'all' | RiskZone>('all');
  const [activeLevel, setActiveLevel] = useState<number | null>(null);
  const [mobileConfigOpen, setMobileConfigOpen] = useState(false);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveCurrentProfileName(currentProfileName);
  }, [currentProfileName]);

  useEffect(() => {
    saveStrategyConfig(strategy);
  }, [strategy]);

  const resolvedProfileName = profiles[currentProfileName]
    ? currentProfileName
    : Object.keys(profiles)[0];
  const currentProfile = profiles[resolvedProfileName] ?? {
    chips: [1, 5, 25, 100, 500, 1000],
    hasX2: true,
  };

  const calculationResult = useMemo(
    () => calculateMartingalePlan(strategy, currentProfile),
    [strategy, currentProfile]
  );

  // Clear active row highlight if it exceeds calculated levels
  useEffect(() => {
    if (
      activeLevel !== null &&
      !calculationResult.rows.some((r) => r.level === activeLevel)
    ) {
      setActiveLevel(null);
    }
  }, [activeLevel, calculationResult.rows]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSelectProfile = (name: string) => {
    if (profiles[name]) {
      setCurrentProfileName(name);
    }
  };

  const handleCreateProfile = (rawName: string): string | null => {
    const trimmed = rawName.trim();
    if (!trimmed) {
      return 'Ingresa un nombre válido para el nuevo perfil.';
    }
    const exists = Object.keys(profiles).some(
      (k) => k.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      return 'Ya existe un perfil con ese nombre.';
    }
    setProfiles((prev) => ({
      ...prev,
      [trimmed]: { chips: [10, 50, 100], hasX2: true },
    }));
    setCurrentProfileName(trimmed);
    return null;
  };

  const handleDeleteProfile = (name: string): string | null => {
    const keys = Object.keys(profiles);
    if (keys.length <= 1) {
      return 'No puedes eliminar el último perfil disponible.';
    }
    const nextProfiles = { ...profiles };
    delete nextProfiles[name];
    const nextKey = Object.keys(nextProfiles)[0];
    setProfiles(nextProfiles);
    setCurrentProfileName(nextKey);
    return null;
  };

  const handleAddChip = (value: number): string | null => {
    const rounded = Math.round(value * 100) / 100;
    if (currentProfile.chips.includes(rounded)) {
      return 'Esa ficha ya está añadida en este perfil.';
    }
    setProfiles((prev) => ({
      ...prev,
      [resolvedProfileName]: {
        ...currentProfile,
        chips: [...currentProfile.chips, rounded].sort((a, b) => a - b),
      },
    }));
    return null;
  };

  const handleRemoveChip = (value: number) => {
    setProfiles((prev) => ({
      ...prev,
      [resolvedProfileName]: {
        ...currentProfile,
        chips: currentProfile.chips.filter((c) => c !== value),
      },
    }));
  };

  const handleToggleHasX2 = (hasX2: boolean) => {
    setProfiles((prev) => ({
      ...prev,
      [resolvedProfileName]: {
        ...currentProfile,
        hasX2,
      },
    }));
  };

  const handleUpdateStrategy = (patch: Partial<StrategyConfig>) => {
    setStrategy((prev) => ({ ...prev, ...patch }));
  };

  const handleToggleTwoDozens = (enabled: boolean) => {
    setStrategy((prev) => {
      if (enabled) {
        return {
          ...prev,
          twoDozensEnabled: true,
          savedCustomOdds: prev.oddsInput || prev.savedCustomOdds || '2.0',
          oddsInput: '1.5',
        };
      }
      return {
        ...prev,
        twoDozensEnabled: false,
        oddsInput: prev.savedCustomOdds || '2.0',
      };
    });
  };

  const handleResetStrategy = () => {
    setStrategy({ ...DEFAULT_STRATEGY });
    setZoneFilter('all');
    setActiveLevel(null);
  };

  const handleToggleActiveLevel = (level: number) => {
    setActiveLevel((prev) => (prev === level ? null : level));
  };

  const sidebarSharedProps = {
    profiles,
    currentProfileName: resolvedProfileName,
    currentProfile,
    strategy,
    onSelectProfile: handleSelectProfile,
    onCreateProfile: handleCreateProfile,
    onDeleteProfile: handleDeleteProfile,
    onAddChip: handleAddChip,
    onRemoveChip: handleRemoveChip,
    onToggleHasX2: handleToggleHasX2,
    onUpdateStrategy: handleUpdateStrategy,
    onToggleTwoDozens: handleToggleTwoDozens,
    onResetStrategy: handleResetStrategy,
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
        <Header
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenMobileConfig={() => setMobileConfigOpen(true)}
        />

        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
            {/* Desktop sidebar (immediate 2-column visibility) */}
            <div className="hidden lg:block">
              <SidebarPanel {...sidebarSharedProps} idPrefix="desktop" />
            </div>

            <ResultsPanel
              result={calculationResult}
              strategy={strategy}
              zoneFilter={zoneFilter}
              onChangeZoneFilter={setZoneFilter}
              activeLevel={activeLevel}
              onToggleActiveLevel={handleToggleActiveLevel}
              onClearActiveLevel={() => setActiveLevel(null)}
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
