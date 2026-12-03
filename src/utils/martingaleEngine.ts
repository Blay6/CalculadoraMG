import type {
  CalculatedLevelRow,
  CalculationResult,
  ChipBreakdownItem,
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

  // First level: place initial chips directly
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

  const initialBet = parseCompactNumber(config.initialBetInput);
  const odds = config.twoDozensEnabled ? 1.5 : parseFloat(config.oddsInput);
  const maxLevels = Math.min(50, Math.max(5, Math.round(config.maxLevels || 15)));
  const x2Presses = Math.min(10, Math.max(1, Math.round(config.x2Presses || 1)));

  if (!Number.isFinite(initialBet) || initialBet <= 0) {
    return {
      rows: [],
      summary: null,
      validationError: 'Ingresa una apuesta inicial válida mayor que 0 (ej. 10, 500 o 1k).',
      warningMessage: null,
      zoneCounts: emptyCounts,
    };
  }

  if (!Number.isFinite(odds) || odds <= 1) {
    return {
      rows: [],
      summary: null,
      validationError: 'La cuota debe ser un número mayor a 1.0 (ej. 2.0 o 1.5).',
      warningMessage: null,
      zoneCounts: emptyCounts,
    };
  }

  let desiredProfit = NaN;
  if (config.safeProfitEnabled) {
    desiredProfit = parseCompactNumber(config.desiredProfitInput);
    if (!Number.isFinite(desiredProfit) || desiredProfit <= 0) {
      return {
        rows: [],
        summary: null,
        validationError: 'En Modo Ganancia Segura, ingresa una ganancia deseada mayor que 0.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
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
        validationError: 'En Cubrir el Cero, indica un umbral de pérdida válido mayor que 0.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
    if (!Number.isFinite(zeroPayout) || zeroPayout <= 0) {
      return {
        rows: [],
        summary: null,
        validationError: 'En Cubrir el Cero, el pago del Cero (1 a X) debe ser mayor que 0.',
        warningMessage: null,
        zoneCounts: emptyCounts,
      };
    }
  }

  const validChips = profile.chips
    .filter((c) => Number.isFinite(c) && c > 0)
    .sort((a, b) => a - b);
  const minChip = validChips.length > 0 ? validChips[0] : 1;

  const rows: CalculatedLevelRow[] = [];
  const zoneCounts: Record<RiskZone, number> = {
    extreme: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  let accumulatedLoss = 0;
  let previousBetPerPosition = 0;
  let previousTotalBet = 0;
  let warningMessage: string | null = null;

  for (let level = 1; level <= maxLevels; level++) {
    // Zero coverage ONLY runs when explicitly activated by the user
    let zeroBet = 0;
    if (
      config.coverZeroEnabled &&
      accumulatedLoss >= zeroThreshold - EPSILON
    ) {
      const rawZeroBet = accumulatedLoss / zeroPayout;
      zeroBet = roundUpToMinChip(rawZeroBet, minChip);
    }

    let rawBet: number;
    if (config.soloX2Enabled && level > 1) {
      rawBet = previousTotalBet * Math.pow(2, x2Presses);
    } else if (level === 1 && !config.safeProfitEnabled && zeroBet === 0) {
      rawBet = initialBet;
    } else {
      const targetProfit = config.safeProfitEnabled
        ? desiredProfit
        : initialBet * (odds - 1);
      rawBet = (accumulatedLoss + zeroBet + targetProfit) / (odds - 1);
    }

    if (!Number.isFinite(rawBet) || rawBet > 1e100) {
      warningMessage = `Se detuvo el cálculo en el nivel N${level - 1} al superar el límite numérico manejable.`;
      break;
    }

    let totalBet = roundUpToMinChip(rawBet, minChip);
    let betPerPosition = totalBet;

    if (config.twoDozensEnabled) {
      betPerPosition = roundUpToMinChip(totalBet / 2, minChip);
      totalBet = roundPrecision(betPerPosition * 2);
    }

    const totalRisk = roundPrecision(accumulatedLoss + totalBet + zeroBet);
    const grossProfit = totalBet * (odds - 1);
    const netProfit = roundPrecision(grossProfit - accumulatedLoss - zeroBet);

    const forcedX2 = config.soloX2Enabled && level > 1 ? x2Presses : null;
    const action = buildTableAction(
      betPerPosition,
      previousBetPerPosition,
      profile.hasX2,
      validChips,
      forcedX2
    );

    const zeroChips =
      zeroBet > 0 && validChips.length > 0
        ? solveChipBreakdown(zeroBet, validChips).items
        : [];

    let twoDozensGuide: TwoDozensGuide | null = null;
    if (config.twoDozensEnabled) {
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
        noExtraChipsNeeded: missingPerDozen <= 0.0001 && !action.isFirstLevel && !action.resetRequired,
      };
    }

    const zone = getInvertedRiskZone(level, maxLevels);
    zoneCounts[zone] += 1;

    rows.push({
      level,
      zone,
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

  if (rows.length === 0) {
    return {
      rows: [],
      summary: null,
      validationError: 'No se pudieron calcular niveles con los parámetros ingresados.',
      warningMessage,
      zoneCounts,
    };
  }

  const firstRow = rows[0];
  const lastRow = rows[rows.length - 1];
  const capitalMultiple =
    firstRow.totalBet > 0
      ? Math.round((lastRow.totalRisk / firstRow.totalBet) * 10) / 10
      : 0;

  return {
    rows,
    summary: {
      firstBet: firstRow.totalBet,
      lastBet: lastRow.totalBet,
      maxTotalRisk: lastRow.totalRisk,
      capitalMultiple,
    },
    validationError: null,
    warningMessage,
    zoneCounts,
  };
}
