import type { ProfilesMap, StrategyConfig, ThemeMode } from '../types';

export const PROFILES_STORAGE_KEY = 'martingaleProfiles';
const CURRENT_PROFILE_KEY = 'martingaleCurrentProfile';
const TAB_LOCAL_PROFILE_KEY = 'martingaleTabLocalProfile';
const TAB_CLOUD_PROFILE_ID_KEY = 'martingaleTabCloudProfileId';
export const LAST_RENAME_STORAGE_KEY = 'martingaleLastProfileRename';
const THEME_KEY = 'martingaleTheme';
const STRATEGY_KEY = 'martingaleStrategyConfig';

export const DEFAULT_STRATEGY: StrategyConfig = {
  maxLevels: 15,
  startLevel: 1,
  initialBetInput: '1k',
  maxTotalRiskInput: '',
  riskBudgetMode: 'cap_levels',
  oddsInput: '2.0',
  savedCustomOdds: '2.0',
  soloX2Enabled: false,
  x2Presses: 1,
  twoDozensEnabled: false,
  safeProfitEnabled: false,
  coverZeroEnabled: false,
  zeroThresholdInput: '1k',
  zeroPayoutInput: '35',
};

export const DEFAULT_PROFILES: ProfilesMap = {
  'Por Defecto': {
    chips: [1, 5, 25, 100, 500, 1000],
    hasX2: true,
    strategy: { ...DEFAULT_STRATEGY },
  },
};

export function sanitizeStrategyConfig(raw: unknown): StrategyConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STRATEGY };
  const parsed = raw as Record<string, unknown>;
  const maxLevels = Math.min(50, Math.max(5, Number(parsed.maxLevels) || 15));
  const startLevel = Math.min(
    maxLevels,
    Math.max(1, Math.round(Number(parsed.startLevel) || 1))
  );
  return {
    maxLevels,
    startLevel,
    initialBetInput:
      typeof parsed.initialBetInput === 'string'
        ? parsed.initialBetInput.slice(0, 32)
        : DEFAULT_STRATEGY.initialBetInput,
    maxTotalRiskInput:
      typeof parsed.maxTotalRiskInput === 'string'
        ? parsed.maxTotalRiskInput.slice(0, 32)
        : '',
    riskBudgetMode:
      parsed.riskBudgetMode === 'fit_bet' ? 'fit_bet' : 'cap_levels',
    oddsInput:
      typeof parsed.oddsInput === 'string'
        ? parsed.oddsInput.slice(0, 32)
        : DEFAULT_STRATEGY.oddsInput,
    savedCustomOdds:
      typeof parsed.savedCustomOdds === 'string'
        ? parsed.savedCustomOdds.slice(0, 32)
        : DEFAULT_STRATEGY.savedCustomOdds,
    soloX2Enabled: Boolean(parsed.soloX2Enabled),
    x2Presses: Math.min(10, Math.max(1, Number(parsed.x2Presses) || 1)),
    twoDozensEnabled: Boolean(parsed.twoDozensEnabled),
    safeProfitEnabled: Boolean(parsed.safeProfitEnabled),
    // Keep Cover Zero opt-in unless explicitly saved as true
    coverZeroEnabled: Boolean(parsed.coverZeroEnabled),
    zeroThresholdInput:
      typeof parsed.zeroThresholdInput === 'string'
        ? parsed.zeroThresholdInput.slice(0, 32)
        : DEFAULT_STRATEGY.zeroThresholdInput,
    zeroPayoutInput:
      typeof parsed.zeroPayoutInput === 'string'
        ? parsed.zeroPayoutInput.slice(0, 32)
        : DEFAULT_STRATEGY.zeroPayoutInput,
  };
}

export function loadStrategyConfig(): StrategyConfig {
  try {
    const raw = localStorage.getItem(STRATEGY_KEY);
    if (!raw) return { ...DEFAULT_STRATEGY };
    return sanitizeStrategyConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_STRATEGY };
  }
}

