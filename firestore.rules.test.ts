/**
 * Security Rules Specification & Verification Matrix for Martingale Calculator Pro.
 * Validates all "Dirty Dozen" adversarial payloads defined in security_spec.md
 * against the deployed firestore.rules contract.
 */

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

const VALID_STRATEGY = {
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
      strategy: VALID_STRATEGY,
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
      strategy: VALID_STRATEGY,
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
      strategy: { ...VALID_STRATEGY, shadowFlag: true },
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
