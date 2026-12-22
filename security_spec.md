# Security Specification & Payload-First TDD (`Hearthline`)

## 1. Data Invariants
1. **Master Family Gate**: No user can read, list, create, update, or delete any event, scrapbook, item, message, bill, medical record, or profile under `/families/{familyId}` unless they are authenticated with verified email AND exist in `/families/{familyId}/members/{request.auth.uid}`. Joining via `/familyInvites/{inviteCode}` is restricted to verified users providing the matching workspace `inviteCode` (`role == 'member'` only).
2. **PII Isolation**: User email addresses reside solely under `/users/{userId}/private/info`, accessible only to `request.auth.uid == userId`. `/users/{userId}` holds only `uid`, `displayName`, `familyId`, and `updatedAt`, with `allow list: if false`.
3. **Owner & Author Immutability**: `ownerId` on `/families/{familyId}` and `authorId` on all child documents must match `request.auth.uid` on create and remain immutable across updates.
4. **Strict Key Allowlisting & Size Bounds**: Every create validates `keys().hasAll(...) && keys().hasOnly(...)` and every update validates `affectedKeys().hasOnly(...)` plus the full `isValid*` helper. All string fields enforce `.size()` limits, and `memberNames` is bounded to `<= 10` elements.
5. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` and `createdAt == existing().createdAt` on update.
6. **Atomic Family Creation**: Creating `/families/{familyId}` requires `existsAfter(/databases/$(database)/documents/families/$(familyId)/members/$(request.auth.uid))` so no orphan workspace exists without its owner membership record.
7. **Terminal State Locking**: Completed medical records (`status == 'completed'`) and paid bills (`status == 'paid'`) lock critical status/amount regressions unless modified by the family owner.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Event Read**: Anonymous caller attempts `get` / `list` on `/families/fam1/events`. Expected: `PERMISSION_DENIED`.
2. **Cross-Family Lateral Access**: Authenticated user `userB` (member of `fam2`) attempts `list` on `/families/fam1/medical`. Expected: `PERMISSION_DENIED`.
3. **PII Scraping**: Authenticated `userB` attempts `get` on `/users/userA/private/info` or `list` on `/users`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection (Ghost Field)**: Family member sends `isAdmin: true` or `role: "owner"` inside an event create payload. Expected: `PERMISSION_DENIED` (`hasOnly` rejection).
5. **Identity Spoofing on Create**: Member `userA` creates a message or bill with `authorId: "userB"`. Expected: `PERMISSION_DENIED`.
6. **Author Immutability Bypass**: Member updates an existing event and tries to mutate `authorId` or `createdAt`. Expected: `PERMISSION_DENIED`.
7. **Path Variable Poisoning**: Caller attempts `create` at `/families/fam1/events/bad$id..with.chars` or 500-char doc ID. Expected: `PERMISSION_DENIED` (`isValidId` rejection).
8. **Unbounded Array / Denial of Wallet**: Caller sends `memberNames` with 25 entries or non-string first element `[123]`. Expected: `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Caller submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning on Update**: Caller updates a bill with `affectedKeys: ['amountCents']` and passes negative amount `-500` or string `"free"`. Expected: `PERMISSION_DENIED`.
11. **Self-Assigned Owner Escalation**: Non-owner family member updates `/families/fam1/members/userB` to set `role: "owner"`. Expected: `PERMISSION_DENIED`.
12. **Unverified Email Write**: Caller with `email_verified: false` attempts to write a medical record. Expected: `PERMISSION_DENIED`.