export function saveStrategyConfig(config: StrategyConfig): void {
  try {
    localStorage.setItem(STRATEGY_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}

export function loadProfiles(): ProfilesMap {
  const legacyStrategy = loadStrategyConfig();
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) {
      return {
        'Por Defecto': {
          chips: [1, 5, 25, 100, 500, 1000],
          hasX2: true,
          strategy: { ...legacyStrategy },
        },
      };
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        'Por Defecto': {
          chips: [1, 5, 25, 100, 500, 1000],
          hasX2: true,
          strategy: { ...legacyStrategy },
        },
      };
    }
    const sanitized: ProfilesMap = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (value && typeof value === 'object') {
        const record = value as {
          chips?: unknown;
          hasX2?: unknown;
          strategy?: unknown;
        };
        const chips = Array.isArray(record.chips)
          ? record.chips
              .map((c) => Number(c))
              .filter((c) => Number.isFinite(c) && c > 0)
              .sort((a, b) => a - b)
          : [1, 5, 25, 100, 500, 1000];
        sanitized[name] = {
          chips,
          hasX2: typeof record.hasX2 === 'boolean' ? record.hasX2 : true,
          strategy:
            record.strategy && typeof record.strategy === 'object'
              ? sanitizeStrategyConfig(record.strategy)
              : { ...legacyStrategy },
        };
      }
    }
    return Object.keys(sanitized).length > 0
      ? sanitized
      : {
          'Por Defecto': {
            chips: [1, 5, 25, 100, 500, 1000],
            hasX2: true,
            strategy: { ...legacyStrategy },
          },
        };
  } catch {
    return {
      'Por Defecto': {
        chips: [1, 5, 25, 100, 500, 1000],
        hasX2: true,
        strategy: { ...legacyStrategy },
      },
    };
  }
}

export function saveProfiles(profiles: ProfilesMap): void {
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadCurrentProfileName(profiles: ProfilesMap): string {
  try {
    const saved = localStorage.getItem(CURRENT_PROFILE_KEY);
    if (saved && profiles[saved]) return saved;
  } catch {
    // Ignore
  }
  return Object.keys(profiles)[0] || 'Por Defecto';
}

export function saveCurrentProfileName(name: string): void {
  try {
    localStorage.setItem(CURRENT_PROFILE_KEY, name);
  } catch {
    // Ignore
  }
}

export function loadTabLocalProfileName(profiles: ProfilesMap): string {
  try {
    const tabSaved = sessionStorage.getItem(TAB_LOCAL_PROFILE_KEY);
    if (tabSaved && profiles[tabSaved]) return tabSaved;
  } catch {
    // Ignore sessionStorage errors
  }
  const fallback = loadCurrentProfileName(profiles);
  try {
    sessionStorage.setItem(TAB_LOCAL_PROFILE_KEY, fallback);
  } catch {
    // Ignore
  }
  return fallback;
}

export function saveTabLocalProfileName(name: string): void {
  try {
    sessionStorage.setItem(TAB_LOCAL_PROFILE_KEY, name);
  } catch {
    // Ignore
  }
  // Keep localStorage updated only as initial default for newly opened future tabs
  saveCurrentProfileName(name);
}

export function loadTabCloudProfileId(): string | null {
  try {
    const saved = sessionStorage.getItem(TAB_CLOUD_PROFILE_ID_KEY);
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

export function saveTabCloudProfileId(profileId: string): void {
  try {
    sessionStorage.setItem(TAB_CLOUD_PROFILE_ID_KEY, profileId);
  } catch {
    // Ignore
  }
}

export function broadcastLocalProfileRename(from: string, to: string): void {
  try {
    localStorage.setItem(
      LAST_RENAME_STORAGE_KEY,
      JSON.stringify({ from, to, ts: Date.now() })
    );
  } catch {
    // Ignore
  }
}

export function readLastLocalProfileRename(): {
  from: string;
  to: string;
  ts: number;
} | null {
  try {
    const raw = localStorage.getItem(LAST_RENAME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      from?: unknown;
      to?: unknown;
      ts?: unknown;
    };
    if (
      typeof parsed.from === 'string' &&
      typeof parsed.to === 'string' &&
      typeof parsed.ts === 'number'
    ) {
      return { from: parsed.from, to: parsed.to, ts: parsed.ts };
    }
  } catch {
    // Ignore
  }
  return null;
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}
