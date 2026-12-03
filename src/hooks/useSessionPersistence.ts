import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { AuthStatus } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ProfilesMap,
  StrategyConfig,
  SyncStatus,
  TableProfile,
} from '../types';
import {
  bootstrapUserCloudSession,
  createCloudProfile,
  DEFAULT_CLOUD_PROFILE_ID,
  DEFAULT_CLOUD_PROFILE_NAME,
  deleteCloudProfile,
  MAX_CHIPS_COUNT,
  MAX_CHIP_VALUE,
  MAX_PROFILE_NAME_LENGTH,
  sanitizeChipsForCloud,
  sanitizeProfileName,
  sanitizeStrategyForCloud,
  selectCloudProfile,
  updateCloudProfileChips,
  updateCloudProfileHasX2,
  updateCloudStrategy,
} from '../utils/cloudSync';
import {
  DEFAULT_PROFILES,
  DEFAULT_STRATEGY,
  loadCurrentProfileName,
  loadProfiles,
  loadStrategyConfig,
  saveCurrentProfileName,
  saveProfiles,
  saveStrategyConfig,
} from '../utils/storage';

interface CloudProfileRecord {
  id: string;
  name: string;
  chips: number[];
  hasX2: boolean;
  createdAtMs: number;
}

const FALLBACK_PROFILE: TableProfile = {
  chips: [1, 5, 25, 100, 500, 1000],
  hasX2: true,
};

const STRATEGY_SAVE_DEBOUNCE_MS = 450;

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val) {
    try {
      return (val as Timestamp).toMillis();
    } catch {
      return 0;
    }
  }
  return 0;
}

