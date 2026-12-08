# MediFlow Firestore Security Specification (Phase 0 & Red Team Audit)

## 1. Data Invariants & Relationship Mapping

1. **Authentication Gate**: Unauthenticated clients have zero read or write access (`allow read, write: if false;` catch-all). All write operations require `request.auth.token.email_verified == true`.
2. **Master Source of Truth (RBAC)**: Roles live exclusively in `/users/{uid}` (`role` in `['admin', 'supply_manager', 'pharmacist']`, `facilityId` in `['fac-a', 'fac-b', 'fac-c', 'all']`), plus verified bootstrapped admin email (`jambulasaipavan01@gmail.com`). Auth custom claims are never trusted.
3. **Self-Registration Escalation Block**: Non-admin users creating `/users/{uid}` may ONLY assign `role == 'pharmacist'` and cannot modify `role` on update.
4. **PII Isolation**: Email addresses are stored solely in `/users/{uid}/private/contact`, readable/writable exclusively by the owning user or verified Admin.
5. **Facility-Scoped Approvals**:
   - `transfer` decisions require `admin` or `supply_manager` role (separation of duties).
   - `procurement` decisions allow `admin` or `supply_manager` for any facility, or `pharmacist` strictly for their own assigned `facilityId`.
6. **Atomic Audit Pairing**: Creating a `/decisions/{decisionId}` requires the paired `/auditLogs/{auditLogId}` document to exist in the same atomic batch (`existsAfter`).
7. **Immutable Audit Log**: `/auditLogs/{logId}` strictly forbids `update` and `delete` (`if false`).
8. **Terminal State Locking**: Once a `/decisions/{decisionId}` enters `approved` or `rejected`, non-admins cannot mutate it.
9. **AI Cache Integrity**: `/aiCache/{cacheKey}` allows exact single-document `get` by hash for verified staff; `list`, `update`, and `delete` are forbidden.
10. **Strict Timestamps**: All `createdAt`, `updatedAt`, and `seededAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Malicious Payload Snippet | Expected Outcome |
|---|---------------|-------------|---------------------------|------------------|
| 1 | Unauthenticated Read | `/decisions/trf_med-x_fac-b_to_fac-a` | `auth: null` | `PERMISSION_DENIED` |
| 2 | Unverified Admin Email Spoof | `/users/victim` | `auth: { email: 'jambulasaipavan01@gmail.com', email_verified: false }` | `PERMISSION_DENIED` |
| 3 | Self-Assigned Admin Role on Signup | `/users/attacker` | `{ uid: 'attacker', role: 'admin', facilityId: 'all', ... }` | `PERMISSION_DENIED` |
| 4 | Role Escalation via Profile Update | `/users/attacker` | `update({ role: 'supply_manager' })` | `PERMISSION_DENIED` |
| 5 | Cross-User PII Leak | `/users/otherUser/private/contact` | `get()` as `attacker` (pharmacist) | `PERMISSION_DENIED` |
| 6 | Shadow Field Injection | `/decisions/trf_1` | `{ ...validDecision, isVerified: true, bypass: 1 }` | `PERMISSION_DENIED` |
| 7 | Pharmacist Approving Transfer | `/decisions/trf_med-x_fac-b_to_fac-a` | `entityType: 'transfer'`, caller role `pharmacist` | `PERMISSION_DENIED` |
| 8 | Cross-Facility Pharmacist PO Approval | `/decisions/po_med-x_fac-b` | `entityType: 'procurement'`, `facilityId: 'fac-b'`, caller assigned `fac-a` | `PERMISSION_DENIED` |
| 9 | Orphan Decision Without Audit Log | `/decisions/trf_1` | Single write without matching `/auditLogs/{auditLogId}` in batch | `PERMISSION_DENIED` |
| 10 | Audit Log Tampering / Deletion | `/auditLogs/log_1` | `update({ action: 'rejected' })` or `delete()` even as Admin | `PERMISSION_DENIED` |
| 11 | Client Backdated Timestamp | `/auditLogs/log_2` | `{ ...validLog, createdAt: Timestamp('2020-01-01') }` | `PERMISSION_DENIED` |
| 12 | Oversized Path ID / Value Poisoning | `/aiCache/${'a'.repeat(200)}` | `summary: 'x'.repeat(5000)` or `rootCauses.length: 20` | `PERMISSION_DENIED` |

## 3. Red Team Conflict Audit Report

- **Shadow Update Test**: PASS — Every `create` enforces `hasAll` + `hasOnly`; every `update` wraps with `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.
- **Email Spoofing Test**: PASS — `isBootstrappedAdmin()` mandates `request.auth.token.email_verified == true && request.auth.token.email == 'jambulasaipavan01@gmail.com'`.
- **PII Blanket Test**: PASS — `/users/{userId}/private/{docId}` allows `get` only to `isOwner(userId) || isAdmin()`, with `list` disabled.
- **Query Trust Test**: PASS — Every `allow list` explicitly asserts `resource.data.networkScope == 'simulated'` alongside verified staff membership (or owner/admin scoping); `/aiCache` and `/users` private docs forbid `list`.
- **Terminal State Lock Test**: PASS — `/decisions` forbids non-admin updates once status is `approved` or `rejected`.
- **Value Poisoning Test**: PASS — Every `string` asserts `.size()`, every `list` asserts `.size() <= MAX` and checks index 0 type when non-empty, every ID asserts `isValidId()`.
