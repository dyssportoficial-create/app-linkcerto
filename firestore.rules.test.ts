// Dirty Dozen Security Rule Verification Cases for LINKCERTO TV HD
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Blanket Subscriber List Scrape',
    operation: 'list',
    path: '/subscribers',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email Spoofing Admin Escalation',
    operation: 'create',
    path: '/channels/ch1',
    auth: { uid: 'attacker1', email: 'dyssportoficial@gmail.com', email_verified: false },
    payload: { name: 'Fake', streamUrl: 'https://example.com/a.m3u8' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Blanket Access Claim Enumeration',
    operation: 'list',
    path: '/access_claims',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Inactive or Non-Existent Subscriber Session Injection',
    operation: 'create',
    path: '/users/nonexistent_sub/sessions/s1',
    auth: null,
    payload: { userId: 'nonexistent_sub', subscriberId: 'nonexistent_sub', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Favorites',
    operation: 'create',
    path: '/users/sub1/favorites/fav1',
    auth: null,
    payload: { userId: 'sub1', itemType: 'movie', itemId: 'm1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Owner Favorite Spoofing',
    operation: 'create',
    path: '/users/sub1/favorites/fav1',
    auth: null,
    payload: { userId: 'victim', itemType: 'movie', itemId: 'm1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Document ID Poisoning',
    operation: 'create',
    path: '/users/sub1/favorites/bad$id$with$invalid$chars',
    auth: null,
    payload: { userId: 'sub1', itemType: 'movie', itemId: 'm1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/sub1/watch_history/h1',
    auth: null,
    payload: { userId: 'sub1', itemType: 'movie', itemId: 'm1', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Session Subscriber Rebinding',
    operation: 'update',
    path: '/users/sub1/sessions/s1',
    auth: null,
    payload: { subscriberId: 'other_sub', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Self-Assigned Subscriber Status Escalation',
    operation: 'update',
    path: '/subscribers/sub1',
    auth: null,
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned Episode Injection',
    operation: 'create',
    path: '/series/nonexistent/seasons/s1/episodes/e1',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    payload: { title: 'Orphan', streamUrl: 'https://example.com/e.m3u8' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit Log Tampering',
    operation: 'delete',
    path: '/activity_logs/log1',
    auth: { uid: 'user1', email: 'user1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
