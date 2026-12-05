import { Fragment, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Flag,
  Lock,
  X,
} from 'lucide-react';
import type {
  CalculatedLevelRow,
  CalculationResult,
  ChipBreakdownItem,
  RiskZone,
  StrategyConfig,
} from '../types';
import {
  ZONE_META,
  ZONE_ORDER,
  formatCompactNumber,
  formatExactNumber,
} from '../utils/martingaleEngine';
import {
  REDUCED_CROSSFADE,
  SPRING_MATERIALIZE,
  SPRING_MOVE,
  SPRING_TACTILE,
} from '../utils/motionPresets';

interface ResultsPanelProps {
  result: CalculationResult;
  strategy: StrategyConfig;
  isStartLevelLocked: boolean;
  zoneFilter: 'all' | RiskZone;
  onChangeZoneFilter: (filter: 'all' | RiskZone) => void;
  activeLevel: number | null;
  onToggleActiveLevel: (level: number) => void;
  onClearActiveLevel: () => void;
  onSelectStartLevel: (level: number, bypassLock?: boolean) => void;
  onResetStartLevel?: () => void;
}

const ZONE_STYLES: Record<
  RiskZone,
  {
    separatorBg: string;
    separatorText: string;
    rowBg: string;
    levelText: string;
    riskText: string;
    pillBg: string;
    pillText: string;
    stickyBg: string;
  }
> = {
  extreme: {
    separatorBg: 'bg-violet-50/90 dark:bg-violet-950/40',
    separatorText: 'text-violet-800 dark:text-violet-300',
    rowBg:
      'bg-violet-50/35 dark:bg-violet-950/15 hover:bg-violet-50/70 dark:hover:bg-violet-950/30',
    stickyBg: 'bg-[#f8f6ff] dark:bg-[#161328]',
    levelText: 'text-violet-700 dark:text-violet-300',
    riskText: 'text-violet-700 dark:text-violet-300',
    pillBg: 'bg-violet-600 dark:bg-violet-500',
    pillText: 'text-white',
  },
  high: {
    separatorBg: 'bg-rose-50/90 dark:bg-rose-950/40',
    separatorText: 'text-rose-800 dark:text-rose-300',
    rowBg:
      'bg-rose-50/30 dark:bg-rose-950/15 hover:bg-rose-50/65 dark:hover:bg-rose-950/30',
    stickyBg: 'bg-[#fff7f8] dark:bg-[#1f131b]',
    levelText: 'text-rose-700 dark:text-rose-300',
    riskText: 'text-rose-700 dark:text-rose-300',
    pillBg: 'bg-rose-600 dark:bg-rose-500',
    pillText: 'text-white',
  },
  medium: {
    separatorBg: 'bg-amber-50/90 dark:bg-amber-950/35',
    separatorText: 'text-amber-800 dark:text-amber-300',
    rowBg:
      'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70',
    stickyBg: 'bg-white dark:bg-slate-900',
    levelText: 'text-amber-700 dark:text-amber-300',
    riskText: 'text-amber-700 dark:text-amber-300',
    pillBg: 'bg-amber-600 dark:bg-amber-500',
    pillText: 'text-white dark:text-slate-950',
  },
  low: {
    separatorBg: 'bg-emerald-50/90 dark:bg-emerald-950/35',
    separatorText: 'text-emerald-800 dark:text-emerald-300',
    rowBg:
      'bg-emerald-50/20 dark:bg-emerald-950/10 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/25',
    stickyBg: 'bg-[#f6fdf9] dark:bg-[#0f1c1a]',
    levelText: 'text-emerald-700 dark:text-emerald-300',
    riskText: 'text-emerald-700 dark:text-emerald-300',
    pillBg: 'bg-emerald-600 dark:bg-emerald-500',
    pillText: 'text-white dark:text-slate-950',
  },
};

