# Firestore Security Specification — LINKCERTO TV HD

## 1. Data Invariants
1. **Default-Deny Catch-All**: Unmatched paths deny all reads and writes.
2. **Exclusive Admin Boundary**: Admin configuration (`/admin_config`), admin registry (`/admins`), catalog mutations (`/channels`, `/movies`, `/series`, `/seasons`, `/episodes`), and subscriber management (`/subscribers`, `/access_claims`) are gated by `isAdmin()`, requiring verified Google Admin `dyssportoficial@gmail.com` or an existing `/admins/{uid}` entry.
3. **Subscriber Username/Password Access**: Subscribers authenticate with admin-created credentials checked against `/access_claims/{username}` (single-doc `get` only; `list` is strictly `isAdmin()`), without requiring Google Sign-In on the client side.
4. **Master Gate for Subscriber Subcollections**: `/users/{userId}/favorites`, `/users/{userId}/watch_history`, and `/users/{userId}/sessions` enforce `isValidActiveSubscriberId(userId)`, verifying that `/subscribers/{userId}` exists and currently has `status == 'active'`. Blocking or deleting a subscriber immediately revokes all subcollection access.
5. **Master Gate on Series Subcollections**: `/series/{seriesId}/seasons/{seasonId}` and `/series/{seriesId}/seasons/{seasonId}/episodes/{episodeId}` verify parent document existence (`exists()`/`get()`) and active status.
6. **Temporal & Type Integrity**: Every string enforces explicit `.size()` bounds; `createdAt`/`updatedAt` timestamps require `request.time`; immutable fields (`createdAt`, `userId`, `subscriberId`, `deviceId`, `seriesId`, `seasonId`) cannot change on update.
7. **Immutable Audit Trail**: `/activity_logs/{logId}` denies `update` and `delete` for all callers; non-admin logs require `actorType == 'user'` and `isValidActiveSubscriberId(incoming().actorUid)`.

## 2. The "Dirty Dozen" Malicious Payloads
1. **Blanket Subscriber List Scrape**: `LIST /subscribers` without admin auth -> `PERMISSION_DENIED`.
2. **Email Spoofing Admin Escalation**: `CREATE /channels/ch1` with `email = 'dyssportoficial@gmail.com'` and `email_verified = false` -> `PERMISSION_DENIED`.
3. **Blanket Access Claim Enumeration**: `LIST /access_claims` as non-admin -> `PERMISSION_DENIED`.
4. **Inactive / Non-existent Subscriber Session Injection**: `CREATE /users/fake_sub/sessions/s1` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/sub1/favorites/fav1` including `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Cross-Owner Favorite Spoofing**: `CREATE /users/sub1/favorites/fav1` with `userId: 'victim'` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: `CREATE /users/sub1/favorites/<200-char-invalid-id!>` -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: `CREATE /users/sub1/watch_history/h1` with backdated `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Session Subscriber Rebinding**: `UPDATE /users/sub1/sessions/s1` changing `subscriberId` -> `PERMISSION_DENIED`.
10. **Self-Assigned Active Status Escalation**: `UPDATE /subscribers/sub1` changing `status` from `'blocked'` to `'active'` as non-admin -> `PERMISSION_DENIED`.
11. **Orphaned Episode Injection**: `CREATE /series/nonexistent/seasons/s1/episodes/e1` -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: `DELETE /activity_logs/log1` or `UPDATE /activity_logs/log1` -> `PERMISSION_DENIED`.
