import type {
  CalculatedLevelRow,
  CalculationResult,
  ChipBreakdownItem,
  RiskBudgetMode,
  RiskZone,
  StrategyConfig,
  TableActionPlan,
  TableProfile,
  TwoDozensGuide,
} from '../types';

export interface ZoneMeta {
  label: string;
  shortLabel: string;
  description: string;
}

export const ZONE_ORDER: RiskZone[] = ['extreme', 'high', 'medium', 'low'];

export const ZONE_META: Record<RiskZone, ZoneMeta> = {
  extreme: {
    label: 'Zona de Riesgo Extremo',
    shortLabel: 'Riesgo Extremo',
    description: 'Niveles iniciales más bajos',
  },
  high: {
    label: 'Zona de Alto Riesgo',
    shortLabel: 'Alto Riesgo',
    description: 'Niveles bajos',
  },
  medium: {
    label: 'Zona de Precaución',
    shortLabel: 'Precaución',
    description: 'Niveles intermedios',
  },
  low: {
    label: 'Zona Segura',
    shortLabel: 'Zona Segura',
    description: 'Niveles más altos',
  },
};

const EPSILON = 1e-9;

function roundPrecision(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) return value;
  if (Math.abs(value) >= 1e11) return value;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Parses compact user numeric inputs such as "500", "2.5k", "2,5k", "1.2M", "1,500".
 */
export function parseCompactNumber(valStr: string): number {
  if (valStr == null) return NaN;
  let cleaned = String(valStr).trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) return NaN;

  // Support Spanish decimal comma (e.g. "2,5k" or "1,5") while keeping "1,500" as thousands
  if (/^-?\d+,\d{1,2}[kmbt]?$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  let multiplier = 1;
  const suffix = cleaned.slice(-1);
  if (suffix === 'k') {
    multiplier = 1e3;
    cleaned = cleaned.slice(0, -1);
  } else if (suffix === 'm') {
    multiplier = 1e6;
    cleaned = cleaned.slice(0, -1);
  } else if (suffix === 'b') {
    multiplier = 1e9;
    cleaned = cleaned.slice(0, -1);
  } else if (suffix === 't') {
    multiplier = 1e12;
    cleaned = cleaned.slice(0, -1);
  }

  if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(cleaned)) {
    return NaN;
  }

  const parsed = Number(cleaned) * multiplier;
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Formats numbers cleanly with compact suffixes (k, M, B, T) so even 50-level progressions remain legible.
 */
export function formatCompactNumber(num: number): string {
  if (num == null || !Number.isFinite(num)) return '-';
  const normalized = Math.abs(num) < 1e-7 ? 0 : num;
  if (normalized === 0) return '0';

  const abs = Math.abs(normalized);
  const sign = normalized < 0 ? '-' : '';

  const formatScaled = (val: number, suffix: string) => {
    const rounded = Math.round(val * 100) / 100;
    return `${sign}${rounded}${suffix}`;
  };

  if (abs >= 1e15) {
    return `${sign}${abs.toExponential(2).replace('+', '')}`;
  }
  if (abs >= 1e12) return formatScaled(abs / 1e12, 'T');
  if (abs >= 1e9) return formatScaled(abs / 1e9, 'B');
  if (abs >= 1e6) return formatScaled(abs / 1e6, 'M');
  if (abs >= 1e3) return formatScaled(abs / 1e3, 'k');

  return `${sign}${Math.round(abs * 100) / 100}`;
}

export function formatExactNumber(num: number): string {
  if (num == null || !Number.isFinite(num)) return '-';
  if (Math.abs(num) >= 1e15) return num.toExponential(3);
  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2,
  }).format(Math.abs(num) < 1e-7 ? 0 : num);
}

/**
 * Inverted Risk Classification:
 * Lowest levels (starting at N1) => Risk / Extreme Risk Zone
 * Highest levels (approaching Nmax) => Safe Zone
 */
export function getInvertedRiskZone(level: number, totalLevels: number): RiskZone {
  const safeTotal = Math.max(1, totalLevels);
  const progress = safeTotal <= 1 ? 0 : (level - 1) / (safeTotal - 1);
  if (progress < 0.15) return 'extreme';
  if (progress < 0.35) return 'high';
  if (progress < 0.6) return 'medium';
  return 'low';
}

