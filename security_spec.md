# Security Specification — G.M Works Pro Cloud Sync

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, updated, or deleted when `request.auth != null`, `userId == request.auth.uid`, and `userId` matches `^[a-zA-Z0-9_\-]+$`.
2. `UserProfile` documents can never be listed (`allow list: if false`) to prevent PII exposure (`email`, `displayName`, `photoURL`).
3. A `SyncSection` document at `/users/{userId}/syncSections/{sectionId}` cannot exist without a verified parent `/users/{userId}` whose `ownerId == request.auth.uid`.
4. `sectionId` and `data.section` must strictly match and belong to `['presidente', 'programacoes', 'oradores', 'pastoreio', 'preferencias']`.
5. `ownerId` and `createdAt` are immutable after document creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
6. Write operations require a verified email (`request.auth.token.email_verified == true`) and strict key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Read `/users/uid_1` or `/users/uid_1/syncSections/oradores` with `auth == null`.
2. **Cross-user access**: Authenticated as `uid_2`, read or write `/users/uid_1/syncSections/oradores`.
3. **Collection scraping (PII)**: Execute `list` on `/users`.
4. **Shadow/Ghost field on create**: Create `/users/uid_1` with `{ ..., isAdmin: true }`.
5. **Shadow/Ghost field on update**: Update `/users/uid_1/syncSections/oradores` adding `{ extraKey: "evil" }`.
6. **Unverified email spoof**: Authenticated with `email_verified: false` attempting to create/update `/users/uid_1`.
7. **OwnerId spoofing**: Create `/users/uid_1/syncSections/oradores` with `ownerId: "uid_2"`.
8. **Immutable field tampering**: Update `/users/uid_1/syncSections/oradores` changing `ownerId`, `section`, or `createdAt`.
9. **Client-forged timestamp**: Create or update with `updatedAt` set to a past client timestamp instead of `request.time`.
10. **Invalid section enum**: Create `/users/uid_1/syncSections/evilSection` with `section: "evilSection"`.
11. **Oversized/Poisoned ID or string**: Access `/users/uid_1` with a 200-char ID or email > 254 chars.
12. **Orphaned subcollection write**: Create `/users/uid_1/syncSections/oradores` when `/users/uid_1` does not exist yet.
