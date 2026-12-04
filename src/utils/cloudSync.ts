import {
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { StrategyConfig, TableProfile } from '../types';
import { DEFAULT_PROFILES, DEFAULT_STRATEGY } from './storage';

export const DEFAULT_CLOUD_PROFILE_ID = 'por-defecto';
export const DEFAULT_CLOUD_PROFILE_NAME = 'Por Defecto';
export const MAX_PROFILE_NAME_LENGTH = 60;
export const MAX_CHIPS_COUNT = 30;
export const MAX_CHIP_VALUE = 1_000_000_000;
export const MAX_STRATEGY_TEXT_LENGTH = 32;
export const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

function clampShortString(value: unknown, fallback: string): string {
  const str = typeof value === 'string' ? value : fallback;
  return str.slice(0, MAX_STRATEGY_TEXT_LENGTH);
}

export function sanitizeStrategyForCloud(
  strategy: Partial<StrategyConfig> | null | undefined
): StrategyConfig {
  const source = strategy ?? {};
  const rawMaxLevels = Number(source.maxLevels);
  const rawStartLevel = Number(source.startLevel);
  const rawX2Presses = Number(source.x2Presses);
  const maxLevels = Number.isFinite(rawMaxLevels)
    ? Math.min(50, Math.max(5, Math.round(rawMaxLevels)))
    : DEFAULT_STRATEGY.maxLevels;
  const startLevel = Number.isFinite(rawStartLevel)
    ? Math.min(maxLevels, Math.max(1, Math.round(rawStartLevel)))
    : DEFAULT_STRATEGY.startLevel;

  const riskBudgetMode =
    source.riskBudgetMode === 'fit_bet' ? 'fit_bet' : 'cap_levels';

  return {
    maxLevels,
    startLevel,
    initialBetInput: clampShortString(
      source.initialBetInput,
      DEFAULT_STRATEGY.initialBetInput
    ),
    maxTotalRiskInput: clampShortString(
      source.maxTotalRiskInput,
      DEFAULT_STRATEGY.maxTotalRiskInput
    ),
    riskBudgetMode,
    oddsInput: clampShortString(source.oddsInput, DEFAULT_STRATEGY.oddsInput),
    savedCustomOdds: clampShortString(
      source.savedCustomOdds,
      DEFAULT_STRATEGY.savedCustomOdds
    ),
    soloX2Enabled: Boolean(source.soloX2Enabled),
    x2Presses: Number.isFinite(rawX2Presses)
      ? Math.min(10, Math.max(1, Math.round(rawX2Presses)))
      : DEFAULT_STRATEGY.x2Presses,
    twoDozensEnabled: Boolean(source.twoDozensEnabled),
    safeProfitEnabled: Boolean(source.safeProfitEnabled),
    coverZeroEnabled: Boolean(source.coverZeroEnabled),
    zeroThresholdInput: clampShortString(
      source.zeroThresholdInput,
      DEFAULT_STRATEGY.zeroThresholdInput
    ),
    zeroPayoutInput: clampShortString(
      source.zeroPayoutInput,
      DEFAULT_STRATEGY.zeroPayoutInput
    ),
  };
}

export function sanitizeChipsForCloud(chips: unknown): number[] {
  if (!Array.isArray(chips)) {
    return [...DEFAULT_PROFILES[DEFAULT_CLOUD_PROFILE_NAME].chips];
  }
  const unique = new Set<number>();
  for (const item of chips) {
    const num = Number(item);
    if (Number.isFinite(num) && num > 0 && num <= MAX_CHIP_VALUE) {
      unique.add(Math.round(num * 100) / 100);
    }
  }
  return Array.from(unique)
    .sort((a, b) => a - b)
    .slice(0, MAX_CHIPS_COUNT);
}

export function sanitizeProfileName(rawName: string): string {
  return rawName.trim().slice(0, MAX_PROFILE_NAME_LENGTH);
}

export function generateProfileId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  const randomSuffix = Math.random().toString(36).slice(2, 10);
  const candidate = slug ? `${slug}-${randomSuffix}` : `perfil-${randomSuffix}`;
  return VALID_ID_REGEX.test(candidate)
    ? candidate.slice(0, 128)
    : `perfil-${Date.now()}`;
}

export async function bootstrapUserCloudSession(uid: string): Promise<void> {
  const userPath = `users/${uid}`;
  const profilePath = `users/${uid}/profiles/${DEFAULT_CLOUD_PROFILE_ID}`;
  const defaultProfile = DEFAULT_PROFILES[DEFAULT_CLOUD_PROFILE_NAME];

  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'users', uid), {
      uid,
      activeProfileId: DEFAULT_CLOUD_PROFILE_ID,
      strategy: sanitizeStrategyForCloud(DEFAULT_STRATEGY),
      createdAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'users', uid, 'profiles', DEFAULT_CLOUD_PROFILE_ID), {
      uid,
      name: DEFAULT_CLOUD_PROFILE_NAME,
      chips: sanitizeChipsForCloud(defaultProfile.chips),
      hasX2: Boolean(defaultProfile.hasX2),
      strategy: sanitizeStrategyForCloud(DEFAULT_STRATEGY),
      createdAt: now,
      updatedAt: now,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} + ${profilePath}`);
  }
}

export async function createCloudProfile(
  uid: string,
  name: string,
  profile: TableProfile
): Promise<string> {
  const safeName = sanitizeProfileName(name);
  const profileId = generateProfileId(safeName);
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'users', uid, 'profiles', profileId), {
      uid,
      name: safeName,
      chips: sanitizeChipsForCloud(profile.chips),
      hasX2: Boolean(profile.hasX2),
      strategy: sanitizeStrategyForCloud(profile.strategy ?? DEFAULT_STRATEGY),
      createdAt: now,
      updatedAt: now,
    });

    batch.update(doc(db, 'users', uid), {
      activeProfileId: profileId,
      updatedAt: now,
    });

    await batch.commit();
    return profileId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, profilePath);
  }
}

export async function deleteCloudProfile(
  uid: string,
  profileId: string,
  nextActiveProfileId: string
): Promise<void> {
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.update(doc(db, 'users', uid), {
      activeProfileId: nextActiveProfileId,
      updatedAt: now,
    });

    batch.delete(doc(db, 'users', uid, 'profiles', profileId));

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }
}

export async function selectCloudProfile(
  uid: string,
  profileId: string
): Promise<void> {
  const userPath = `users/${uid}`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      activeProfileId: profileId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function updateCloudProfileChips(
  uid: string,
  profileId: string,
  chips: number[]
): Promise<void> {
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'profiles', profileId), {
      chips: sanitizeChipsForCloud(chips),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export async function updateCloudProfileHasX2(
  uid: string,
  profileId: string,
  hasX2: boolean
): Promise<void> {
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'profiles', profileId), {
      hasX2: Boolean(hasX2),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export async function updateCloudProfileName(
  uid: string,
  profileId: string,
  name: string
): Promise<void> {
  const safeName = sanitizeProfileName(name);
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'profiles', profileId), {
      name: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export async function updateCloudProfileStrategy(
  uid: string,
  profileId: string,
  strategy: StrategyConfig
): Promise<void> {
  const profilePath = `users/${uid}/profiles/${profileId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'profiles', profileId), {
      strategy: sanitizeStrategyForCloud(strategy),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export async function updateCloudStrategy(
  uid: string,
  strategy: StrategyConfig
): Promise<void> {
  const userPath = `users/${uid}`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      strategy: sanitizeStrategyForCloud(strategy),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}
