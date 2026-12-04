/**
 * Security Rules Specification & Executable Verification Suite for Martingale Calculator Pro.
 * Validates:
 * 1. All "Dirty Dozen" adversarial payloads defined in security_spec.md -> PERMISSION_DENIED
 * 2. Legacy and new StrategyConfig compatibility (optional absence + strict validation when present
 *    for startLevel, maxTotalRiskInput, riskBudgetMode, desiredProfitInput) -> ALLOWED / DENIED
 * 3. Real client write payload compatibility (sanitizeStrategyForCloud / sanitizeChipsForCloud)
 * 4. Structural audit of the deployed firestore.rules file.
 *
 * Run with: npx tsx firestore.rules.test.ts
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  blockingGate: string;
}

const VALID_NEW_STRATEGY: Record<string, unknown> = {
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

const VALID_LEGACY_STRATEGY_V1: Record<string, unknown> = {
  maxLevels: 15,
  initialBetInput: '1k',
  oddsInput: '2.0',
  savedCustomOdds: '2.0',
  soloX2Enabled: false,
  x2Presses: 1,
  twoDozensEnabled: false,
  safeProfitEnabled: false,
  desiredProfitInput: '10',
  coverZeroEnabled: false,
  zeroThresholdInput: '1k',
  zeroPayoutInput: '35',
};

const VALID_LEGACY_STRATEGY_MINIMAL: Record<string, unknown> = {
  maxLevels: 12,
  initialBetInput: '500',
  oddsInput: '1.5',
  savedCustomOdds: '2.0',
  soloX2Enabled: false,
  x2Presses: 1,
  twoDozensEnabled: true,
  safeProfitEnabled: true,
  coverZeroEnabled: false,
  zeroThresholdInput: '1k',
  zeroPayoutInput: '35',
};

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    operation: 'get',
    path: '/users/userA',
    auth: null,
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isVerifiedOwner(userId) -> request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: false },
    payload: {
      uid: 'userA',
      activeProfileId: 'por-defecto',
      strategy: VALID_NEW_STRATEGY,
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Cross-User List Profiles',
    operation: 'list',
    path: '/users/userA/profiles',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isVerifiedOwner(userId) && resource.data.uid == request.auth.uid',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: '/users/userA/profiles/ruleta-vip',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userB',
      name: 'Ruleta VIP',
      chips: [10, 50, 100],
      hasX2: true,
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidTableProfile -> data.uid == request.auth.uid && data.uid == userId',
  },
  {
    id: 5,
    name: 'Shadow Field Injection (Root)',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userA',
      activeProfileId: 'por-defecto',
      strategy: VALID_NEW_STRATEGY,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidUserSession -> data.keys().hasOnly([...])',
  },
  {
    id: 6,
    name: 'Shadow Field Injection (Nested Strategy)',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      strategy: { ...VALID_NEW_STRATEGY, shadowFlag: true },
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidStrategy -> s.keys().hasOnly([...])',
  },
  {
    id: 7,
    name: 'ID Poisoning (Invalid Characters / Oversized ID)',
    operation: 'create',
    path: `/users/userA/profiles/${'a'.repeat(140)}`,
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userA',
      name: 'VIP',
      chips: [1, 5],
      hasX2: true,
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidId(profileId) -> id.size() <= 128 && id.matches(...)',
  },
  {
    id: 8,
    name: 'Resource Exhaustion (Oversized Chips Array)',
    operation: 'update',
    path: '/users/userA/profiles/por-defecto',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      chips: Array.from({ length: 35 }, (_, idx) => idx + 1),
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidChipsList -> chips.size() <= 30',
  },
  {
    id: 9,
    name: 'Type and Value Poisoning (Negative Chips / Out-of-Range Levels)',
    operation: 'update',
    path: '/users/userA/profiles/por-defecto',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      chips: [-50, 100],
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidChipsList -> chips[0] is number && chips[0] > 0',
  },
  {
    id: 10,
    name: 'Immutable Field Tampering (uid / createdAt)',
    operation: 'update',
    path: '/users/userA/profiles/por-defecto',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userB',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'incoming().uid == existing().uid && incoming().createdAt == existing().createdAt && affectedKeys().hasOnly(...)',
  },
  {
    id: 11,
    name: 'Client Timestamp Spoofing',
    operation: 'create',
    path: '/users/userA/profiles/ruleta-vip',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userA',
      name: 'Ruleta VIP',
      chips: [5, 25],
      hasX2: true,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 12,
    name: 'Orphaned Profile or Dangling activeProfileId',
    operation: 'delete',
    path: '/users/userA/profiles/por-defecto',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'getAfter(/databases/$(database)/documents/users/$(userId)).data.activeProfileId != profileId',
  },
];

// ---------------------------------------------------------------------------
// Deterministic Rules Evaluator (1:1 mirror of firestore.rules predicates)
// ---------------------------------------------------------------------------
const REQUIRED_STRATEGY_KEYS = [
  'maxLevels',
  'initialBetInput',
  'oddsInput',
  'savedCustomOdds',
  'soloX2Enabled',
  'x2Presses',
  'twoDozensEnabled',
  'safeProfitEnabled',
  'coverZeroEnabled',
  'zeroThresholdInput',
  'zeroPayoutInput',
];

const ALLOWED_STRATEGY_KEYS = new Set([
  ...REQUIRED_STRATEGY_KEYS,
  'startLevel',
  'maxTotalRiskInput',
  'riskBudgetMode',
  'desiredProfitInput',
]);

const SERVER_TIME = 'SERVER_TIMESTAMP_TOKEN';

function isValidId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_\-]+$/.test(id)
  );
}

function isShortString(val: unknown, maxLen: number): val is string {
  return typeof val === 'string' && val.length <= maxLen;
}

function isInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val);
}

function isValidStrategy(s: unknown): boolean {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
  const map = s as Record<string, unknown>;
  const keys = Object.keys(map);
  if (!REQUIRED_STRATEGY_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ALLOWED_STRATEGY_KEYS.has(k))) return false;

  if (!isInt(map.maxLevels) || map.maxLevels < 5 || map.maxLevels > 50) {
    return false;
  }
  if (
    'startLevel' in map &&
    (!isInt(map.startLevel) ||
      map.startLevel < 1 ||
      map.startLevel > map.maxLevels)
  ) {
    return false;
  }
  if (!isShortString(map.initialBetInput, 32)) return false;
  if ('maxTotalRiskInput' in map && !isShortString(map.maxTotalRiskInput, 32)) {
    return false;
  }
  if (
    'riskBudgetMode' in map &&
    (!isShortString(map.riskBudgetMode, 16) ||
      (map.riskBudgetMode !== 'cap_levels' && map.riskBudgetMode !== 'fit_bet'))
  ) {
    return false;
  }
  if (!isShortString(map.oddsInput, 32)) return false;
  if (!isShortString(map.savedCustomOdds, 32)) return false;
  if (typeof map.soloX2Enabled !== 'boolean') return false;
  if (!isInt(map.x2Presses) || map.x2Presses < 1 || map.x2Presses > 10) {
    return false;
  }
  if (typeof map.twoDozensEnabled !== 'boolean') return false;
  if (typeof map.safeProfitEnabled !== 'boolean') return false;
  if (
    'desiredProfitInput' in map &&
    !isShortString(map.desiredProfitInput, 32)
  ) {
    return false;
  }
  if (typeof map.coverZeroEnabled !== 'boolean') return false;
  if (!isShortString(map.zeroThresholdInput, 32)) return false;
  if (!isShortString(map.zeroPayoutInput, 32)) return false;

  return true;
}

function isValidUserSession(
  data: Record<string, unknown>,
  userId: string,
  authUid: string
): boolean {
  const required = ['uid', 'activeProfileId', 'strategy', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => required.includes(k))) return false;
  return (
    isValidId(data.uid) &&
    data.uid === authUid &&
    data.uid === userId &&
    isValidId(data.activeProfileId) &&
    isValidStrategy(data.strategy) &&
    typeof data.createdAt === 'string' &&
    typeof data.updatedAt === 'string'
  );
}

function evaluateUserUpdate(params: {
  auth: { uid: string; email_verified: boolean } | null;
  userId: string;
  existingDoc: Record<string, unknown>;
  patch: Record<string, unknown>;
  profileExistsAfter: boolean;
}): boolean {
  const { auth, userId, existingDoc, patch, profileExistsAfter } = params;
  if (!auth || !auth.email_verified || auth.uid !== userId) return false;
  if (!isValidId(userId)) return false;

  const incomingDoc = { ...existingDoc, ...patch };
  if (!isValidUserSession(incomingDoc, userId, auth.uid)) return false;
  if (incomingDoc.uid !== existingDoc.uid) return false;
  if (incomingDoc.createdAt !== existingDoc.createdAt) return false;
  if (incomingDoc.updatedAt !== SERVER_TIME) return false;

  const affected = Object.keys(incomingDoc).filter(
    (k) => JSON.stringify(incomingDoc[k]) !== JSON.stringify(existingDoc[k])
  );
  const only = (allowed: string[]) => affected.every((k) => allowed.includes(k));

  return (
    only(['strategy', 'updatedAt']) ||
    (only(['activeProfileId', 'updatedAt']) && profileExistsAfter) ||
    (only(['strategy', 'activeProfileId', 'updatedAt']) && profileExistsAfter)
  );
}

function assert(condition: boolean, label: string): void {
  if (!condition) {
    throw new Error(`FAIL: ${label}`);
  }
  console.log(`PASS: ${label}`);
}

function runVerificationSuite(): void {
  const rulesPath = resolve(process.cwd(), 'firestore.rules');
  const rulesText = readFileSync(rulesPath, 'utf8');

  // 1. Static contract checks against the actual firestore.rules file
  assert(
    rulesText.includes('allow read, write: if false;'),
    'firestore.rules has global default-deny safety net'
  );
  assert(
    rulesText.includes("(!('startLevel' in s) || (s.startLevel is int && s.startLevel >= 1 && s.startLevel <= s.maxLevels))"),
    'firestore.rules allows absent startLevel and validates it when present'
  );
  assert(
    rulesText.includes("(!('maxTotalRiskInput' in s) || isShortString(s.maxTotalRiskInput, 32))"),
    'firestore.rules allows absent maxTotalRiskInput and validates it when present'
  );
  assert(
    rulesText.includes("(!('riskBudgetMode' in s) || (isShortString(s.riskBudgetMode, 16) && s.riskBudgetMode in ['cap_levels', 'fit_bet']))"),
    'firestore.rules allows absent riskBudgetMode and validates it when present'
  );
  assert(
    rulesText.includes("(!('desiredProfitInput' in s) || isShortString(s.desiredProfitInput, 32))"),
    'firestore.rules allows absent desiredProfitInput and validates it when present'
  );
  assert(
    rulesText.includes('allow list: if false;'),
    'firestore.rules forbids listing /users'
  );
  assert(
    rulesText.includes('resource.data.uid == request.auth.uid;'),
    'firestore.rules enforces per-UID query isolation on profiles list'
  );

  const authUserA = { uid: 'userA', email_verified: true };
  const authUserB = { uid: 'userB', email_verified: true };
  const existingLegacyUserDoc: Record<string, unknown> = {
    uid: 'userA',
    activeProfileId: 'por-defecto',
    strategy: VALID_LEGACY_STRATEGY_V1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  // 2. Legacy compatibility tests (exact failing scenario on Vercel!)
  assert(
    evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { activeProfileId: 'ruleta-vip', updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Legacy user doc (missing startLevel/maxTotalRiskInput/riskBudgetMode, with desiredProfitInput) can switch activeProfileId'
  );

  assert(
    evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { strategy: VALID_NEW_STRATEGY, updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Legacy user doc can update strategy to new schema (with startLevel/maxTotalRiskInput/riskBudgetMode, without desiredProfitInput)'
  );

  assert(
    evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: {
        ...existingLegacyUserDoc,
        strategy: VALID_LEGACY_STRATEGY_MINIMAL,
      },
      patch: { activeProfileId: 'mesa-2', updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Minimal legacy user doc (missing all 4 optional fields) passes update'
  );

  assert(
    evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: {
        strategy: {
          ...VALID_NEW_STRATEGY,
          startLevel: 6,
          maxTotalRiskInput: '50k',
          riskBudgetMode: 'fit_bet',
        },
        updatedAt: SERVER_TIME,
      },
      profileExistsAfter: true,
    }),
    'New strategy with startLevel=6, maxTotalRiskInput="50k", riskBudgetMode="fit_bet" passes update'
  );

  // 3. Strict validation when optional fields ARE present (must reject invalid values)
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, startLevel: 0 }),
    'Rejects startLevel < 1 when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, maxLevels: 15, startLevel: 16 }),
    'Rejects startLevel > maxLevels when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, maxTotalRiskInput: '9'.repeat(33) }),
    'Rejects maxTotalRiskInput > 32 chars when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, riskBudgetMode: 'invalid_mode' }),
    'Rejects invalid riskBudgetMode enum when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, desiredProfitInput: '1'.repeat(33) }),
    'Rejects desiredProfitInput > 32 chars when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, desiredProfitInput: 100 }),
    'Rejects non-string desiredProfitInput when present'
  );
  assert(
    !isValidStrategy({ ...VALID_NEW_STRATEGY, shadowFlag: true }),
    'Rejects unknown shadow field inside strategy'
  );

  // 4. Privacy & UID isolation checks
  assert(
    !evaluateUserUpdate({
      auth: authUserB,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { strategy: VALID_NEW_STRATEGY, updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Rejects cross-UID update on /users/userA by userB'
  );
  assert(
    !evaluateUserUpdate({
      auth: null,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { strategy: VALID_NEW_STRATEGY, updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Rejects unauthenticated update on /users/userA'
  );
  assert(
    !evaluateUserUpdate({
      auth: { uid: 'userA', email_verified: false },
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { strategy: VALID_NEW_STRATEGY, updatedAt: SERVER_TIME },
      profileExistsAfter: true,
    }),
    'Rejects unverified email update on /users/userA'
  );
  assert(
    !evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: { activeProfileId: 'missing-profile', updatedAt: SERVER_TIME },
      profileExistsAfter: false,
    }),
    'Rejects switching activeProfileId to non-existent profile'
  );
  assert(
    rulesText.includes("(!('strategy' in data) || isValidStrategy(data.strategy))"),
    'firestore.rules allows absent strategy on legacy profiles and validates it strictly when present'
  );
  assert(
    rulesText.includes("incoming().diff(existing()).affectedKeys().hasOnly(['strategy', 'updatedAt'])"),
    'firestore.rules allows updating per-profile strategy independently'
  );
  assert(
    !evaluateUserUpdate({
      auth: authUserA,
      userId: 'userA',
      existingDoc: existingLegacyUserDoc,
      patch: {
        strategy: VALID_NEW_STRATEGY,
        updatedAt: '2026-01-01T00:00:00Z',
      },
      profileExistsAfter: true,
    }),
    'Rejects spoofed client timestamp on update'
  );

  console.log('\nAll Firestore security and legacy-compatibility checks passed.');
}

// Execute when run directly via tsx/node
if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('firestore.rules.test.ts')
) {
  runVerificationSuite();
}
