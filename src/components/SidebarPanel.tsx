import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ProfilesMap,
  RiskBudgetMode,
  StrategyConfig,
  SyncStatus,
  TableProfile,
} from '../types';
import {
  MAX_PROFILE_NAME_LENGTH,
  MAX_STRATEGY_TEXT_LENGTH,
} from '../utils/cloudSync';
import { formatCompactNumber, parseCompactNumber } from '../utils/martingaleEngine';
import {
  REDUCED_CROSSFADE,
  SPRING_MATERIALIZE,
  SPRING_MOVE,
  SPRING_TACTILE,
} from '../utils/motionPresets';
import { FluidSlider } from './FluidSlider';
import { FluidSwitch } from './FluidSwitch';

interface SidebarPanelProps {
  profiles: ProfilesMap;
  currentProfileName: string;
  currentProfile: TableProfile;
  strategy: StrategyConfig;
  calculatedBaseBet: number | null;
  isMaxLevelsLocked: boolean;
  isStartLevelLocked: boolean;
  syncStatus: SyncStatus;
  isCloudLoading?: boolean;
  idPrefix?: string;
  onSelectProfile: (name: string) => void;
  onCreateProfile: (name: string) => string | null;
  onRenameProfile: (newName: string) => string | null;
  onDeleteProfile: (name: string) => string | null;
  onAddChip: (value: number) => string | null;
  onRemoveChip: (value: number) => void;
  onToggleHasX2: (hasX2: boolean) => void;
  onUpdateStrategy: (patch: Partial<StrategyConfig>) => void;
  onToggleTwoDozens: (enabled: boolean) => void;
  onResetStrategy: () => void;
  onToggleMaxLevelsLock: () => void;
  onToggleStartLevelLock: () => void;
}

