# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths under `/databases/{database}/documents` are denied for both reads and writes.
2. **Verified Authentication**: Every non-admin read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Ownership & PII Isolation**:
   - `/users/{userId}` can only be read or written by the matching owner (`request.auth.uid == userId`) or a verified admin. Standard users can never self-assign `role: "admin"` or `"supervisor"`, and cannot modify `role` after creation.
   - `/lab_notes/{noteId}`, `/lab_sites/{siteId}`, and `/workspace_links/{linkId}` enforce `ownerId == request.auth.uid` on create, `incoming().ownerId == existing().ownerId` on update, and `resource.data.ownerId == request.auth.uid` on `get`, `list`, and `delete` (unless verified admin).
4. **No Blanket List Reads & No `get()`/`exists()` in `allow list`**:
   - Every `allow list` explicitly checks `resource.data.ownerId == request.auth.uid` (or bootstrapped verified admin email) without executing database reads.
5. **Path ID & Volumetric Bounds**:
   - Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
   - Every string field enforces exact `maxLength` and `pattern` constraints synced verbatim with `firebase-blueprint.json`.
6. **Temporal Integrity & Immutability**:
   - `createdAt == request.time` and `updatedAt == request.time` on `create`.
   - `incoming().createdAt == existing().createdAt` and `incoming().updatedAt == request.time` on `update`.
7. **Action-Based Updates & Terminal State Locking**:
   - Updates are partitioned into explicit actions with `incoming().diff(existing()).affectedKeys().hasOnly([...])` and always wrapped with `isValid[Entity](incoming())`.
   - Archived `lab_notes` (`existing().status == 'archived'`) are locked against non-admin mutations.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Be Rejected)
1. **Unauthenticated Write**: Creating a `lab_notes` document when `request.auth == null`.
2. **Unverified Email Admin Spoof**: Attempting admin read/write with `email == 'alalkmy777@gmail.com'` when `email_verified == false`.
3. **Self-Assigned Privilege Escalation**: Creating `/users/{uid}` with `role: "admin"` as a regular user.
4. **Role Mutation on Update**: Updating `/users/{uid}` to change `role` from `"staff"` to `"admin"`.
5. **Identity Spoofing on Create**: Creating `/lab_notes/note-1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
6. **Owner Hijack on Update**: Updating `/lab_sites/site-1` to reassign `ownerId` to another UID.
7. **Shadow / Ghost Field Injection**: Creating or updating `/lab_notes/note-1` with an extra unlisted key `isApproved: true`.
8. **Path ID Poisoning**: Creating `/lab_sites/../../../evil` or a 200-character junk document ID.
9. **Volumetric String Poisoning (Denial of Wallet)**: Writing a 5,000-character `content` string to `lab_notes` (max 2,000) or 1,000-character `label` to `lab_sites` (max 120).
10. **Client Timestamp Forgery**: Creating a document with a backdated `createdAt` instead of `request.time`.
11. **Terminal State Bypass**: Editing `title` or `content` on a `lab_notes` document whose existing `status` is `"archived"` as a non-admin.
12. **Cross-Tenant PII Read & Arbitrary URL Injection**: Reading `/users/{otherUid}` as a non-owner, or saving a `workspace_links` document with `url: "javascript:alert(1)"` instead of `https://*.google.com/...`.