function roundUpToMinChip(value: number, minChip: number): number {
  if (minChip <= 0) return roundPrecision(value);
  const steps = Math.ceil(value / minChip - EPSILON);
  return roundPrecision(Math.max(1, steps) * minChip);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const temp = y;
    y = x % y;
    x = temp;
  }
  return x || 1;
}

/**
 * Hybrid exact chip breakdown solver (peels large chips + exact DP on tail)
 * so combinations like chips [20, 50] -> 60 solve accurately as 3x 20, while staying O(1) for huge numbers.
 */
export function solveChipBreakdown(
  amount: number,
  chipsArray: number[]
): { items: ChipBreakdownItem[]; exact: boolean } {
  const cleanAmount = roundPrecision(amount, 2);
  if (cleanAmount <= 0) {
    return { items: [], exact: true };
  }

  const uniqueChips = Array.from(
    new Set(chipsArray.filter((c) => Number.isFinite(c) && c > 0).map((c) => roundPrecision(c, 2)))
  ).sort((a, b) => b - a);

  if (uniqueChips.length === 0) {
    return { items: [], exact: false };
  }

  // Fast path for astronomical amounts (e.g. level 45-50) to avoid integer scaling overflow
  if (cleanAmount > 1e12) {
    const largestChip = uniqueChips[0];
    const count = Math.round(cleanAmount / largestChip);
    return {
      items: count > 0 ? [{ chipValue: largestChip, count }] : [],
      exact: true,
    };
  }

  // Scale to integers (up to 2 decimal places)
  const scale = 100;
  const scaledChips = uniqueChips.map((c) => Math.round(c * scale));
  const scaledAmount = Math.round(cleanAmount * scale);

  const maxChip = scaledChips[0];
  let preCount = 0;
  let tailAmount = scaledAmount;

  if (tailAmount > maxChip * 40) {
    preCount = Math.floor((tailAmount - maxChip * 20) / maxChip);
    tailAmount -= preCount * maxChip;
  }

  const chipCounts = new Map<number, number>();
  if (preCount > 0) {
    chipCounts.set(uniqueChips[0], preCount);
  }

  // Attempt exact minimum-chip DP on reduced tail
  let solvedTail = false;
  let commonDiv = tailAmount;
  for (const sc of scaledChips) {
    commonDiv = gcd(commonDiv, sc);
  }
  const reducedTarget = Math.round(tailAmount / commonDiv);
  const reducedCoins = scaledChips.map((sc) => Math.round(sc / commonDiv));

  if (reducedTarget === 0) {
    solvedTail = true;
  } else if (reducedTarget <= 2500) {
    const dp = new Int32Array(reducedTarget + 1).fill(1e9);
    const parentCoin = new Int32Array(reducedTarget + 1).fill(-1);
    dp[0] = 0;

    // Iterate from largest coin to smallest so ties naturally prefer larger denominations
    for (let cIdx = 0; cIdx < reducedCoins.length; cIdx++) {
      const coin = reducedCoins[cIdx];
      if (coin <= 0) continue;
      for (let v = coin; v <= reducedTarget; v++) {
        if (dp[v - coin] + 1 < dp[v]) {
          dp[v] = dp[v - coin] + 1;
          parentCoin[v] = cIdx;
        }
      }
    }

    if (dp[reducedTarget] < 1e9) {
      let cur = reducedTarget;
      while (cur > 0) {
        const cIdx = parentCoin[cur];
        if (cIdx < 0) break;
        const originalChip = uniqueChips[cIdx];
        chipCounts.set(originalChip, (chipCounts.get(originalChip) ?? 0) + 1);
        cur -= reducedCoins[cIdx];
      }
      solvedTail = cur === 0;
    }
  }

  // Fallback to greedy if tail exceeded DP bound or wasn't exact
  if (!solvedTail) {
    let remaining = tailAmount;
    for (let i = 0; i < scaledChips.length; i++) {
      const sc = scaledChips[i];
      if (remaining >= sc) {
        const count = Math.floor(remaining / sc);
        const originalChip = uniqueChips[i];
        chipCounts.set(originalChip, (chipCounts.get(originalChip) ?? 0) + count);
        remaining -= count * sc;
      }
    }
    solvedTail = remaining === 0;
  }

  const items: ChipBreakdownItem[] = Array.from(chipCounts.entries())
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[0] - a[0])
    .map(([chipValue, count]) => ({ chipValue, count }));

  return { items, exact: solvedTail };
}

