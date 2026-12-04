export type RiskZone = 'extreme' | 'high' | 'medium' | 'low';

export type ThemeMode = 'light' | 'dark';

export type SyncStatus = 'local' | 'loading' | 'synced' | 'saving' | 'error';

export type RiskBudgetMode = 'cap_levels' | 'fit_bet';

export interface TableProfile {
  chips: number[];
  hasX2: boolean;
  strategy?: StrategyConfig;
}

export type ProfilesMap = Record<string, TableProfile>;

export interface StrategyConfig {
  maxLevels: number;
  startLevel: number;
  initialBetInput: string;
  maxTotalRiskInput: string;
  riskBudgetMode: RiskBudgetMode;
  oddsInput: string;
  savedCustomOdds: string;
  soloX2Enabled: boolean;
  x2Presses: number;
  twoDozensEnabled: boolean;
  safeProfitEnabled: boolean;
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
  isSkipped: boolean;
  isStartLevel: boolean;
  exceedsBudget: boolean;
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
  startLevel: number;
  endLevel: number;
  activeLevelCount: number;
  budgetAmount: number | null;
  budgetMode: RiskBudgetMode;
  withinBudgetCount: number;
  lastAffordableLevel: number | null;
  budgetRemaining: number | null;
  calculatedBaseBet: number | null;
}

export interface CalculationResult {
  rows: CalculatedLevelRow[];
  summary: PlanSummary | null;
  validationError: string | null;
  warningMessage: string | null;
  zoneCounts: Record<RiskZone, number>;
}
