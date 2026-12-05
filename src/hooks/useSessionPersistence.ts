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
  updateCloudProfileName,
  updateCloudProfileStrategy,
} from '../utils/cloudSync';
import {
  broadcastLocalProfileRename,
  DEFAULT_PROFILES,
  DEFAULT_STRATEGY,
  LAST_RENAME_STORAGE_KEY,
  loadProfiles,
  loadTabCloudProfileId,
  loadTabLocalProfileName,
  PROFILES_STORAGE_KEY,
  readLastLocalProfileRename,
  saveProfiles,
  saveTabCloudProfileId,
  saveTabLocalProfileName,
} from '../utils/storage';

interface CloudProfileRecord {
  id: string;
  name: string;
  chips: number[];
  hasX2: boolean;
  strategy: StrategyConfig | null;
  createdAtMs: number;
}

const FALLBACK_PROFILE: TableProfile = {
  chips: [1, 5, 25, 100, 500, 1000],
  hasX2: true,
  strategy: { ...DEFAULT_STRATEGY },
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

function clampStrategyLevels(
  prev: StrategyConfig,
  patch: Partial<StrategyConfig>
): StrategyConfig {
  const merged = { ...prev, ...patch };
  const maxLevels = Math.min(
    50,
    Math.max(5, Math.round(merged.maxLevels || 15))
  );
  const startLevel = Math.min(
    maxLevels,
    Math.max(1, Math.round(merged.startLevel || 1))
  );
  return {
    ...merged,
    maxLevels,
    startLevel,
  };
}

export function useSessionPersistence(
  user: User | null,
  authStatus: AuthStatus
) {
  const isCloudMode = authStatus === 'authenticated' && user !== null;

  // Local (device) state — profiles store their own independent strategy,
  // while active profile selection is isolated per browser tab via sessionStorage.
  const [localProfiles, setLocalProfiles] = useState<ProfilesMap>(() =>
    loadProfiles()
  );
  const [localCurrentProfileName, setLocalCurrentProfileName] = useState<string>(
    () => loadTabLocalProfileName(loadProfiles())
  );

  // Cloud (Firestore) state — each profile document carries its own strategy,
  // and each tab tracks its own cloudActiveProfileId via sessionStorage.
  const [cloudProfilesList, setCloudProfilesList] = useState<
    CloudProfileRecord[]
  >([]);
  const [cloudActiveProfileId, setCloudActiveProfileId] = useState<string>(
    () => loadTabCloudProfileId() ?? DEFAULT_CLOUD_PROFILE_ID
  );
  const [cloudLegacyStrategy, setCloudLegacyStrategy] = useState<StrategyConfig>(
    () => ({ ...DEFAULT_STRATEGY })
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [cloudFallbackActive, setCloudFallbackActive] = useState(false);

  const effectiveCloudMode = isCloudMode && !cloudFallbackActive;

  const bootstrappingUidRef = useRef<string | null>(null);
  const strategyDebounceRef = useRef<number | null>(null);
  const pendingStrategyWriteRef = useRef<{
    uid: string;
    profileId: string;
    strategy: StrategyConfig;
  } | null>(null);
  const cloudSessionReadyRef = useRef<boolean>(false);
  const cloudProfilesReadyRef = useRef<boolean>(false);
  const hasTabChosenCloudProfileRef = useRef<boolean>(
    loadTabCloudProfileId() !== null
  );
  const skipNextLocalProfilesWriteRef = useRef<boolean>(false);
  const localCurrentProfileNameRef = useRef<string>(localCurrentProfileName);
  const cloudProfilesListRef = useRef<CloudProfileRecord[]>([]);
  const cloudActiveProfileIdRef = useRef<string>(cloudActiveProfileId);
  const cloudLegacyStrategyRef = useRef<StrategyConfig>(cloudLegacyStrategy);

  localCurrentProfileNameRef.current = localCurrentProfileName;
  cloudProfilesListRef.current = cloudProfilesList;
  cloudActiveProfileIdRef.current = cloudActiveProfileId;
  cloudLegacyStrategyRef.current = cloudLegacyStrategy;

  // Reset fallback when authentication session changes (e.g., sign out / sign in)
  useEffect(() => {
    setCloudFallbackActive(false);
  }, [authStatus, user?.uid]);

  // Persist local profiles in anonymous mode or local fallback mode
  useEffect(() => {
    if (authStatus === 'anonymous' || cloudFallbackActive) {
      if (skipNextLocalProfilesWriteRef.current) {
        skipNextLocalProfilesWriteRef.current = false;
        return;
      }
      saveProfiles(localProfiles);
    }
  }, [authStatus, cloudFallbackActive, localProfiles]);

  // Persist per-tab active local profile selection in sessionStorage (and default in localStorage)
  useEffect(() => {
    if (authStatus === 'anonymous' || cloudFallbackActive) {
      saveTabLocalProfileName(localCurrentProfileName);
    }
  }, [authStatus, cloudFallbackActive, localCurrentProfileName]);

  // Cross-tab synchronization in local mode:
  // Updates ONLY affect this tab if another tab modified the SAME open profile (or added/deleted/renamed profiles).
  useEffect(() => {
    if (effectiveCloudMode) return;

    const handleStorageEvent = (event: StorageEvent) => {
      if (
        event.key !== PROFILES_STORAGE_KEY &&
        event.key !== LAST_RENAME_STORAGE_KEY
      ) {
        return;
      }

      const freshProfiles = loadProfiles();
      skipNextLocalProfilesWriteRef.current = true;
      setLocalProfiles(freshProfiles);

      const currentTabName = localCurrentProfileNameRef.current;
      if (!freshProfiles[currentTabName]) {
        const lastRename = readLastLocalProfileRename();
        if (
          lastRename &&
          lastRename.from === currentTabName &&
          freshProfiles[lastRename.to] &&
          Date.now() - lastRename.ts < 10_000
        ) {
          setLocalCurrentProfileName(lastRename.to);
        } else {
          const fallbackName = Object.keys(freshProfiles)[0];
          if (fallbackName) {
            setLocalCurrentProfileName(fallbackName);
          }
        }
      }
    };

    window.addEventListener('storage', handleStorageEvent);
    return () => window.removeEventListener('storage', handleStorageEvent);
  }, [effectiveCloudMode]);

  const clearStrategyDebounce = useCallback(() => {
    if (strategyDebounceRef.current !== null) {
      window.clearTimeout(strategyDebounceRef.current);
      strategyDebounceRef.current = null;
    }
  }, []);

  const activateLocalFallback = useCallback(
    (err: unknown, fallbackMessage: string) => {
      clearStrategyDebounce();
      pendingStrategyWriteRef.current = null;

      // Preserve any already-loaded cloud profiles (with their independent strategies) in local state
      const loadedProfiles = cloudProfilesListRef.current;
      if (cloudProfilesReadyRef.current && loadedProfiles.length > 0) {
        const snapshotMap: ProfilesMap = {};
        for (const item of loadedProfiles) {
          snapshotMap[item.name] = {
            chips: item.chips,
            hasX2: item.hasX2,
            strategy: item.strategy ?? { ...cloudLegacyStrategyRef.current },
          };
        }
        const activeRecord =
          loadedProfiles.find((p) => p.id === cloudActiveProfileIdRef.current) ??
          loadedProfiles[0];
        setLocalProfiles(snapshotMap);
        if (activeRecord) {
          setLocalCurrentProfileName(activeRecord.name);
        }
      }

      const messageText = err instanceof Error ? err.message : String(err ?? '');
      let userMessage = `${fallbackMessage} Puedes continuar trabajando localmente; tus cambios se guardarán en este dispositivo.`;
      if (messageText.includes('Quota exceeded')) {
        userMessage =
          'Se alcanzó el límite diario de la base de datos. Puedes continuar trabajando localmente; tus cambios se guardarán en este dispositivo.';
      } else if (
        messageText.includes('Missing or insufficient permissions') ||
        messageText.includes('permission-denied')
      ) {
        userMessage =
          'No se pudo sincronizar con la nube por un error de permisos. Puedes continuar trabajando localmente; tus cambios se guardarán en este dispositivo.';
      }

      setCloudFallbackActive(true);
      setSyncStatus('error');
      setSyncError(userMessage);
    },
    [clearStrategyDebounce]
  );

  const flushPendingCloudStrategySave = useCallback(() => {
    const pending = pendingStrategyWriteRef.current;
    clearStrategyDebounce();
    if (!pending) return;

    const { uid, profileId, strategy: strategyToSave } = pending;
    void updateCloudProfileStrategy(uid, profileId, strategyToSave)
      .then(() => {
        if (
          pendingStrategyWriteRef.current?.profileId === profileId &&
          pendingStrategyWriteRef.current?.strategy === strategyToSave
        ) {
          pendingStrategyWriteRef.current = null;
        }
        setSyncStatus('synced');
      })
      .catch((err) => {
        if (pendingStrategyWriteRef.current?.profileId === profileId) {
          pendingStrategyWriteRef.current = null;
        }
        activateLocalFallback(
          err,
          'No se pudo guardar la estrategia del perfil en la nube.'
        );
      });
  }, [activateLocalFallback, clearStrategyDebounce]);

  const scheduleCloudProfileStrategySave = useCallback(
    (uid: string, profileId: string, nextStrategy: StrategyConfig) => {
      // If another profile had a pending unsaved edit, flush it immediately before switching target
      if (
        pendingStrategyWriteRef.current &&
        pendingStrategyWriteRef.current.profileId !== profileId
      ) {
        flushPendingCloudStrategySave();
      } else {
        clearStrategyDebounce();
      }

      pendingStrategyWriteRef.current = {
        uid,
        profileId,
        strategy: nextStrategy,
      };
      setSyncStatus('saving');
      setSyncError(null);

      strategyDebounceRef.current = window.setTimeout(() => {
        strategyDebounceRef.current = null;
        flushPendingCloudStrategySave();
      }, STRATEGY_SAVE_DEBOUNCE_MS);
    },
    [clearStrategyDebounce, flushPendingCloudStrategySave]
  );

  // Subscribe to Firestore strictly when authenticated and not in local fallback mode
  useEffect(() => {
    clearStrategyDebounce();
    pendingStrategyWriteRef.current = null;
    cloudSessionReadyRef.current = false;
    cloudProfilesReadyRef.current = false;

    if (!effectiveCloudMode || !user) {
      bootstrappingUidRef.current = null;
      if (!isCloudMode) {
        setCloudProfilesList([]);
        setCloudLegacyStrategy({ ...DEFAULT_STRATEGY });
        setSyncError(null);
        setSyncStatus(authStatus === 'loading' ? 'loading' : 'local');
      }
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
              activateLocalFallback(
                err,
                'No se pudo inicializar tu perfil en la nube.'
              );
            });
          }
          return;
        }

        const data = snapshot.data();

        // Only use server activeProfileId to initialize a brand-new tab;
        // never override this tab's own selected profile when another tab switches profiles.
        if (
          !hasTabChosenCloudProfileRef.current &&
          typeof data.activeProfileId === 'string' &&
          data.activeProfileId
        ) {
          hasTabChosenCloudProfileRef.current = true;
          setCloudActiveProfileId(data.activeProfileId);
          saveTabCloudProfileId(data.activeProfileId);
        }

        if (data.strategy) {
          setCloudLegacyStrategy(
            sanitizeStrategyForCloud(data.strategy as Partial<StrategyConfig>)
          );
        }

        cloudSessionReadyRef.current = true;
        markSyncedIfReady();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, userDocPath);
        } catch (wrapped) {
          activateLocalFallback(
            wrapped,
            'No se pudo cargar tu sesión desde la nube.'
          );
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
        const pending = pendingStrategyWriteRef.current;

        const nextList: CloudProfileRecord[] = querySnapshot.docs
          .map((docSnap) => {
            const d = docSnap.data();
            const parsedStrategy =
              d.strategy && typeof d.strategy === 'object'
                ? sanitizeStrategyForCloud(
                    d.strategy as Partial<StrategyConfig>
                  )
                : null;

            const resolvedStrategy =
              pending && pending.profileId === docSnap.id
                ? pending.strategy
                : parsedStrategy;

            return {
              id: docSnap.id,
              name:
                typeof d.name === 'string' && d.name.trim()
                  ? d.name.trim()
                  : DEFAULT_CLOUD_PROFILE_NAME,
              chips: sanitizeChipsForCloud(d.chips),
              hasX2: typeof d.hasX2 === 'boolean' ? d.hasX2 : true,
              strategy: resolvedStrategy,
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

        // If this tab's chosen profile no longer exists (e.g. deleted from another tab), fall back cleanly
        if (
          nextList.length > 0 &&
          !nextList.some((p) => p.id === cloudActiveProfileIdRef.current)
        ) {
          const fallbackId = nextList[0].id;
          hasTabChosenCloudProfileRef.current = true;
          setCloudActiveProfileId(fallbackId);
          saveTabCloudProfileId(fallbackId);
        }

        cloudProfilesReadyRef.current = true;
        markSyncedIfReady();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, profilesColPath);
        } catch (wrapped) {
          activateLocalFallback(
            wrapped,
            'No se pudieron cargar tus perfiles desde la nube.'
          );
        }
      }
    );

    return () => {
      clearStrategyDebounce();
      unsubscribeUser();
      unsubscribeProfiles();
    };
  }, [
    activateLocalFallback,
    authStatus,
    clearStrategyDebounce,
    effectiveCloudMode,
    isCloudMode,
    user,
  ]);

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
        strategy: item.strategy ?? cloudLegacyStrategy,
      };
    }
    return map;
  }, [cloudLegacyStrategy, cloudProfilesList]);

  const activeCloudRecord = useMemo<CloudProfileRecord | null>(() => {
    if (cloudProfilesList.length === 0) return null;
    return (
      cloudProfilesList.find((p) => p.id === cloudActiveProfileId) ??
      cloudProfilesList[0]
    );
  }, [cloudActiveProfileId, cloudProfilesList]);

  const profiles = effectiveCloudMode ? cloudProfilesMap : localProfiles;

  const resolvedProfileName = effectiveCloudMode
    ? activeCloudRecord?.name ?? DEFAULT_CLOUD_PROFILE_NAME
    : localProfiles[localCurrentProfileName]
      ? localCurrentProfileName
      : Object.keys(localProfiles)[0] ?? DEFAULT_CLOUD_PROFILE_NAME;

  const currentProfile: TableProfile = effectiveCloudMode
    ? activeCloudRecord
      ? {
          chips: activeCloudRecord.chips,
          hasX2: activeCloudRecord.hasX2,
          strategy: activeCloudRecord.strategy ?? cloudLegacyStrategy,
        }
      : FALLBACK_PROFILE
    : localProfiles[resolvedProfileName] ?? FALLBACK_PROFILE;

  const strategy: StrategyConfig = effectiveCloudMode
    ? activeCloudRecord?.strategy ?? cloudLegacyStrategy
    : localProfiles[resolvedProfileName]?.strategy ?? DEFAULT_STRATEGY;

  const runCloudMutation = useCallback(
    async (task: () => Promise<void>, fallbackErrorMessage: string) => {
      setSyncStatus('saving');
      setSyncError(null);
      try {
        await task();
        setSyncStatus('synced');
      } catch (err) {
        activateLocalFallback(err, fallbackErrorMessage);
      }
    },
    [activateLocalFallback]
  );

  const handleSelectProfile = useCallback(
    (name: string) => {
      if (!effectiveCloudMode || !user) {
        if (localProfiles[name]) {
          setLocalCurrentProfileName(name);
        }
        return;
      }

      const target = cloudProfilesList.find((p) => p.name === name);
      if (!target || target.id === cloudActiveProfileId) return;

      // Flush any unsaved strategy edit on the previous profile before switching this tab
      flushPendingCloudStrategySave();

      hasTabChosenCloudProfileRef.current = true;
      setCloudActiveProfileId(target.id);
      saveTabCloudProfileId(target.id);

      // Update default activeProfileId for brand-new future tabs; other open tabs ignore this change
      void runCloudMutation(
        () => selectCloudProfile(user.uid, target.id),
        'No se pudo guardar la selección de perfil en la nube.'
      );
    },
    [
      cloudActiveProfileId,
      cloudProfilesList,
      effectiveCloudMode,
      flushPendingCloudStrategySave,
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

      const existingNames = effectiveCloudMode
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
        strategy: { ...DEFAULT_STRATEGY },
      };

      if (!effectiveCloudMode || !user) {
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

      flushPendingCloudStrategySave();

      void runCloudMutation(async () => {
        const newId = await createCloudProfile(user.uid, trimmed, initialProfile);
        hasTabChosenCloudProfileRef.current = true;
        setCloudActiveProfileId(newId);
        saveTabCloudProfileId(newId);
      }, 'No se pudo guardar el nuevo perfil en la nube.');

      return null;
    },
    [
      cloudProfilesList,
      effectiveCloudMode,
      flushPendingCloudStrategySave,
      localProfiles,
      runCloudMutation,
      syncStatus,
      user,
    ]
  );

  const handleDeleteProfile = useCallback(
    (name: string): string | null => {
      if (!effectiveCloudMode || !user) {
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

      if (pendingStrategyWriteRef.current?.profileId === target.id) {
        clearStrategyDebounce();
        pendingStrategyWriteRef.current = null;
      }

      hasTabChosenCloudProfileRef.current = true;
      setCloudActiveProfileId(nextActive.id);
      saveTabCloudProfileId(nextActive.id);
      void runCloudMutation(
        () => deleteCloudProfile(user.uid, target.id, nextActive.id),
        'No se pudo eliminar el perfil en la nube.'
      );
      return null;
    },
    [
      clearStrategyDebounce,
      cloudProfilesList,
      effectiveCloudMode,
      localProfiles,
      runCloudMutation,
      user,
    ]
  );

  const handleRenameProfile = useCallback(
    (rawNewName: string): string | null => {
      const trimmed = sanitizeProfileName(rawNewName);
      if (!trimmed) {
        return 'Ingresa un título válido para el perfil.';
      }
      if (rawNewName.trim().length > MAX_PROFILE_NAME_LENGTH) {
        return `El título del perfil no puede superar ${MAX_PROFILE_NAME_LENGTH} caracteres.`;
      }

      if (trimmed === resolvedProfileName) {
        return null;
      }

      const otherNames = effectiveCloudMode
        ? cloudProfilesList
            .filter((p) => p.id !== activeCloudRecord?.id)
            .map((p) => p.name)
        : Object.keys(localProfiles).filter((k) => k !== resolvedProfileName);

      const duplicate = otherNames.some(
        (k) => k.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) {
        return 'Ya existe otro perfil con ese título.';
      }

      if (!effectiveCloudMode || !user) {
        broadcastLocalProfileRename(resolvedProfileName, trimmed);
        setLocalProfiles((prev) => {
          const next: ProfilesMap = {};
          for (const [key, val] of Object.entries(prev)) {
            if (key === resolvedProfileName) {
              next[trimmed] = val;
            } else {
              next[key] = val;
            }
          }
          return next;
        });
        setLocalCurrentProfileName(trimmed);
        return null;
      }

      if (syncStatus === 'loading' || !activeCloudRecord) {
        return 'Espera un momento mientras cargan tus perfiles en la nube.';
      }

      const targetId = activeCloudRecord.id;
      setCloudProfilesList((prev) =>
        prev.map((p) => (p.id === targetId ? { ...p, name: trimmed } : p))
      );
      void runCloudMutation(
        () => updateCloudProfileName(user.uid, targetId, trimmed),
        'No se pudo cambiar el título del perfil en la nube.'
      );
      return null;
    },
    [
      activeCloudRecord,
      cloudProfilesList,
      effectiveCloudMode,
      localProfiles,
      resolvedProfileName,
      runCloudMutation,
      syncStatus,
      user,
    ]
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

      if (!effectiveCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...(prev[resolvedProfileName] ?? currentProfile),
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
      effectiveCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const handleRemoveChip = useCallback(
    (value: number) => {
      const nextChips = currentProfile.chips.filter((c) => c !== value);

      if (!effectiveCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...(prev[resolvedProfileName] ?? currentProfile),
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
      effectiveCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const handleToggleHasX2 = useCallback(
    (hasX2: boolean) => {
      if (!effectiveCloudMode || !user) {
        setLocalProfiles((prev) => ({
          ...prev,
          [resolvedProfileName]: {
            ...(prev[resolvedProfileName] ?? currentProfile),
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
      effectiveCloudMode,
      resolvedProfileName,
      runCloudMutation,
      user,
    ]
  );

  const applyStrategyTransform = useCallback(
    (transform: (prev: StrategyConfig) => StrategyConfig) => {
      if (!effectiveCloudMode || !user) {
        setLocalProfiles((prev) => {
          const target = prev[resolvedProfileName] ?? FALLBACK_PROFILE;
          const baseStrategy = target.strategy ?? DEFAULT_STRATEGY;
          const nextStrategy = transform(baseStrategy);
          return {
            ...prev,
            [resolvedProfileName]: {
              ...target,
              strategy: nextStrategy,
            },
          };
        });
        return;
      }

      if (!activeCloudRecord) return;
      const targetId = activeCloudRecord.id;
      const currentStrat = activeCloudRecord.strategy ?? cloudLegacyStrategy;
      const nextStrategy = sanitizeStrategyForCloud(transform(currentStrat));

      setCloudProfilesList((prev) =>
        prev.map((p) =>
          p.id === targetId ? { ...p, strategy: nextStrategy } : p
        )
      );

      if (cloudProfilesReadyRef.current) {
        scheduleCloudProfileStrategySave(user.uid, targetId, nextStrategy);
      }
    },
    [
      activeCloudRecord,
      cloudLegacyStrategy,
      effectiveCloudMode,
      resolvedProfileName,
      scheduleCloudProfileStrategySave,
      user,
    ]
  );

  const handleUpdateStrategy = useCallback(
    (patch: Partial<StrategyConfig>) => {
      applyStrategyTransform((prev) => clampStrategyLevels(prev, patch));
    },
    [applyStrategyTransform]
  );

  const handleToggleTwoDozens = useCallback(
    (enabled: boolean) => {
      applyStrategyTransform((prev) => {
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
      });
    },
    [applyStrategyTransform]
  );

  const handleResetStrategy = useCallback(
    (preserved?: Partial<Pick<StrategyConfig, 'maxLevels' | 'startLevel'>>) => {
      applyStrategyTransform(() => {
        const base: StrategyConfig = { ...DEFAULT_STRATEGY };
        if (preserved?.maxLevels !== undefined) {
          base.maxLevels = preserved.maxLevels;
        }
        if (preserved?.startLevel !== undefined) {
          base.startLevel = preserved.startLevel;
          if (base.maxLevels < base.startLevel) {
            base.maxLevels = base.startLevel;
          }
        }
        return clampStrategyLevels(base, {});
      });
    },
    [applyStrategyTransform]
  );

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
    isCloudLoading: effectiveCloudMode && syncStatus === 'loading',
    clearSyncError,
    handleSelectProfile,
    handleCreateProfile,
    handleRenameProfile,
    handleDeleteProfile,
    handleAddChip,
    handleRemoveChip,
    handleToggleHasX2,
    handleUpdateStrategy,
    handleToggleTwoDozens,
    handleResetStrategy,
  };
}