function buildEmptyAction(): TableActionPlan {
  return {
    missingChipsConfig: false,
    isFirstLevel: false,
    resetRequired: false,
    baseOnTablePerPosition: 0,
    x2Count: 0,
    addedChips: [],
    initialOrResetChips: [],
    exactBreakdown: true,
  };
}

function buildTableAction(
  target: number,
  previousTarget: number,
  hasX2: boolean,
  chipsArray: number[],
  forcedX2Presses: number | null
): TableActionPlan {
  if (chipsArray.length === 0) {
    return {
      missingChipsConfig: true,
      isFirstLevel: previousTarget === 0,
      resetRequired: false,
      baseOnTablePerPosition: 0,
      x2Count: 0,
      addedChips: [],
      initialOrResetChips: [],
      exactBreakdown: false,
    };
  }

  // First active level: place initial chips directly
  if (previousTarget <= 0) {
    const initial = solveChipBreakdown(target, chipsArray);
    return {
      missingChipsConfig: false,
      isFirstLevel: true,
      resetRequired: false,
      baseOnTablePerPosition: 0,
      x2Count: 0,
      addedChips: [],
      initialOrResetChips: initial.items,
      exactBreakdown: initial.exact,
    };
  }

  // If target decreased compared to previous bet on table, reset and place fresh chips
  if (target < previousTarget - 0.0001) {
    const resetSolution = solveChipBreakdown(target, chipsArray);
    return {
      missingChipsConfig: false,
      isFirstLevel: false,
      resetRequired: true,
      baseOnTablePerPosition: 0,
      x2Count: 0,
      addedChips: [],
      initialOrResetChips: resetSolution.items,
      exactBreakdown: resetSolution.exact,
    };
  }

  let currentOnTable = previousTarget;
  let x2Count = 0;

  if (forcedX2Presses !== null && forcedX2Presses > 0) {
    const projected = previousTarget * Math.pow(2, forcedX2Presses);
    if (projected <= target + 0.001) {
      currentOnTable = projected;
      x2Count = forcedX2Presses;
    } else {
      const resetSolution = solveChipBreakdown(target, chipsArray);
      return {
        missingChipsConfig: false,
        isFirstLevel: false,
        resetRequired: true,
        baseOnTablePerPosition: 0,
        x2Count: 0,
        addedChips: [],
        initialOrResetChips: resetSolution.items,
        exactBreakdown: resetSolution.exact,
      };
    }
  } else if (hasX2) {
    while (currentOnTable * 2 <= target + 0.001) {
      currentOnTable = roundPrecision(currentOnTable * 2);
      x2Count += 1;
    }
  }

  const difference = roundPrecision(target - currentOnTable);

  if (difference > 0.0001) {
    const addition = solveChipBreakdown(difference, chipsArray);
    if (addition.exact && addition.items.length > 0) {
      return {
        missingChipsConfig: false,
        isFirstLevel: false,
        resetRequired: false,
        baseOnTablePerPosition: currentOnTable,
        x2Count,
        addedChips: addition.items,
        initialOrResetChips: [],
        exactBreakdown: true,
      };
    }

    // If difference cannot be made cleanly with available chips, reset and place full target
    const resetSolution = solveChipBreakdown(target, chipsArray);
    return {
      missingChipsConfig: false,
      isFirstLevel: false,
      resetRequired: true,
      baseOnTablePerPosition: 0,
      x2Count: 0,
      addedChips: [],
      initialOrResetChips: resetSolution.items,
      exactBreakdown: resetSolution.exact,
    };
  }

  return {
    missingChipsConfig: false,
    isFirstLevel: false,
    resetRequired: false,
    baseOnTablePerPosition: currentOnTable,
    x2Count,
    addedChips: [],
    initialOrResetChips: [],
    exactBreakdown: true,
  };
}

interface SimulationParams {
  startLevel: number;
  maxLevels: number;
  baseBet: number;
  odds: number;
  x2Presses: number;
  minChip: number;
  validChips: number[];
  hasX2: boolean;
  soloX2Enabled: boolean;
  twoDozensEnabled: boolean;
  safeProfitEnabled: boolean;
  coverZeroEnabled: boolean;
  zeroThreshold: number;
  zeroPayout: number;
  budgetAmount: number | null;
  includeTableActions: boolean;
}

interface SimulationOutput {
  activeRows: CalculatedLevelRow[];
  finalTotalRisk: number;
  overflowedAtLevel: number | null;
}