export function useSessionPersistence(
  user: User | null,
  authStatus: AuthStatus
) {
  const isCloudMode = authStatus === 'authenticated' && user !== null;

  // Local (device) state — preserved untouched when signing into Google
  const [localProfiles, setLocalProfiles] = useState<ProfilesMap>(() =>
    loadProfiles()
  );
  const [localCurrentProfileName, setLocalCurrentProfileName] = useState<string>(
    () => loadCurrentProfileName(loadProfiles())
  );
  const [localStrategy, setLocalStrategy] = useState<StrategyConfig>(() =>
    loadStrategyConfig()
  );

  // Cloud (Firestore) state — strictly isolated from local profiles
  const [cloudProfilesList, setCloudProfilesList] = useState<
    CloudProfileRecord[]
  >([]);
  const [cloudActiveProfileId, setCloudActiveProfileId] = useState<string>(
    DEFAULT_CLOUD_PROFILE_ID
  );
  const [cloudStrategy, setCloudStrategy] = useState<StrategyConfig>(() => ({
    ...DEFAULT_STRATEGY,
  }));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const bootstrappingUidRef = useRef<string | null>(null);
  const strategyDebounceRef = useRef<number | null>(null);
  const pendingStrategyDirtyRef = useRef<boolean>(false);
  const cloudSessionReadyRef = useRef<boolean>(false);
  const cloudProfilesReadyRef = useRef<boolean>(false);

  // Throw fatal Firestore permission errors into ErrorBoundary cleanly
  if (fatalError) {
    throw fatalError;
  }

  // Persist local state only while operating in local (anonymous) mode
  useEffect(() => {
    if (authStatus === 'anonymous') {
      saveProfiles(localProfiles);
    }
  }, [authStatus, localProfiles]);

  useEffect(() => {
    if (authStatus === 'anonymous') {
      saveCurrentProfileName(localCurrentProfileName);
    }
  }, [authStatus, localCurrentProfileName]);

  useEffect(() => {
    if (authStatus === 'anonymous') {
      saveStrategyConfig(localStrategy);
    }
  }, [authStatus, localStrategy]);

  // Clear pending strategy debounce helper
  const clearStrategyDebounce = useCallback(() => {
    if (strategyDebounceRef.current !== null) {
      window.clearTimeout(strategyDebounceRef.current);
      strategyDebounceRef.current = null;
    }
  }, []);

  // Subscribe to Firestore strictly when authenticated
  useEffect(() => {
    clearStrategyDebounce();
    pendingStrategyDirtyRef.current = false;
    cloudSessionReadyRef.current = false;
    cloudProfilesReadyRef.current = false;

    if (!isCloudMode || !user) {
      bootstrappingUidRef.current = null;
      setCloudProfilesList([]);
      setCloudActiveProfileId(DEFAULT_CLOUD_PROFILE_ID);
      setCloudStrategy({ ...DEFAULT_STRATEGY });
      setSyncError(null);
      setSyncStatus(authStatus === 'loading' ? 'loading' : 'local');
      return;
    }

    const uid = user.uid;
    setSyncStatus('loading');
    setSyncError(null);

    const markSyncedIfReady = () => {
      if (cloudSessionReadyRef.current && cloudProfilesReadyRef.current) {
        setSyncStatus((prev) => (prev === 'saving' ? 'saving' : 'synced'));
      }
    };

    const userDocPath = `users/${uid}`;
    const profilesColPath = `users/${uid}/profiles`;

    const unsubscribeUser = onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        if (!snapshot.exists()) {
          if (bootstrappingUidRef.current !== uid) {
            bootstrappingUidRef.current = uid;
            void bootstrapUserCloudSession(uid).catch((err) => {
              bootstrappingUidRef.current = null;
              setSyncStatus('error');
              setSyncError(
                'No se pudo inicializar tu perfil en la nube. Intenta recargar.'
              );
              if (err instanceof Error) {
                setFatalError(err);
              }
            });
          }
          return;
        }

        const data = snapshot.data();
        if (typeof data.activeProfileId === 'string' && data.activeProfileId) {
          setCloudActiveProfileId(data.activeProfileId);
        }

        if (!pendingStrategyDirtyRef.current && data.strategy) {
          setCloudStrategy(
            sanitizeStrategyForCloud(data.strategy as Partial<StrategyConfig>)
          );
        }

        cloudSessionReadyRef.current = true;
        markSyncedIfReady();
      },
      (error) => {
        setSyncStatus('error');
        try {
          handleFirestoreError(error, OperationType.GET, userDocPath);
        } catch (wrapped) {
          if (wrapped instanceof Error) {
            setFatalError(wrapped);
          }
        }
      }
    );

    const profilesQuery = query(
      collection(db, 'users', uid, 'profiles'),
      where('uid', '==', uid)
    );

    const unsubscribeProfiles = onSnapshot(
      profilesQuery,
      (querySnapshot) => {
        const nextList: CloudProfileRecord[] = querySnapshot.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              name:
                typeof d.name === 'string' && d.name.trim()
                  ? d.name.trim()
                  : DEFAULT_CLOUD_PROFILE_NAME,
              chips: sanitizeChipsForCloud(d.chips),
              hasX2: typeof d.hasX2 === 'boolean' ? d.hasX2 : true,
              createdAtMs: timestampToMs(d.createdAt),
            };
          })
          .sort((a, b) => {
            if (a.createdAtMs !== b.createdAtMs) {
              return a.createdAtMs - b.createdAtMs;
            }
            return a.name.localeCompare(b.name, 'es');
          });

        setCloudProfilesList(nextList);
        cloudProfilesReadyRef.current = true;
        markSyncedIfReady();
      },
      (error) => {
        setSyncStatus('error');
        try {
          handleFirestoreError(error, OperationType.LIST, profilesColPath);
        } catch (wrapped) {
          if (wrapped instanceof Error) {
            setFatalError(wrapped);
          }
        }
      }
    );

    return () => {
      clearStrategyDebounce();
      unsubscribeUser();
      unsubscribeProfiles();
    };
  }, [authStatus, clearStrategyDebounce, isCloudMode, user]);

  // Build ProfilesMap & active profile resolution cleanly for both modes
  const cloudProfilesMap = useMemo<ProfilesMap>(() => {
    if (cloudProfilesList.length === 0) {
      return { ...DEFAULT_PROFILES };
    }
    const map: ProfilesMap = {};
    for (const item of cloudProfilesList) {
      map[item.name] = {
        chips: item.chips,
        hasX2: item.hasX2,
      };
    }
    return map;
  }, [cloudProfilesList]);

  const activeCloudRecord = useMemo<CloudProfileRecord | null>(() => {
    if (cloudProfilesList.length === 0) return null;
    return (
      cloudProfilesList.find((p) => p.id === cloudActiveProfileId) ??
      cloudProfilesList[0]
    );
  }, [cloudActiveProfileId, cloudProfilesList]);

  const profiles = isCloudMode ? cloudProfilesMap : localProfiles;

  const resolvedProfileName = isCloudMode
    ? activeCloudRecord?.name ?? DEFAULT_CLOUD_PROFILE_NAME
    : localProfiles[localCurrentProfileName]
      ? localCurrentProfileName
      : Object.keys(localProfiles)[0] ?? DEFAULT_CLOUD_PROFILE_NAME;

  const currentProfile: TableProfile = isCloudMode
    ? activeCloudRecord
      ? { chips: activeCloudRecord.chips, hasX2: activeCloudRecord.hasX2 }
      : FALLBACK_PROFILE
    : localProfiles[resolvedProfileName] ?? FALLBACK_PROFILE;

  const strategy = isCloudMode ? cloudStrategy : localStrategy;

  const runCloudMutation = useCallback(
    async (task: () => Promise<void>, fallbackErrorMessage: string) => {
      setSyncStatus('saving');
      setSyncError(null);
      try {
        await task();
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        if (
          err instanceof Error &&
          (err.message.includes('Missing or insufficient permissions') ||
            err.message.includes('Quota exceeded'))
        ) {
          setFatalError(err);
          return;
        }
        setSyncError(fallbackErrorMessage);
      }
    },
    []
  );

  const scheduleCloudStrategySave = useCallback(
    (uid: string, nextStrategy: StrategyConfig) => {
      clearStrategyDebounce();
      pendingStrategyDirtyRef.current = true;
      setSyncStatus('saving');
      setSyncError(null);

      strategyDebounceRef.current = window.setTimeout(() => {
        strategyDebounceRef.current = null;
        void updateCloudStrategy(uid, nextStrategy)
          .then(() => {
            pendingStrategyDirtyRef.current = false;
            setSyncStatus('synced');
          })
          .catch((err) => {
            pendingStrategyDirtyRef.current = false;
            setSyncStatus('error');
            if (
              err instanceof Error &&
              (err.message.includes('Missing or insufficient permissions') ||
                err.message.includes('Quota exceeded'))
            ) {
              setFatalError(err);
              return;
            }
            setSyncError(
              'No se pudo guardar la estrategia en la nube. Intenta de nuevo.'
            );
          });
      }, STRATEGY_SAVE_DEBOUNCE_MS);
    },
    [clearStrategyDebounce]
  );

  const handleSelectProfile = useCallback(
    (name: string) => {
      if (!isCloudMode || !user) {
        if (localProfiles[name]) {
          setLocalCurrentProfileName(name);
        }
        return;
      }

      const target = cloudProfilesList.find((p) => p.name === name);
      if (!target || target.id === cloudActiveProfileId) return;

      setCloudActiveProfileId(target.id);
      void runCloudMutation(
        () => selectCloudProfile(user.uid, target.id),
        'No se pudo cambiar el perfil activo en la nube.'
      );
    },
    [
      cloudActiveProfileId,
      cloudProfilesList,
      isCloudMode,
      localProfiles,
      runCloudMutation,
      user,
    ]
  );

  const handleCreateProfile = useCallback(
    (rawName: string): string | null => {
      const trimmed = sanitizeProfileName(rawName);
      if (!trimmed) {
        return 'Ingresa un nombre válido para el nuevo perfil.';
      }
      if (rawName.trim().length > MAX_PROFILE_NAME_LENGTH) {
        return `El nombre del perfil no puede superar ${MAX_PROFILE_NAME_LENGTH} caracteres.`;
      }

      const existingNames = isCloudMode
        ? cloudProfilesList.map((p) => p.name)
        : Object.keys(localProfiles);

      const exists = existingNames.some(
        (k) => k.toLowerCase() === trimmed.toLowerCase()
      );
      if (exists) {
        return 'Ya existe un perfil con ese nombre.';
      }

      const initialProfile: TableProfile = {
        chips: [10, 50, 100],
        hasX2: true,
      };

      if (!isCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [trimmed]: initialProfile,
        }));
        setLocalCurrentProfileName(trimmed);
        return null;
      }

      if (syncStatus === 'loading') {
        return 'Espera un momento mientras cargan tus perfiles en la nube.';
      }

      void runCloudMutation(async () => {
        const newId = await createCloudProfile(user.uid, trimmed, initialProfile);
        setCloudActiveProfileId(newId);
      }, 'No se pudo guardar el nuevo perfil en la nube.');

      return null;
    },
    [
      cloudProfilesList,
      isCloudMode,
      localProfiles,
      runCloudMutation,
      syncStatus,
      user,
    ]
  );

  const handleDeleteProfile = useCallback(
    (name: string): string | null => {
      if (!isCloudMode || !user) {
        const keys = Object.keys(localProfiles);
        if (keys.length <= 1) {
          return 'No puedes eliminar el último perfil disponible.';
        }
        const nextProfiles = { ...localProfiles };
        delete nextProfiles[name];
        const nextKey = Object.keys(nextProfiles)[0];
        setLocalProfiles(nextProfiles);
        setLocalCurrentProfileName(nextKey);
        return null;
      }

      if (cloudProfilesList.length <= 1) {
        return 'No puedes eliminar el último perfil disponible.';
      }

      const target = cloudProfilesList.find((p) => p.name === name);
      if (!target) {
        return 'No se encontró el perfil seleccionado.';
      }

      const remaining = cloudProfilesList.filter((p) => p.id !== target.id);
      const nextActive = remaining[0];
      if (!nextActive) {
        return 'No puedes eliminar el último perfil disponible.';
      }

      setCloudActiveProfileId(nextActive.id);
      void runCloudMutation(
        () => deleteCloudProfile(user.uid, target.id, nextActive.id),
        'No se pudo eliminar el perfil en la nube.'
      );
      return null;
    },
    [cloudProfilesList, isCloudMode, localProfiles, runCloudMutation, user]
  );

  const handleAddChip = useCallback(
    (value: number): string | null => {
      const rounded = Math.round(value * 100) / 100;
      if (!Number.isFinite(rounded) || rounded <= 0 || rounded > MAX_CHIP_VALUE) {
        return 'Ingresa una ficha válida menor o igual a 1,000,000,000.';
      }
      if (currentProfile.chips.includes(rounded)) {
        return 'Esa ficha ya está añadida en este perfil.';
      }
      if (currentProfile.chips.length >= MAX_CHIPS_COUNT) {
        return `Cada perfil admite hasta ${MAX_CHIPS_COUNT} fichas distintas.`;
      }

      const nextChips = [...currentProfile.chips, rounded].sort((a, b) => a - b);

      if (!isCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...currentProfile,
            chips: nextChips,
          },
        }));
        return null;
      }

      if (!activeCloudRecord) {
        return 'Espera un momento mientras cargan tus perfiles.';
      }

      setCloudProfilesList((prev) =>
        prev.map((p) =>
          p.id === activeCloudRecord.id ? { ...p, chips: nextChips } : p
        )
      );
      void runCloudMutation(
        () => updateCloudProfileChips(user.uid, activeCloudRecord.id, nextChips),
        'No se pudo guardar la nueva ficha en la nube.'
      );
      return null;
    },
    [
      activeCloudRecord,
      currentProfile,
      isCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const handleRemoveChip = useCallback(
    (value: number) => {
      const nextChips = currentProfile.chips.filter((c) => c !== value);

      if (!isCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...currentProfile,
            chips: nextChips,
          },
        }));
        return;
      }

      if (!activeCloudRecord) return;

      setCloudProfilesList((prev) =>
        prev.map((p) =>
          p.id === activeCloudRecord.id ? { ...p, chips: nextChips } : p
        )
      );
      void runCloudMutation(
        () => updateCloudProfileChips(user.uid, activeCloudRecord.id, nextChips),
        'No se pudo quitar la ficha en la nube.'
      );
    },
    [
      activeCloudRecord,
      currentProfile,
      isCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const handleToggleHasX2 = useCallback(
    (hasX2: boolean) => {
      if (!isCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...currentProfile,
            hasX2,
          },
        }));
        return;
      }

      if (!activeCloudRecord) return;

      setCloudProfilesList((prev) =>
        prev.map((p) =>
          p.id === activeCloudRecord.id ? { ...p, hasX2 } : p
        )
      );
      void runCloudMutation(
        () => updateCloudProfileHasX2(user.uid, activeCloudRecord.id, hasX2),
        'No se pudo actualizar la opción x2 en la nube.'
      );
    },
    [
      activeCloudRecord,
      currentProfile,
      isCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const handleUpdateStrategy = useCallback(
    (patch: Partial<StrategyConfig>) => {
      if (!isCloudMode || !user) {
        setLocalStrategy((prev) => ({ ...prev, ...patch }));
        return;
      }

      setCloudStrategy((prev) => {
        const next = sanitizeStrategyForCloud({ ...prev, ...patch });
        if (cloudSessionReadyRef.current) {
          scheduleCloudStrategySave(user.uid, next);
        }
        return next;
      });
    },
    [isCloudMode, scheduleCloudStrategySave, user]
  );

  const handleToggleTwoDozens = useCallback(
    (enabled: boolean) => {
      const transform = (prev: StrategyConfig): StrategyConfig => {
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
      };

      if (!isCloudMode || !user) {
        setLocalStrategy(transform);
        return;
      }

      setCloudStrategy((prev) => {
        const next = sanitizeStrategyForCloud(transform(prev));
        if (cloudSessionReadyRef.current) {
          scheduleCloudStrategySave(user.uid, next);
        }
        return next;
      });
    },
    [isCloudMode, scheduleCloudStrategySave, user]
  );

  const handleResetStrategy = useCallback(() => {
    const resetCopy = { ...DEFAULT_STRATEGY };
    if (!isCloudMode || !user) {
      setLocalStrategy(resetCopy);
      return;
    }

    setCloudStrategy(resetCopy);
    if (cloudSessionReadyRef.current) {
      scheduleCloudStrategySave(user.uid, resetCopy);
    }
  }, [isCloudMode, scheduleCloudStrategySave, user]);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  return {
    profiles,
    currentProfileName: resolvedProfileName,
    currentProfile,
    strategy,
    syncStatus,
    syncError,
    isCloudLoading: isCloudMode && syncStatus === 'loading',
    clearSyncError,
    handleSelectProfile,
    handleCreateProfile,
    handleDeleteProfile,
    handleAddChip,
    handleRemoveChip,
    handleToggleHasX2,
    handleUpdateStrategy,
    handleToggleTwoDozens,
    handleResetStrategy,
  };
}
