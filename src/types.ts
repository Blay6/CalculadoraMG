export type RiskZone = 'extreme' | 'high' | 'medium' | 'low';

export type ThemeMode = 'light' | 'dark';

export type SyncStatus = 'local' | 'loading' | 'synced' | 'saving' | 'error';

export interface TableProfile {
  chips: number[];
  hasX2: boolean;
}

export type ProfilesMap = Record<string, TableProfile>;

export interface StrategyConfig {
  maxLevels: number;
  initialBetInput: string;
  oddsInput: string;
  savedCustomOdds: string;
  soloX2Enabled: boolean;
  x2Presses: number;
  twoDozensEnabled: boolean;
  safeProfitEnabled: boolean;
  desiredProfitInput: string;
  coverZeroEnabled: boolean;
  zeroThresholdInput: string;
  zeroPayoutInput: string;
}

export interface ChipBreakdownItem {
  chipValue: number;
  count: number;
}

export interface TableActionPlan {
  missingChipsConfig: boolean;
  isFirstLevel: boolean;
  resetRequired: boolean;
  baseOnTablePerPosition: number;
  x2Count: number;
  addedChips: ChipBreakdownItem[];
  initialOrResetChips: ChipBreakdownItem[];
  exactBreakdown: boolean;
}

export interface TwoDozensGuide {
  baseOnTableTotal: number;
  missingPerDozen: number;
  afterFirstDozen: number;
  afterSecondDozen: number;
  noExtraChipsNeeded: boolean;
}

export interface CalculatedLevelRow {
  level: number;
  zone: RiskZone;
  betPerPosition: number;
  totalBet: number;
  zeroBet: number;
  zeroChips: ChipBreakdownItem[];
  accumulatedLoss: number;
  totalRisk: number;
  netProfit: number;
  action: TableActionPlan;
  twoDozensGuide: TwoDozensGuide | null;
}

export interface PlanSummary {
  firstBet: number;
  lastBet: number;
  maxTotalRisk: number;
  capitalMultiple: number;
}

export interface CalculationResult {
  rows: CalculatedLevelRow[];
  summary: PlanSummary | null;
  validationError: string | null;
  warningMessage: string | null;
  zoneCounts: Record<RiskZone, number>;
}
