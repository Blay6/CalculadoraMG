import type { ProfilesMap, StrategyConfig, ThemeMode } from '../types';

const PROFILES_KEY = 'martingaleProfiles';
const CURRENT_PROFILE_KEY = 'martingaleCurrentProfile';
const THEME_KEY = 'martingaleTheme';
const STRATEGY_KEY = 'martingaleStrategyConfig';

export const DEFAULT_PROFILES: ProfilesMap = {
  'Por Defecto': {
    chips: [1, 5, 25, 100, 500, 1000],
    hasX2: true,
  },
};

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

export function loadProfiles(): ProfilesMap {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return { ...DEFAULT_PROFILES };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_PROFILES };
    }
    const sanitized: ProfilesMap = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (value && typeof value === 'object') {
        const record = value as { chips?: unknown; hasX2?: unknown };
        const chips = Array.isArray(record.chips)
          ? record.chips
              .map((c) => Number(c))
              .filter((c) => Number.isFinite(c) && c > 0)
              .sort((a, b) => a - b)
          : [1, 5, 25, 100, 500, 1000];
        sanitized[name] = {
          chips,
          hasX2: typeof record.hasX2 === 'boolean' ? record.hasX2 : true,
        };
      }
    }
    return Object.keys(sanitized).length > 0 ? sanitized : { ...DEFAULT_PROFILES };
  } catch {
    return { ...DEFAULT_PROFILES };
  }
}

export function saveProfiles(profiles: ProfilesMap): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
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

export function loadStrategyConfig(): StrategyConfig {
  try {
    const raw = localStorage.getItem(STRATEGY_KEY);
    if (!raw) return { ...DEFAULT_STRATEGY };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_STRATEGY };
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