function ChipSequence({ items }: { items: ChipBreakdownItem[] }) {
  if (items.length === 0) return <span>-</span>;
  return (
    <span className="font-mono tabular-nums">
      {items.map((item, idx) => (
        <Fragment key={`${item.chipValue}-${idx}`}>
          {idx > 0 && (
            <span className="text-slate-400 dark:text-slate-500"> + </span>
          )}
          <span className="whitespace-nowrap">
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              {formatCompactNumber(item.count)}×
            </strong>{' '}
            {formatCompactNumber(item.chipValue)}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function ActionCellContent({
  row,
  twoDozensEnabled,
}: {
  row: CalculatedLevelRow;
  twoDozensEnabled: boolean;
}) {
  const { action, zeroBet, zeroChips, twoDozensGuide, betPerPosition } = row;

  const renderMainSteps = () => {
    if (action.missingChipsConfig) {
      return (
        <div className="text-xs text-amber-700 dark:text-amber-400">
          Configura al menos una ficha en tu perfil para ver el desglose.
        </div>
      );
    }

    if (action.isFirstLevel) {
      return (
        <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          <span className="font-medium text-slate-600 dark:text-slate-400">
            Colocar:{' '}
          </span>
          <ChipSequence items={action.initialOrResetChips} />
        </div>
      );
    }

    if (action.resetRequired) {
      return (
        <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          <span className="font-medium text-amber-700 dark:text-amber-400">
            Reiniciar y colocar:{' '}
          </span>
          <ChipSequence items={action.initialOrResetChips} />
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
        <span className="font-medium">Repetir</span>
        {Array.from({ length: action.x2Count }).map((_, idx) => (
          <Fragment key={`x2-${idx}`}>
            <ArrowRight
              className="h-3 w-3 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
              x2
            </span>
          </Fragment>
        ))}
        {action.addedChips.length > 0 && (
          <>
            <ArrowRight
              className="h-3 w-3 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
            <span className="text-slate-600 dark:text-slate-400">+</span>
            <ChipSequence items={action.addedChips} />
          </>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        {twoDozensEnabled ? 'Meta por docena:' : 'Meta base:'}{' '}
        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {formatCompactNumber(betPerPosition)}
        </span>
      </div>

      <div className="rounded-md border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-950/60 px-2.5 py-2">
        {renderMainSteps()}
      </div>

      {zeroBet > 0 && (
        <div className="rounded-md border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/25 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          <span className="font-semibold">
            Al Cero ({formatCompactNumber(zeroBet)}):{' '}
          </span>
          {zeroChips.length > 0 ? (
            <ChipSequence items={zeroChips} />
          ) : (
            <span className="font-mono">{formatCompactNumber(zeroBet)}</span>
          )}
        </div>
      )}

      {twoDozensGuide && (
        <div className="rounded-md border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 leading-relaxed">
          <div className="font-semibold text-slate-700 dark:text-slate-200">
            Lectura paso a paso
          </div>
          <div>
            1. Base en mesa (botones):{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatCompactNumber(twoDozensGuide.baseOnTableTotal)}
            </span>
          </div>
          {twoDozensGuide.noExtraChipsNeeded ? (
            <div className="text-slate-500 dark:text-slate-400">
              Meta alcanzada sin añadir fichas adicionales.
            </div>
          ) : (
            <>
              <div>
                2. Tras llenar 1ª docena:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCompactNumber(twoDozensGuide.afterFirstDozen)}
                </span>
              </div>
              <div>
                3. Tras llenar 2ª docena:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCompactNumber(twoDozensGuide.afterSecondDozen)}
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ResultsPanel({
  result,
  strategy,
  isStartLevelLocked,
  zoneFilter,
  onChangeZoneFilter,
  activeLevel,
  onToggleActiveLevel,
  onClearActiveLevel,
  onSelectStartLevel,
  onResetStartLevel,
}: ResultsPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pressedLevel, setPressedLevel] = useState<number | null>(null);
  const [hideSkipped, setHideSkipped] = useState(false);

  const { rows, summary, validationError, warningMessage, zoneCounts } = result;
  const effectiveStartLevel = Math.min(
    strategy.maxLevels,
    Math.max(1, Math.round(strategy.startLevel || 1))
  );
  const activeCalculatedCount = rows.filter((r) => !r.isSkipped).length;
  const effectiveFilter =
    zoneFilter !== 'all' && zoneCounts[zoneFilter] === 0 ? 'all' : zoneFilter;

  const visibleRows = rows.filter((row) => {
    if (hideSkipped && row.isSkipped) return false;
    if (effectiveFilter !== 'all' && row.zone !== effectiveFilter) return false;
    return true;
  });

  const totalColumns =
    6 +
    (strategy.twoDozensEnabled ? 1 : 0) +
    (strategy.coverZeroEnabled ? 1 : 0);

  return (
    <main className="min-w-0 flex flex-col gap-5">
      {/* Encabezado de panel y métricas clave */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Plan de apuestas sugerido
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {effectiveStartLevel > 1
                ? `Escala de ${strategy.maxLevels} niveles · Calculando apuesta base desde N${effectiveStartLevel} hasta N${strategy.maxLevels} (N1–N${effectiveStartLevel - 1} sin apuesta)`
                : `Escala invertida: números más bajos (N1) en zona de riesgo · números más altos (N${strategy.maxLevels}) en zona segura`}
            </p>
          </div>

          <AnimatePresence>
            {activeLevel !== null && (
              <motion.div
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.96, y: -2 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.96, y: -2 }
                }
                transition={
                  prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
                }
                className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-400"
              >
                <span className="font-medium">
                  Nivel en seguimiento:{' '}
                  <strong className="font-mono">N{activeLevel}</strong>
                </span>
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                  transition={SPRING_TACTILE}
                  onClick={onClearActiveLevel}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Limpiar</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Indicador de Modo Solo x2 */}
        <AnimatePresence initial={false}>
          {strategy.soloX2Enabled && (
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              transition={
                prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
              }
              className="overflow-hidden"
            >
              <div className="mt-4 rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-blue-900 dark:text-blue-200">
                Modo doblado fijo activo:{' '}
                {effectiveStartLevel < strategy.maxLevels
                  ? `desde N${effectiveStartLevel + 1} cada nivel equivale al anterior `
                  : `solo hay 1 nivel activo (N${effectiveStartLevel}) `}
                <span className="font-mono font-semibold">
                  ×{Math.pow(2, strategy.x2Presses)}
                </span>{' '}
                (pulsando «x2» {strategy.x2Presses}{' '}
                {strategy.x2Presses === 1 ? 'vez' : 'veces'}).
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Indicador de filtro de zonas omitidas */}
        <AnimatePresence initial={false}>
          {effectiveStartLevel > 1 && (
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              transition={
                prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
              }
              className="overflow-hidden"
            >
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span>
                  Inicio fijado en{' '}
                  <strong className="font-mono font-semibold">
                    N{effectiveStartLevel}
                  </strong>
                  : se omiten{' '}
                  <strong className="font-mono font-semibold">
                    N1–N{effectiveStartLevel - 1}
                  </strong>{' '}
                  ({activeCalculatedCount}{' '}
                  {activeCalculatedCount === 1
                    ? 'nivel calculado'
                    : 'niveles calculados'}
                  ).
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setHideSkipped((prev) => !prev)}
                    className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {hideSkipped ? (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mostrar N1–N{effectiveStartLevel - 1}</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ocultar omitidos</span>
                      </>
                    )}
                  </button>
                  {isStartLevelLocked ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      <span>Inicio bloqueado</span>
                    </span>
                  ) : (
                    onResetStartLevel && (
                      <button
                        type="button"
                        onClick={() => {
                          setHideSkipped(false);
                          onResetStartLevel();
                        }}
                        className="font-semibold text-amber-900 dark:text-amber-200 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Volver a N1
                      </button>
                    )
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Resumen de Dinero total a arriesgar (cuando está configurado) */}
        <AnimatePresence initial={false}>
          {summary && summary.budgetAmount !== null && !validationError && (
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0, y: -4 }
              }
              transition={
                prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
              }
              className="overflow-hidden"
            >
              <div
                className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  summary.withinBudgetCount === summary.activeLevelCount
                    ? 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                }`}
              >
                {summary.budgetMode === 'fit_bet' ? (
                  <span>
                    Presupuesto de{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetAmount)}
                    </strong>{' '}
                    para{' '}
                    <strong className="font-mono font-semibold">
                      N{summary.startLevel}–N{summary.endLevel}
                    </strong>
                    : apuesta base sugerida{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.firstBet)}
                    </strong>{' '}
                    · Riesgo usado:{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.maxTotalRisk)}
                    </strong>
                    {summary.budgetRemaining !== null &&
                      summary.budgetRemaining >= 0 && (
                        <>
                          {' '}
                          · Sobrante:{' '}
                          <strong className="font-mono font-semibold">
                            {formatCompactNumber(summary.budgetRemaining)}
                          </strong>
                        </>
                      )}
                  </span>
                ) : summary.withinBudgetCount === summary.activeLevelCount ? (
                  <span>
                    Tu capital de{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetAmount)}
                    </strong>{' '}
                    cubre los{' '}
                    <strong className="font-mono font-semibold">
                      {summary.activeLevelCount}
                    </strong>{' '}
                    niveles activos (N{summary.startLevel}–N{summary.endLevel})
                    · Sobrante:{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetRemaining ?? 0)}
                    </strong>
                  </span>
                ) : summary.lastAffordableLevel !== null ? (
                  <span>
                    Con capital de{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetAmount)}
                    </strong>{' '}
                    y apuesta base{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.firstBet)}
                    </strong>{' '}
                    cubres hasta{' '}
                    <strong className="font-mono font-semibold">
                      N{summary.lastAffordableLevel}
                    </strong>{' '}
                    ({summary.withinBudgetCount} de {summary.activeLevelCount}{' '}
                    niveles activos · Sobrante:{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetRemaining ?? 0)}
                    </strong>
                    )
                  </span>
                ) : (
                  <span>
                    El capital de{' '}
                    <strong className="font-mono font-semibold">
                      {formatCompactNumber(summary.budgetAmount)}
                    </strong>{' '}
                    es menor que la apuesta inicial en N{summary.startLevel}.
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Advertencia de límite numérico o presupuesto */}
        {warningMessage && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{warningMessage}</span>
          </div>
        )}

        {/* Tira de 4 KPIs resumen */}
        {summary && (
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 overflow-hidden">
            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Apuesta inicial (N{summary.startLevel})
              </div>
              <div
                title={formatExactNumber(summary.firstBet)}
                className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50"
              >
                {formatCompactNumber(summary.firstBet)}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Apuesta último nivel
                {summary.lastAffordableLevel !== null
                  ? ` (N${summary.lastAffordableLevel})`
                  : ''}
              </div>
              <div
                title={formatExactNumber(summary.lastBet)}
                className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50"
              >
                {formatCompactNumber(summary.lastBet)}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {summary.budgetAmount !== null
                  ? 'Riesgo dentro de capital'
                  : 'Riesgo máximo total'}
              </div>
              <div
                title={formatExactNumber(summary.maxTotalRisk)}
                className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
              >
                {formatCompactNumber(summary.maxTotalRisk)}
              </div>
            </div>

            <div className="px-4 py-3.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Múltiplo de capital
              </div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {formatCompactNumber(summary.capitalMultiple)}x
              </div>
            </div>
          </div>
        )}

        {/* Barra de filtros por zona invertida con indicador resorte interrumpible (layoutId) */}
        {!validationError && rows.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filtrar tabla por zona de riesgo"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1"
            >
              <motion.button
                type="button"
                role="tab"
                aria-selected={effectiveFilter === 'all'}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                transition={SPRING_TACTILE}
                onClick={() => onChangeZoneFilter('all')}
                className={`relative rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  effectiveFilter === 'all'
                    ? 'text-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {effectiveFilter === 'all' && (
                  <motion.span
                    layoutId={
                      prefersReducedMotion ? undefined : 'activeZoneFilterPill'
                    }
                    transition={
                      prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MOVE
                    }
                    className="absolute inset-0 rounded-md bg-white dark:bg-slate-900 shadow-xs"
                  />
                )}
                <span className="relative z-10">Todos · {rows.length}</span>
              </motion.button>

              {ZONE_ORDER.map((zone) => {
                const count = zoneCounts[zone];
                if (count === 0) return null;
                const isSelected = effectiveFilter === zone;
                const zStyle = ZONE_STYLES[zone];

                return (
                  <motion.button
                    key={zone}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    whileTap={
                      prefersReducedMotion ? undefined : { scale: 0.97 }
                    }
                    transition={SPRING_TACTILE}
                    onClick={() => onChangeZoneFilter(zone)}
                    className={`relative rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                      isSelected
                        ? zStyle.pillText
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={
                          prefersReducedMotion
                            ? undefined
                            : 'activeZoneFilterPill'
                        }
                        transition={
                          prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MOVE
                        }
                        className={`absolute inset-0 rounded-md shadow-xs ${zStyle.pillBg}`}
                      />
                    )}
                    <span className="relative z-10">
                      {ZONE_META[zone].shortLabel} · {count}
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isStartLevelLocked ? (
                <>
                  Candado activo ·{' '}
                  <strong className="font-medium text-slate-700 dark:text-slate-300">
                    Doble clic
                  </strong>{' '}
                  en Nivel / Zona para cambiar inicio · Un clic para seguimiento
                </>
              ) : (
                <>
                  Pulsa un nivel en{' '}
                  <strong className="font-medium text-slate-700 dark:text-slate-300">
                    Nivel / Zona
                  </strong>{' '}
                  para calcular desde ahí · Pulsa otra columna para seguimiento
                </>
              )}
            </span>
          </div>
        )}

        {/* Estado de error de validación */}
        {validationError ? (
          <div className="mt-5 flex items-start gap-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/25 p-4 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle
              className="h-5 w-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Ajusta los parámetros para calcular el plan
              </p>
              <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-300">
                {validationError}
              </p>
            </div>
          </div>
        ) : (
          /* Tabla principal con clic directo en Nivel / Zona para fijar inicio */
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="bg-slate-100/90 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="sticky left-0 z-20 bg-slate-100 dark:bg-slate-950 border-b border-r border-slate-200 dark:border-slate-800 px-3.5 py-3 whitespace-nowrap">
                    Nivel / Zona
                  </th>
                  {strategy.twoDozensEnabled && (
                    <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                      Por docena
                    </th>
                  )}
                  <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                    Apuesta total
                  </th>
                  {strategy.coverZeroEnabled && (
                    <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                      Apostar cero
                    </th>
                  )}
                  <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                    Pérdida acum.
                  </th>
                  <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                    Riesgo total
                  </th>
                  <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 text-right whitespace-nowrap">
                    Beneficio neto
                  </th>
                  <th className="border-b border-slate-200 dark:border-slate-800 px-3.5 py-3 min-w-[300px] whitespace-nowrap">
                    Acción sugerida (Mesa)
                  </th>
                </tr>
              </thead>

              <tbody className="text-sm">
                {visibleRows.map((row, idx) => {
                  const prevZone = idx > 0 ? visibleRows[idx - 1].zone : null;
                  const showSeparator = row.zone !== prevZone;
                  const zStyle = ZONE_STYLES[row.zone];
                  const isActive = !row.isSkipped && activeLevel === row.level;
                  const isRowPressed = pressedLevel === row.level;

                  const profitText =
                    row.netProfit > 0
                      ? `+${formatCompactNumber(row.netProfit)}`
                      : formatCompactNumber(row.netProfit);

                  const profitColorClass =
                    row.netProfit > 0
                      ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/45 dark:bg-emerald-950/20'
                      : row.netProfit < 0
                        ? 'text-rose-700 dark:text-rose-400 bg-rose-50/45 dark:bg-rose-950/20'
                        : 'text-slate-600 dark:text-slate-400';

                  const rowSurfaceClass = row.isSkipped
                    ? 'bg-slate-50/80 dark:bg-slate-950/60 opacity-65 hover:opacity-100 hover:bg-slate-100/80 dark:hover:bg-slate-900'
                    : isRowPressed
                      ? 'bg-blue-100/75 dark:bg-blue-900/40'
                      : isActive
                        ? 'bg-blue-50/90 dark:bg-blue-950/50'
                        : row.exceedsBudget
                          ? 'bg-rose-50/65 dark:bg-rose-950/30 hover:bg-rose-50 dark:hover:bg-rose-950/45'
                          : zStyle.rowBg;

                  const stickySurfaceClass = row.isSkipped
                    ? 'bg-slate-50 dark:bg-slate-950'
                    : isRowPressed
                      ? 'bg-blue-100 dark:bg-blue-900/70'
                      : isActive
                        ? 'bg-blue-50 dark:bg-blue-950'
                        : row.exceedsBudget
                          ? 'bg-[#fff3f5] dark:bg-[#23121b]'
                          : zStyle.stickyBg;

                  return (
                    <Fragment key={row.level}>
                      {showSeparator && (
                        <tr>
                          <td
                            colSpan={totalColumns}
                            className={`border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-2 text-xs font-semibold tracking-wide ${zStyle.separatorBg} ${zStyle.separatorText}`}
                          >
                            {ZONE_META[row.zone].label}{' '}
                            <span className="font-normal opacity-80">
                              · {ZONE_META[row.zone].description}
                            </span>
                          </td>
                        </tr>
                      )}

                      <tr
                        onPointerDown={() => setPressedLevel(row.level)}
                        onPointerUp={() => setPressedLevel(null)}
                        onPointerLeave={() => setPressedLevel(null)}
                        onPointerCancel={() => setPressedLevel(null)}
                        onClick={() => {
                          if (row.isSkipped) {
                            if (!isStartLevelLocked) {
                              onSelectStartLevel(row.level);
                            }
                          } else {
                            onToggleActiveLevel(row.level);
                          }
                        }}
                        onDoubleClick={() => {
                          if (row.isSkipped && isStartLevelLocked) {
                            onSelectStartLevel(row.level, true);
                          }
                        }}
                        className={`cursor-pointer select-none transition-colors duration-100 ${rowSurfaceClass}`}
                      >
                        {/* Columna Nivel / Zona: clic (o doble clic con candado) para iniciar cálculo desde este nivel */}
                        <td
                          className={`sticky left-0 z-10 border-b border-r border-slate-200/80 dark:border-slate-800 px-2.5 py-2 align-top whitespace-nowrap transition-colors duration-100 ${stickySurfaceClass}`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              if (isStartLevelLocked) {
                                // Single click while locked: protect startLevel; active rows toggle tracking
                                if (row.isSkipped) {
                                  e.stopPropagation();
                                }
                                return;
                              }
                              e.stopPropagation();
                              onSelectStartLevel(row.level);
                            }}
                            onDoubleClick={(e) => {
                              if (!isStartLevelLocked) return;
                              e.stopPropagation();
                              onSelectStartLevel(row.level, true);
                            }}
                            title={
                              isStartLevelLocked
                                ? row.isStartLevel && effectiveStartLevel > 1
                                  ? 'Candado activo · Doble clic para volver a N1'
                                  : row.isSkipped
                                    ? `Candado activo · Doble clic para calcular desde N${row.level}`
                                    : `Candado activo · Doble clic para calcular desde N${row.level} · Un clic para seguimiento`
                                : row.isStartLevel && effectiveStartLevel > 1
                                  ? 'Inicio actual · Pulsa de nuevo para volver a N1'
                                  : `Pulsa para calcular desde N${row.level} en adelante`
                            }
                            className={`group/lvl w-full text-left rounded-md px-2 py-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                              row.isStartLevel && effectiveStartLevel > 1
                                ? 'bg-blue-600/12 dark:bg-blue-500/20 ring-1 ring-blue-500/35'
                                : 'hover:bg-blue-500/10 dark:hover:bg-blue-400/15'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  row.isSkipped
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : row.isStartLevel && effectiveStartLevel > 1
                                      ? 'text-blue-700 dark:text-blue-300'
                                      : isActive
                                        ? 'text-blue-700 dark:text-blue-300'
                                        : zStyle.levelText
                                }`}
                              >
                                N{row.level}
                              </span>

                              {row.isStartLevel && effectiveStartLevel > 1 ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                                  <Flag className="h-2.5 w-2.5" aria-hidden="true" />
                                  Inicio
                                </span>
                              ) : row.isSkipped ? (
                                <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 group-hover/lvl:text-blue-600 dark:group-hover/lvl:text-blue-400">
                                  Omitido
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-blue-600/0 group-hover/lvl:text-blue-600 dark:group-hover/lvl:text-blue-400 transition-colors">
                                  {isStartLevelLocked ? '2× clic' : 'Desde aquí'}
                                </span>
                              )}
                            </div>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              {ZONE_META[row.zone].shortLabel}
                            </span>
                          </button>
                        </td>

                        {row.isSkipped ? (
                          <>
                            {strategy.twoDozensEnabled && (
                              <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                                —
                              </td>
                            )}
                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                              —
                            </td>
                            {strategy.coverZeroEnabled && (
                              <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                                —
                              </td>
                            )}
                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                              —
                            </td>
                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                              —
                            </td>
                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-right font-mono text-slate-400 dark:text-slate-600 whitespace-nowrap">
                              —
                            </td>
                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-middle text-xs text-slate-500 dark:text-slate-400">
                              {isStartLevelLocked ? (
                                <>
                                  Sin apuesta · Doble clic en{' '}
                                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                                    N{row.level}
                                  </span>{' '}
                                  para calcular desde este nivel
                                </>
                              ) : (
                                <>
                                  Sin apuesta · Pulsa{' '}
                                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                                    N{row.level}
                                  </span>{' '}
                                  para calcular desde este nivel
                                </>
                              )}
                            </td>
                          </>
                        ) : (
                          <>
                            {strategy.twoDozensEnabled && (
                              <td
                                title={formatExactNumber(row.betPerPosition)}
                                className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap"
                              >
                                {formatCompactNumber(row.betPerPosition)}
                              </td>
                            )}

                            <td
                              title={formatExactNumber(row.totalBet)}
                              className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50 whitespace-nowrap"
                            >
                              {formatCompactNumber(row.totalBet)}
                            </td>

                            {strategy.coverZeroEnabled && (
                              <td
                                title={
                                  row.zeroBet > 0
                                    ? formatExactNumber(row.zeroBet)
                                    : 'Sin cobertura en este nivel'
                                }
                                className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap"
                              >
                                {row.zeroBet > 0
                                  ? formatCompactNumber(row.zeroBet)
                                  : '-'}
                              </td>
                            )}

                            <td
                              title={formatExactNumber(row.accumulatedLoss)}
                              className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap"
                            >
                              {formatCompactNumber(row.accumulatedLoss)}
                            </td>

                            <td
                              title={formatExactNumber(row.totalRisk)}
                              className={`border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                row.exceedsBudget
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : zStyle.riskText
                              }`}
                            >
                              <div>{formatCompactNumber(row.totalRisk)}</div>
                              {row.exceedsBudget && (
                                <div className="mt-0.5 font-sans text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                  Supera capital
                                </div>
                              )}
                            </td>

                            <td
                              title={formatExactNumber(row.netProfit)}
                              className={`border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top text-right font-mono font-semibold tabular-nums whitespace-nowrap ${profitColorClass}`}
                            >
                              {profitText}
                            </td>

                            <td className="border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-3 align-top">
                              <ActionCellContent
                                row={row}
                                twoDozensEnabled={strategy.twoDozensEnabled}
                              />
                            </td>
                          </>
                        )}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Notas breves de uso */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1.5 leading-relaxed">
          <p>
            <strong className="font-medium text-slate-700 dark:text-slate-300">
              Cálculo desde cualquier nivel:
            </strong>{' '}
            Haz clic en cualquier nivel dentro de la columna{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Nivel / Zona
            </span>{' '}
            (por ejemplo <span className="font-mono">N6</span>) para omitir los niveles anteriores y calcular la apuesta base a partir de ese nivel en adelante.
          </p>
          <p>
            <strong className="font-medium text-slate-700 dark:text-slate-300">
              Notación abreviada:
            </strong>{' '}
            Puedes ingresar valores con sufijos como{' '}
            <span className="font-mono">2.5k</span> (2,500) o{' '}
            <span className="font-mono">1M</span> (1,000,000) en cualquier campo numérico. Pasa el cursor sobre cualquier cifra para ver su valor exacto.
          </p>
          <p>
            <strong className="font-medium text-slate-700 dark:text-slate-300">
              Zonas invertidas:
            </strong>{' '}
            Los niveles más bajos desde <span className="font-mono">N1</span>{' '}
            están señalados en{' '}
            <span className="font-medium text-violet-700 dark:text-violet-300">
              Zona de Riesgo Extremo
            </span>{' '}
            y{' '}
            <span className="font-medium text-rose-700 dark:text-rose-300">
              Zona de Alto Riesgo
            </span>
            , avanzando hacia{' '}
            <span className="font-medium text-amber-700 dark:text-amber-300">
              Precaución
            </span>{' '}
            y culminando en{' '}
            <span className="font-medium text-emerald-700 dark:text-emerald-300">
              Zona Segura
            </span>{' '}
            en los niveles más altos.
          </p>
        </div>
      </section>
    </main>
  );
}