function MaterializedPanel({
  show,
  children,
}: {
  show: boolean;
  children: ReactNode;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, height: 0, scale: 0.985, y: -4, filter: 'blur(3px)' }
          }
          animate={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 1, height: 'auto', scale: 1, y: 0, filter: 'blur(0px)' }
          }
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, height: 0, scale: 0.985, y: -4, filter: 'blur(3px)' }
          }
          transition={
            prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MATERIALIZE
          }
          className="overflow-hidden origin-top"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SidebarPanel({
  profiles,
  currentProfileName,
  currentProfile,
  strategy,
  calculatedBaseBet,
  isMaxLevelsLocked,
  isStartLevelLocked,
  syncStatus,
  isCloudLoading = false,
  idPrefix = 'desktop',
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  onAddChip,
  onRemoveChip,
  onToggleHasX2,
  onUpdateStrategy,
  onToggleTwoDozens,
  onResetStrategy,
  onToggleMaxLevelsLock,
  onToggleStartLevelLock,
}: SidebarPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [newProfileName, setNewProfileName] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [editingProfileTitle, setEditingProfileTitle] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const [newChipInput, setNewChipInput] = useState('');
  const [chipError, setChipError] = useState<string | null>(null);

  const profileNames = Object.keys(profiles);
  const canDeleteProfile = profileNames.length > 1 && !isCloudLoading;
  const sortedChips = [...currentProfile.chips].sort((a, b) => a - b);
  const effectiveStartLevel = Math.min(
    strategy.maxLevels,
    Math.max(1, Math.round(strategy.startLevel || 1))
  );
  const activeLevelsCount = strategy.maxLevels - effectiveStartLevel + 1;
  const hasBudgetInput = (strategy.maxTotalRiskInput ?? '').trim() !== '';
  const isAutoFitBetMode = hasBudgetInput && strategy.riskBudgetMode === 'fit_bet';

  const syncCaption =
    syncStatus === 'loading'
      ? 'Cargando perfiles de tu cuenta…'
      : syncStatus === 'saving'
        ? 'Guardando en tu cuenta de Google…'
        : syncStatus === 'synced'
          ? 'Sincronizado con tu cuenta de Google'
          : syncStatus === 'error'
            ? 'Error de sincronización'
            : 'Guardado en este dispositivo';

  const fid = (name: string) => `${idPrefix}-${name}`;

  const handleCreateProfile = () => {
    const err = onCreateProfile(newProfileName);
    if (err) {
      setProfileError(err);
      return;
    }
    setProfileError(null);
    setNewProfileName('');
    setConfirmingDelete(false);
    setEditingProfileTitle(false);
    setRenameError(null);
  };

  const handleProfileKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreateProfile();
    }
  };

  const handleStartRename = () => {
    if (editingProfileTitle) {
      setEditingProfileTitle(false);
      setRenameError(null);
      return;
    }
    setConfirmingDelete(false);
    setProfileError(null);
    setRenameError(null);
    setRenameInput(currentProfileName);
    setEditingProfileTitle(true);
  };

  const handleSaveRename = () => {
    const err = onRenameProfile(renameInput);
    if (err) {
      setRenameError(err);
      return;
    }
    setRenameError(null);
    setEditingProfileTitle(false);
  };

  const handleRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingProfileTitle(false);
      setRenameError(null);
    }
  };

  const handleConfirmDelete = () => {
    const err = onDeleteProfile(currentProfileName);
    if (err) {
      setProfileError(err);
    } else {
      setProfileError(null);
    }
    setConfirmingDelete(false);
  };

  const handleAddChip = () => {
    const parsed = parseCompactNumber(newChipInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setChipError('Ingresa un valor positivo válido (ej. 500 o 2.5k).');
      return;
    }
    const err = onAddChip(parsed);
    if (err) {
      setChipError(err);
      return;
    }
    setChipError(null);
    setNewChipInput('');
  };

  const handleChipKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddChip();
    }
  };

  const inputBaseClass =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

  return (
    <aside className="flex flex-col gap-5">
      {/* Perfil de Sesión / Mesa */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Perfil de sesión y mesa
          </h2>
          <p
            className={`mt-1 text-xs ${
              syncStatus === 'error'
                ? 'text-rose-600 dark:text-rose-400 font-medium'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {syncCaption}
          </p>
        </div>

        <div className="mt-4 space-y-4">
          {/* Selector de perfil */}
          <div>
            <label
              htmlFor={fid('profileSelect')}
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Perfil activo
            </label>
            <div className="flex items-center gap-1.5">
              <select
                id={fid('profileSelect')}
                value={currentProfileName}
                disabled={isCloudLoading}
                onChange={(e) => {
                  onSelectProfile(e.target.value);
                  setConfirmingDelete(false);
                  setEditingProfileTitle(false);
                  setProfileError(null);
                  setRenameError(null);
                }}
                className={inputBaseClass}
              >
                {profileNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <motion.button
                type="button"
                disabled={isCloudLoading}
                whileTap={
                  !isCloudLoading && !prefersReducedMotion
                    ? { scale: 0.94 }
                    : undefined
                }
                transition={SPRING_TACTILE}
                onClick={handleStartRename}
                title="Modificar título del perfil actual"
                aria-label="Modificar título del perfil actual"
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  editingProfileTitle
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 dark:hover:border-blue-700 dark:hover:text-blue-400'
                }`}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </motion.button>
              <motion.button
                type="button"
                disabled={!canDeleteProfile}
                whileTap={
                  canDeleteProfile && !prefersReducedMotion
                    ? { scale: 0.94 }
                    : undefined
                }
                transition={SPRING_TACTILE}
                onClick={() => {
                  setEditingProfileTitle(false);
                  setRenameError(null);
                  setConfirmingDelete((prev) => !prev);
                  setProfileError(null);
                }}
                title={
                  canDeleteProfile
                    ? 'Eliminar perfil actual'
                    : 'Debe existir al menos un perfil'
                }
                aria-label="Eliminar perfil actual"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-rose-300 hover:text-rose-600 dark:hover:border-rose-800 dark:hover:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </motion.button>
            </div>

            <MaterializedPanel show={editingProfileTitle && !isCloudLoading}>
              <div className="mt-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 p-2.5 space-y-2">
                <label
                  htmlFor={fid('renameProfileInput')}
                  className="block text-[11px] font-medium text-blue-900 dark:text-blue-200"
                >
                  Editar título de «{currentProfileName}»
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={fid('renameProfileInput')}
                    type="text"
                    maxLength={MAX_PROFILE_NAME_LENGTH}
                    value={renameInput}
                    onChange={(e) => {
                      setRenameInput(e.target.value);
                      if (renameError) setRenameError(null);
                    }}
                    onKeyDown={handleRenameKeyDown}
                    placeholder="Nuevo título del perfil"
                    className={`${inputBaseClass} py-1.5 text-xs`}
                  />
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    onClick={handleSaveRename}
                    title="Guardar nuevo título"
                    aria-label="Guardar nuevo título"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    onClick={() => {
                      setEditingProfileTitle(false);
                      setRenameError(null);
                    }}
                    title="Cancelar edición"
                    aria-label="Cancelar edición"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </motion.button>
                </div>
                {renameError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {renameError}
                  </p>
                )}
              </div>
            </MaterializedPanel>

            <MaterializedPanel show={confirmingDelete && canDeleteProfile}>
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                <span className="truncate">¿Borrar «{currentProfileName}»?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    onClick={handleConfirmDelete}
                    className="rounded-md bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700 cursor-pointer whitespace-nowrap"
                  >
                    Eliminar
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                    transition={SPRING_TACTILE}
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    Cancelar
                  </motion.button>
                </div>
              </div>
            </MaterializedPanel>
          </div>

          {/* Crear nuevo perfil */}
          <div>
            <label
              htmlFor={fid('newProfileName')}
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Crear nuevo perfil
            </label>
            <div className="flex items-center gap-2">
              <input
                id={fid('newProfileName')}
                type="text"
                maxLength={MAX_PROFILE_NAME_LENGTH}
                disabled={isCloudLoading}
                value={newProfileName}
                onChange={(e) => {
                  setNewProfileName(e.target.value);
                  if (profileError) setProfileError(null);
                }}
                onKeyDown={handleProfileKeyDown}
                placeholder="Ej. Ruleta VIP"
                className={inputBaseClass}
              />
              <motion.button
                type="button"
                disabled={isCloudLoading}
                whileTap={
                  isCloudLoading || prefersReducedMotion
                    ? undefined
                    : { scale: 0.96 }
                }
                transition={SPRING_TACTILE}
                onClick={handleCreateProfile}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              >
                Guardar
              </motion.button>
            </div>
            {profileError && (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {profileError}
              </p>
            )}
          </div>

          <hr className="border-slate-100 dark:border-slate-800" />

          {/* Fichas disponibles */}
          <div>
            <label
              htmlFor={fid('newChipValue')}
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Fichas disponibles en mesa
            </label>
            <div className="flex items-center gap-2">
              <input
                id={fid('newChipValue')}
                type="text"
                value={newChipInput}
                onChange={(e) => {
                  setNewChipInput(e.target.value);
                  if (chipError) setChipError(null);
                }}
                onKeyDown={handleChipKeyDown}
                placeholder="Ej. 500 o 2.5k"
                className={`${inputBaseClass} font-mono tabular-nums`}
              />
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                transition={SPRING_TACTILE}
                onClick={handleAddChip}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Añadir</span>
              </motion.button>
            </div>
            {chipError && (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {chipError}
              </p>
            )}

            {sortedChips.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                <AnimatePresence initial={false} mode="popLayout">
                  {sortedChips.map((chip) => (
                    <motion.button
                      key={chip}
                      layout={!prefersReducedMotion}
                      initial={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.85 }
                      }
                      animate={{ opacity: 1, scale: 1 }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scale: 0.85 }
                      }
                      whileTap={
                        prefersReducedMotion ? undefined : { scale: 0.94 }
                      }
                      transition={
                        prefersReducedMotion ? REDUCED_CROSSFADE : SPRING_MOVE
                      }
                      type="button"
                      onClick={() => onRemoveChip(chip)}
                      title={`Quitar ficha ${formatCompactNumber(chip)}`}
                      className="group inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <span>{formatCompactNumber(chip)}</span>
                      <X
                        className="h-3 w-3 text-slate-400 group-hover:text-rose-600 dark:group-hover:text-rose-400"
                        aria-hidden="true"
                      />
                    </motion.button>
                  ))}
                </AnimatePresence>
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-400">
                No hay fichas configuradas. Añade al menos una denominación para ver las instrucciones de mesa.
              </p>
            )}
          </div>

          {/* Botón x2 en mesa */}
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3">
            <FluidSwitch
              id={fid('hasX2Button')}
              checked={currentProfile.hasX2}
              onChange={onToggleHasX2}
              label='La mesa dispone de botón «x2» (Duplicar)'
            />
          </div>
        </div>
      </section>

      {/* Estrategia General */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Estrategia general
          </h2>
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
            transition={SPRING_TACTILE}
            onClick={onResetStrategy}
            title="Restablecer parámetros de estrategia"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restablecer</span>
          </motion.button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Slider táctil de niveles con flechas de precisión, rueda del mouse y candado */}
          <FluidSlider
            id={fid('nivelMaxSlider')}
            label="Cantidad de niveles"
            min={5}
            max={50}
            value={strategy.maxLevels}
            locked={isMaxLevelsLocked}
            onToggleLock={onToggleMaxLevelsLock}
            showPrecisionArrows
            enableWheel
            onChange={(next) => onUpdateStrategy({ maxLevels: next })}
            footer={
              <p className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                {isMaxLevelsLocked
                  ? 'Candado activo: pulsa el candado para volver a modificar los niveles.'
                  : 'Usa las flechas, escribe el número o gira la rueda del mouse para mover con precisión.'}
              </p>
            }
          />

          {/* Filtro para omitir zonas iniciales y calcular apuesta base desde N... */}
          <FluidSlider
            id={fid('startLevelSlider')}
            label="Calcular apuesta base desde"
            min={1}
            max={strategy.maxLevels}
            value={effectiveStartLevel}
            locked={isStartLevelLocked}
            onToggleLock={onToggleStartLevelLock}
            formatValue={(v) => (v === 1 ? 'Zona 1 (todas)' : `Zona ${v}`)}
            showPrecisionArrows
            enableWheel
            valuePrefix="N"
            onChange={(next) => onUpdateStrategy({ startLevel: next })}
            footer={
              <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] leading-snug">
                {effectiveStartLevel > 1 ? (
                  <>
                    <span className="text-amber-700 dark:text-amber-300">
                      Omite{' '}
                      <strong className="font-mono">
                        N1–N{effectiveStartLevel - 1}
                      </strong>
                      ; calcula{' '}
                      <strong className="font-mono">
                        N{effectiveStartLevel}–N{strategy.maxLevels}
                      </strong>{' '}
                      ({activeLevelsCount}{' '}
                      {activeLevelsCount === 1 ? 'nivel' : 'niveles'})
                    </span>
                    <button
                      type="button"
                      disabled={isStartLevelLocked}
                      onClick={() => onUpdateStrategy({ startLevel: 1 })}
                      className="shrink-0 font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
                    >
                      Desde N1
                    </button>
                  </>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    {isStartLevelLocked
                      ? 'Candado activo: bloquea el control; usa doble clic en Nivel / Zona para cambiar el inicio.'
                      : 'También puedes dar clic directo en cualquier nivel (ej. N6) en la columna Nivel / Zona.'}
                  </span>
                )}
              </div>
            }
          />

          {/* Apuesta inicial y Cuota */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={fid('apuestaInicial')}
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Apuesta inicial base
              </label>
              <input
                id={fid('apuestaInicial')}
                type="text"
                maxLength={MAX_STRATEGY_TEXT_LENGTH}
                disabled={isAutoFitBetMode}
                value={
                  isAutoFitBetMode && calculatedBaseBet !== null
                    ? formatCompactNumber(calculatedBaseBet)
                    : strategy.initialBetInput
                }
                onChange={(e) =>
                  onUpdateStrategy({ initialBetInput: e.target.value })
                }
                placeholder="Ej. 10 o 1k"
                className={`${inputBaseClass} font-mono tabular-nums`}
              />
              {isAutoFitBetMode && (
                <p className="mt-1 text-[11px] text-blue-600 dark:text-blue-400">
                  Calculada según tu capital máximo
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={fid('cuota')}
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Cuota (multiplicador)
              </label>
              <input
                id={fid('cuota')}
                type="number"
                step="0.1"
                min="1.05"
                value={strategy.twoDozensEnabled ? '1.5' : strategy.oddsInput}
                disabled={strategy.twoDozensEnabled}
                onChange={(e) =>
                  onUpdateStrategy({
                    oddsInput: e.target.value,
                    savedCustomOdds: e.target.value,
                  })
                }
                className={`${inputBaseClass} font-mono tabular-nums`}
              />
              {strategy.twoDozensEnabled && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Fijada en 1.5 para 2 docenas
                </p>
              )}
            </div>
          </div>

          {/* Dinero total a arriesgar (Presupuesto máximo) */}
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={fid('maxTotalRisk')}
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Dinero total a arriesgar
              </label>
              {hasBudgetInput && (
                <button
                  type="button"
                  onClick={() => onUpdateStrategy({ maxTotalRiskInput: '' })}
                  className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Quitar límite
                </button>
              )}
            </div>

            <input
              id={fid('maxTotalRisk')}
              type="text"
              maxLength={MAX_STRATEGY_TEXT_LENGTH}
              value={strategy.maxTotalRiskInput}
              onChange={(e) =>
                onUpdateStrategy({ maxTotalRiskInput: e.target.value })
              }
              placeholder="Opcional · Ej. 50k o 10000"
              className={`${inputBaseClass} font-mono tabular-nums`}
            />

            <MaterializedPanel show={hasBudgetInput}>
              <div className="pt-1 space-y-2">
                <div
                  role="radiogroup"
                  aria-label="Modo de cálculo con capital máximo"
                  className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-1"
                >
                  {(
                    [
                      { id: 'cap_levels', label: 'Limitar niveles' },
                      { id: 'fit_bet', label: 'Ajustar apuesta base' },
                    ] as { id: RiskBudgetMode; label: string }[]
                  ).map((opt) => {
                    const selected = strategy.riskBudgetMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() =>
                          onUpdateStrategy({ riskBudgetMode: opt.id })
                        }
                        className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {strategy.riskBudgetMode === 'fit_bet'
                    ? `Calcula automáticamente la apuesta base máxima para cubrir N${effectiveStartLevel}–N${strategy.maxLevels} sin superar tu capital.`
                    : `Mantiene tu apuesta base desde N${effectiveStartLevel} e indica hasta qué nivel alcanza tu capital.`}
                </p>
              </div>
            </MaterializedPanel>
          </div>

          {/* Opciones de modo con Switches físicos y subpaneles materializados */}
          <div className="space-y-2.5 pt-1">
            {/* Modo solo x2 */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3">
              <FluidSwitch
                id={fid('modoSoloX2')}
                checked={strategy.soloX2Enabled}
                onChange={(checked) =>
                  onUpdateStrategy({ soloX2Enabled: checked })
                }
                label='Usar solo el botón «x2» (doblado fijo)'
              />

              <MaterializedPanel show={strategy.soloX2Enabled}>
                <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
                  <div>
                    <label
                      htmlFor={fid('vecesX2')}
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      Pulsaciones de «x2» al subir de nivel
                    </label>
                    <input
                      id={fid('vecesX2')}
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      value={strategy.x2Presses}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        onUpdateStrategy({
                          x2Presses: Number.isNaN(raw)
                            ? 1
                            : Math.min(10, Math.max(1, raw)),
                        });
                      }}
                      className={`${inputBaseClass} font-mono tabular-nums`}
                    />
                  </div>
                  {!currentProfile.hasX2 && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400 leading-relaxed">
                      Tu perfil actual tiene desactivado el botón «x2». Actívalo arriba en Perfil de sesión si tu mesa cuenta con él.
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Desde N{Math.min(strategy.maxLevels, effectiveStartLevel + 1)}, cada nivel multiplica la apuesta anterior por{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      ×{Math.pow(2, strategy.x2Presses)}
                    </span>{' '}
                    en lugar del cálculo automático de recuperación.
                  </p>
                </div>
              </MaterializedPanel>
            </div>

            {/* 2 Docenas / Columnas */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3">
              <FluidSwitch
                id={fid('dosDocenas')}
                checked={strategy.twoDozensEnabled}
                onChange={onToggleTwoDozens}
                label="Apuesta en 2 Docenas / Columnas"
              />
            </div>

            {/* Modo Ganancia Segura */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3">
              <FluidSwitch
                id={fid('modoSeguro')}
                checked={strategy.safeProfitEnabled}
                onChange={(checked) =>
                  onUpdateStrategy({ safeProfitEnabled: checked })
                }
                label="Modo Ganancia Segura"
                description="Inicia con tu apuesta inicial base y recupera pérdidas asegurando ganancia positiva mínima."
              />
            </div>

            {/* Cubrir el Cero (Opcional, solo si el usuario lo activa) */}
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3">
              <FluidSwitch
                id={fid('coverZero')}
                checked={strategy.coverZeroEnabled}
                onChange={(checked) =>
                  onUpdateStrategy({ coverZeroEnabled: checked })
                }
                label="Cubrir el Cero (Seguro opcional)"
                description="Se aplica únicamente cuando activas esta opción."
              />

              <MaterializedPanel show={strategy.coverZeroEnabled}>
                <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={fid('zeroThreshold')}
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      Cubrir desde pérdida
                    </label>
                    <input
                      id={fid('zeroThreshold')}
                      type="text"
                      maxLength={MAX_STRATEGY_TEXT_LENGTH}
                      value={strategy.zeroThresholdInput}
                      onChange={(e) =>
                        onUpdateStrategy({ zeroThresholdInput: e.target.value })
                      }
                      placeholder="Ej. 1k"
                      className={`${inputBaseClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={fid('zeroPayout')}
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      Pago del Cero (1 a X)
                    </label>
                    <input
                      id={fid('zeroPayout')}
                      type="number"
                      min={1}
                      step={1}
                      value={strategy.zeroPayoutInput}
                      onChange={(e) =>
                        onUpdateStrategy({ zeroPayoutInput: e.target.value })
                      }
                      className={`${inputBaseClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </MaterializedPanel>
            </div>
          </div>
        </div>
      </section>
    </aside>
  );
}