function simulateActiveProgression(params: SimulationParams): SimulationOutput {
  const {
    startLevel,
    maxLevels,
    baseBet,
    odds,
    x2Presses,
    minChip,
    validChips,
    hasX2,
    soloX2Enabled,
    twoDozensEnabled,
    safeProfitEnabled,
    coverZeroEnabled,
    zeroThreshold,
    zeroPayout,
    budgetAmount,
    includeTableActions,
  } = params;

  const activeRows: CalculatedLevelRow[] = [];
  let accumulatedLoss = 0;
  let previousBetPerPosition = 0;
  let previousTotalBet = 0;
  let overflowedAtLevel: number | null = null;
  let finalTotalRisk = 0;

  for (let level = startLevel; level <= maxLevels; level++) {
    const stepIndex = level - startLevel + 1;

    // Zero coverage ONLY runs when explicitly activated by the user
    let zeroBet = 0;
    if (coverZeroEnabled && accumulatedLoss >= zeroThreshold - EPSILON) {
      const rawZeroBet = accumulatedLoss / zeroPayout;
      zeroBet = roundUpToMinChip(rawZeroBet, minChip);
    }

    let totalBet: number;
    let betPerPosition: number;

    if (soloX2Enabled && stepIndex > 1) {
      const rawBet = previousTotalBet * Math.pow(2, x2Presses);
      if (!Number.isFinite(rawBet) || rawBet > 1e100) {
        overflowedAtLevel = level;
        break;
      }
      totalBet = roundUpToMinChip(rawBet, minChip);
      betPerPosition = totalBet;
      if (twoDozensEnabled) {
        betPerPosition = roundUpToMinChip(totalBet / 2, minChip);
        totalBet = roundPrecision(betPerPosition * 2);
      }
    } else if (stepIndex === 1 && zeroBet === 0) {
      // First active level ALWAYS starts from Apuesta inicial base (never minChip)
      if (!Number.isFinite(baseBet) || baseBet > 1e100) {
        overflowedAtLevel = level;
        break;
      }
      totalBet = roundUpToMinChip(baseBet, minChip);
      betPerPosition = totalBet;
      if (twoDozensEnabled) {
        betPerPosition = roundUpToMinChip(totalBet / 2, minChip);
        totalBet = roundPrecision(betPerPosition * 2);
      }
    } else if (safeProfitEnabled) {
      // Safe Profit Mode on recovery levels: recover accumulatedLoss + zeroBet with strictly positive profit (> 0)
      const breakEvenRaw = (accumulatedLoss + zeroBet) / (odds - 1);
      if (!Number.isFinite(breakEvenRaw) || breakEvenRaw > 1e100) {
        overflowedAtLevel = level;
        break;
      }
      const stepUnit = minChip > 0 ? minChip : 0.01;
      if (twoDozensEnabled) {
        const breakEvenPerPosition = breakEvenRaw / 2;
        const stepsPerPos =
          minChip > 0
            ? Math.max(1, Math.floor(breakEvenPerPosition / minChip + EPSILON) + 1)
            : 1;
        betPerPosition =
          minChip > 0
            ? roundPrecision(stepsPerPos * minChip)
            : roundPrecision(breakEvenPerPosition + stepUnit);
        totalBet = roundPrecision(betPerPosition * 2);
        let guard = 0;
        while (
          guard < 8 &&
          roundPrecision(totalBet * (odds - 1) - accumulatedLoss - zeroBet) <= 0
        ) {
          const nextBetPerPos = roundPrecision(betPerPosition + stepUnit);
          if (nextBetPerPos <= betPerPosition) break;
          betPerPosition = nextBetPerPos;
          totalBet = roundPrecision(betPerPosition * 2);
          guard += 1;
        }
      } else {
        const steps =
          minChip > 0
            ? Math.max(1, Math.floor(breakEvenRaw / minChip + EPSILON) + 1)
            : 1;
        totalBet =
          minChip > 0
            ? roundPrecision(steps * minChip)
            : roundPrecision(breakEvenRaw + stepUnit);
        let guard = 0;
        while (
          guard < 8 &&
          roundPrecision(totalBet * (odds - 1) - accumulatedLoss - zeroBet) <= 0
        ) {
          const nextTotalBet = roundPrecision(totalBet + stepUnit);
          if (nextTotalBet <= totalBet) break;
          totalBet = nextTotalBet;
          guard += 1;
        }
        betPerPosition = totalBet;
      }
    } else {
      const targetProfit = baseBet * (odds - 1);
      const rawBet = (accumulatedLoss + zeroBet + targetProfit) / (odds - 1);
      if (!Number.isFinite(rawBet) || rawBet > 1e100) {
        overflowedAtLevel = level;
        break;
      }
      totalBet = roundUpToMinChip(rawBet, minChip);
      betPerPosition = totalBet;
      if (twoDozensEnabled) {
        betPerPosition = roundUpToMinChip(totalBet / 2, minChip);
        totalBet = roundPrecision(betPerPosition * 2);
      }
    }

    const totalRisk = roundPrecision(accumulatedLoss + totalBet + zeroBet);
    const grossProfit = totalBet * (odds - 1);
    const netProfit = roundPrecision(grossProfit - accumulatedLoss - zeroBet);
    finalTotalRisk = totalRisk;

    if (!includeTableActions) {
      // Lightweight pass for binary search optimization
      accumulatedLoss = roundPrecision(accumulatedLoss + totalBet + zeroBet);
      previousBetPerPosition = betPerPosition;
      previousTotalBet = totalBet;
      continue;
    }

    const forcedX2 = soloX2Enabled && stepIndex > 1 ? x2Presses : null;
    const action = buildTableAction(
      betPerPosition,
      previousBetPerPosition,
      hasX2,
      validChips,
      forcedX2
    );

    const zeroChips =
      zeroBet > 0 && validChips.length > 0
        ? solveChipBreakdown(zeroBet, validChips).items
        : [];

    let twoDozensGuide: TwoDozensGuide | null = null;
    if (twoDozensEnabled) {
      const basePerDozen =
        action.isFirstLevel || action.resetRequired
          ? 0
          : action.baseOnTablePerPosition;
      const baseOnTableTotal = roundPrecision(basePerDozen * 2);
      const missingPerDozen = Math.max(
        0,
        roundPrecision(betPerPosition - basePerDozen)
      );
      const afterFirstDozen = roundPrecision(baseOnTableTotal + missingPerDozen);
      const afterSecondDozen = roundPrecision(afterFirstDozen + missingPerDozen);

      twoDozensGuide = {
        baseOnTableTotal,
        missingPerDozen,
        afterFirstDozen,
        afterSecondDozen,
        noExtraChipsNeeded:
          missingPerDozen <= 0.0001 &&
          !action.isFirstLevel &&
          !action.resetRequired,
      };
    }

    const zone = getInvertedRiskZone(level, maxLevels);
    const exceedsBudget =
      budgetAmount !== null && totalRisk > budgetAmount + EPSILON;

    activeRows.push({
      level,
      zone,
      isSkipped: false,
      isStartLevel: stepIndex === 1,
      exceedsBudget,
      betPerPosition,
      totalBet,
      zeroBet,
      zeroChips,
      accumulatedLoss: roundPrecision(accumulatedLoss),
      totalRisk,
      netProfit,
      action,
      twoDozensGuide,
    });

    accumulatedLoss = roundPrecision(accumulatedLoss + totalBet + zeroBet);
    previousBetPerPosition = betPerPosition;
    previousTotalBet = totalBet;
  }

  return {
    activeRows,
    finalTotalRisk,
    overflowedAtLevel,
  };
}

