# Firestore Security Specification — LINKCERTO TV HD

## 1. Data Invariants
1. **Default-Deny Catch-All**: Unmatched paths deny all reads and writes.
2. **Verified Identity**: Standard read/write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Exclusive Admin Boundary**: Admin configuration (`/admin_config`), admin registry (`/admins`), catalog mutations (`/channels`, `/movies`, `/series`, `/seasons`, `/episodes`), and subscriber management (`/subscribers`, `/access_claims`) are gated by `isAdmin()`, requiring verified `dyssportoficial@gmail.com` or an existing `/admins/{uid}` entry.
4. **PII Isolation**: `/subscribers/{subscriberId}` (containing `name`, `notes`, `expiresAt`) is readable only by `isAdmin()` or the claiming owner (`resource.data.claimedUid == request.auth.uid`). `/access_claims/{claimId}` holds zero PII and cannot be listed by non-admins.
5. **Atomic Claiming**: Claiming an unclaimed `/access_claims/{claimId}` must atomically bind `claimedUid = request.auth.uid` on both `/access_claims/{claimId}`, `/subscribers/{subscriberId}`, and `/active_subscribers/{uid}` via `getAfter`.
6. **Master Gate on Subcollections**: `/series/{seriesId}/seasons/{seasonId}` and `/series/{seriesId}/seasons/{seasonId}/episodes/{episodeId}` verify parent document existence (`exists()`/`get()`) and active status.
7. **Temporal & Type Integrity**: Every string enforces explicit `.size()` bounds; `createdAt`/`updatedAt` timestamps require `request.time`; immutable fields (`createdAt`, `userId`, `seriesId`, `seasonId`) cannot change on update.
8. **Immutable Audit Trail**: `/activity_logs/{logId}` denies `update` and `delete` for all callers; non-admins can only create logs where `actorUid == request.auth.uid` and `actorType == 'user'`.

## 2. The "Dirty Dozen" Malicious Payloads
1. **Unauthenticated Catalog Scrape**: `LIST /channels` with `auth = null` -> `PERMISSION_DENIED`.
2. **Email Spoofing Admin Escalation**: `CREATE /channels/ch1` with `email = 'dyssportoficial@gmail.com'` and `email_verified = false` -> `PERMISSION_DENIED`.
3. **Blanket User List / PII Scrape**: `LIST /subscribers` as a regular verified user -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: `GET /subscribers/sub1` as a different verified user (`uid != claimedUid`) -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/u1/favorites/fav1` including `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Cross-Owner Favorite Spoofing**: `CREATE /users/u1/favorites/fav1` with `userId: 'victim'` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: `CREATE /users/u1/favorites/<200-char-invalid-id!>` -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: `CREATE /users/u1/watch_history/h1` with backdated `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Non-Atomic Access Claim Bypass**: `UPDATE /access_claims/joao` setting `claimedUid = request.auth.uid` without updating `/subscribers/{subscriberId}` in the same batch -> `PERMISSION_DENIED`.
10. **Self-Assigned Active Status Escalation**: `UPDATE /active_subscribers/u1` changing `status` from `'blocked'` to `'active'` as non-admin -> `PERMISSION_DENIED`.
11. **Orphaned Episode Injection**: `CREATE /series/nonexistent/seasons/s1/episodes/e1` -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: `DELETE /activity_logs/log1` or `UPDATE /activity_logs/log1` -> `PERMISSION_DENIED`.