export function calculateMartingalePlan(
  config: StrategyConfig,
  profile: TableProfile
): CalculationResult {
  const emptyCounts: Record<RiskZone, number> = {
    extreme: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  const maxLevels = Math.min(50, Math.max(5, Math.round(config.maxLevels || 15)));
  const startLevel = Math.min(
    maxLevels,
    Math.max(1, Math.round(config.startLevel || 1))
  );
  const x2Presses = Math.min(10, Math.max(1, Math.round(config.x2Presses || 1)));
  const odds = config.twoDozensEnabled ? 1.5 : parseFloat(config.oddsInput);
  const budgetMode: RiskBudgetMode =
    config.riskBudgetMode === 'fit_bet' ? 'fit_bet' : 'cap_levels';

  const trimmedBudget = (config.maxTotalRiskInput ?? '').trim();
  let budgetAmount: number | null = null;
  if (trimmedBudget !== '') {
    const parsedBudget = parseCompactNumber(trimmedBudget);
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      return {
        rows: [],
        summary: null,
        validationError:
          'El dinero total a arriesgar debe ser un número mayor que 0 (ej. 5k o 50k), o déjalo vacío para sin límite.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
    budgetAmount = parsedBudget;
  }

  const isAutoFitBet = budgetAmount !== null && budgetMode === 'fit_bet';
  const initialBet = parseCompactNumber(config.initialBetInput);

  if (!isAutoFitBet && (!Number.isFinite(initialBet) || initialBet <= 0)) {
    return {
      rows: [],
      summary: null,
      validationError:
        'Ingresa una apuesta inicial válida mayor que 0 (ej. 10, 500 o 1k).',
      warningMessage: null,
      zoneCounts: emptyCounts,
    };
  }

  if (!Number.isFinite(odds) || odds <= 1) {
    return {
      rows: [],
      summary: null,
      validationError:
        'La cuota debe ser un número mayor a 1.0 (ej. 2.0 o 1.5).',
      warningMessage: null,
      zoneCounts: emptyCounts,
    };
  }


  let zeroThreshold = NaN;
  let zeroPayout = NaN;
  if (config.coverZeroEnabled) {
    zeroThreshold = parseCompactNumber(config.zeroThresholdInput);
    zeroPayout = parseFloat(config.zeroPayoutInput);
    if (!Number.isFinite(zeroThreshold) || zeroThreshold <= 0) {
      return {
        rows: [],
        summary: null,
        validationError:
          'En Cubrir el Cero, indica un umbral de pérdida válido mayor que 0.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
    if (!Number.isFinite(zeroPayout) || zeroPayout <= 0) {
      return {
        rows: [],
        summary: null,
        validationError:
          'En Cubrir el Cero, el pago del Cero (1 a X) debe ser mayor que 0.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
  }

  const validChips = profile.chips
    .filter((c) => Number.isFinite(c) && c > 0)
    .sort((a, b) => a - b);
  const minChip = validChips.length > 0 ? validChips[0] : 1;

  let effectiveBaseBet = Number.isFinite(initialBet) && initialBet > 0 ? initialBet : minChip;
  let calculatedBaseBet: number | null = null;
  let warningMessage: string | null = null;

  // Auto-calculate optimal base bet when budget is active in "fit_bet" mode
  if (isAutoFitBet && budgetAmount !== null) {
    const betStep = config.twoDozensEnabled ? roundPrecision(minChip * 2) : minChip;
    const baseSimArgs: Omit<SimulationParams, 'baseBet' | 'includeTableActions'> = {
      startLevel,
      maxLevels,
      odds,
      x2Presses,
      minChip,
      validChips,
      hasX2: profile.hasX2,
      soloX2Enabled: config.soloX2Enabled,
      twoDozensEnabled: config.twoDozensEnabled,
      safeProfitEnabled: config.safeProfitEnabled,
      coverZeroEnabled: config.coverZeroEnabled,
      zeroThreshold,
      zeroPayout,
      budgetAmount,
    };

    const maxSteps = Math.max(1, Math.floor(budgetAmount / betStep));
    const minCheck = simulateActiveProgression({
      ...baseSimArgs,
      baseBet: betStep,
      includeTableActions: false,
    });

    if (
      minCheck.overflowedAtLevel !== null ||
      minCheck.finalTotalRisk > budgetAmount + EPSILON
    ) {
      effectiveBaseBet = betStep;
      calculatedBaseBet = betStep;
      warningMessage = `Con la ficha mínima (${formatCompactNumber(minChip)}), el presupuesto de ${formatCompactNumber(budgetAmount)} no alcanza para cubrir los ${maxLevels - startLevel + 1} niveles (N${startLevel}–N${maxLevels}). Los niveles que exceden el límite se marcan en alerta.`;
    } else {
      let lo = 1;
      let hi = maxSteps;
      while (lo < hi) {
        const mid = Math.floor((lo + hi + 1) / 2);
        const candidateBet = roundPrecision(mid * betStep);
        const sim = simulateActiveProgression({
          ...baseSimArgs,
          baseBet: candidateBet,
          includeTableActions: false,
        });
        if (
          sim.overflowedAtLevel === null &&
          sim.finalTotalRisk <= budgetAmount + EPSILON
        ) {
          lo = mid;
        } else {
          hi = mid - 1;
        }
      }

      effectiveBaseBet = roundPrecision(lo * betStep);
      calculatedBaseBet = effectiveBaseBet;
    }
  }

  // Build skipped rows before startLevel (N1 .. N{startLevel - 1})
  const rows: CalculatedLevelRow[] = [];
  const zoneCounts: Record<RiskZone, number> = {
    extreme: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  for (let level = 1; level < startLevel; level++) {
    const zone = getInvertedRiskZone(level, maxLevels);
    zoneCounts[zone] += 1;
    rows.push({
      level,
      zone,
      isSkipped: true,
      isStartLevel: false,
      exceedsBudget: false,
      betPerPosition: 0,
      totalBet: 0,
      zeroBet: 0,
      zeroChips: [],
      accumulatedLoss: 0,
      totalRisk: 0,
      netProfit: 0,
      action: buildEmptyAction(),
      twoDozensGuide: null,
    });
  }

  // Run full simulation for active range (startLevel .. maxLevels)
  const simResult = simulateActiveProgression({
    startLevel,
    maxLevels,
    baseBet: effectiveBaseBet,
    odds,
    x2Presses,
    minChip,
    validChips,
    hasX2: profile.hasX2,
    soloX2Enabled: config.soloX2Enabled,
    twoDozensEnabled: config.twoDozensEnabled,
    safeProfitEnabled: config.safeProfitEnabled,
    coverZeroEnabled: config.coverZeroEnabled,
    zeroThreshold,
    zeroPayout,
    budgetAmount,
    includeTableActions: true,
  });

  if (simResult.overflowedAtLevel !== null && !warningMessage) {
    warningMessage = `Se detuvo el cálculo en el nivel N${simResult.overflowedAtLevel - 1} al superar el límite numérico manejable.`;
  }

  for (const activeRow of simResult.activeRows) {
    zoneCounts[activeRow.zone] += 1;
    rows.push(activeRow);
  }

  const activeRows = simResult.activeRows;
  if (activeRows.length === 0) {
    return {
      rows: [],
      summary: null,
      validationError:
        'No se pudieron calcular niveles con los parámetros ingresados.',
      warningMessage,
      zoneCounts,
    };
  }

  const firstActiveRow = activeRows[0];
  const lastActiveRow = activeRows[activeRows.length - 1];

  const withinBudgetRows =
    budgetAmount !== null
      ? activeRows.filter((r) => !r.exceedsBudget)
      : activeRows;

  const summaryLastRow =
    budgetAmount !== null && withinBudgetRows.length > 0
      ? withinBudgetRows[withinBudgetRows.length - 1]
      : lastActiveRow;

  const lastAffordableLevel =
    budgetAmount !== null
      ? withinBudgetRows.length > 0
        ? withinBudgetRows[withinBudgetRows.length - 1].level
        : null
      : lastActiveRow.level;

  const budgetRemaining =
    budgetAmount !== null
      ? withinBudgetRows.length > 0
        ? roundPrecision(budgetAmount - summaryLastRow.totalRisk)
        : roundPrecision(budgetAmount - firstActiveRow.totalRisk)
      : null;

  if (
    budgetAmount !== null &&
    budgetMode === 'cap_levels' &&
    withinBudgetRows.length === 0 &&
    !warningMessage
  ) {
    warningMessage = `Tu apuesta inicial (${formatCompactNumber(firstActiveRow.totalBet)}) supera el capital total a arriesgar (${formatCompactNumber(budgetAmount)}). Reduce la apuesta base o cambia al modo «Ajustar apuesta base».`;
  }

  const capitalMultiple =
    firstActiveRow.totalBet > 0
      ? Math.round((summaryLastRow.totalRisk / firstActiveRow.totalBet) * 10) / 10
      : 0;

  return {
    rows,
    summary: {
      firstBet: firstActiveRow.totalBet,
      lastBet: summaryLastRow.totalBet,
      maxTotalRisk: summaryLastRow.totalRisk,
      capitalMultiple,
      startLevel,
      endLevel: lastActiveRow.level,
      activeLevelCount: activeRows.length,
      budgetAmount,
      budgetMode,
      withinBudgetCount: withinBudgetRows.length,
      lastAffordableLevel,
      budgetRemaining,
      calculatedBaseBet: isAutoFitBet ? firstActiveRow.totalBet : calculatedBaseBet,
    },
    validationError: null,
    warningMessage,
    zoneCounts,
  };
}
