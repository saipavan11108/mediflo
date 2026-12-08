# MediFlow Testing Strategy

## Philosophy

MediFlow places the highest verification weight on the **pure deterministic `/domain` layer**, because every stockout date, wastage count, transfer quantity, and purchase order derives from it. AI services and Firestore are isolated behind injectable boundaries (`src/services/aiService.ts` and `src/services/dbService.ts`) so tests run hermetically, deterministically, and without live API keys or network calls.

## Coverage Targets

| Layer | Target Coverage | Focus |
| :--- | :--- | :--- |
| `/src/domain` | **80%+** (enforced in `vitest.config.ts`) | Mathematical correctness, FEFO ordering, donor safety invariants, edge cases |
| `/src/services` | **70%+** | Retry with backoff, timeout aborts, Zod validation, cache hits, fallback behavior, error wrapping |
| `/src/components` | Core flows | Non-color-only risk rendering, sorting/filtering, role-gated Approve/Reject, empty/error/loading states |
| `firestore.rules` | Contract assertions | "Dirty Dozen" adversarial payload invariants (`firestore.rules.test.ts` + ESLint security rules plugin) |

## Test Suites

1. **`src/tests/domain/forecasting.test.ts`**
   - Constant flat series accuracy & confidence band inclusion
   - Weekly 7-day seasonality detection (weekdays > weekends)
   - Rising vs. falling slope classification
   - Edge cases: empty history, zero consumption, tiny history (`<7` days), negative values clamped, duplicate & malformed dates
2. **`src/tests/domain/stockout.test.ts`**
   - Exact **Medicine X** scenario: Facility A (`5` packs) runs out in `~4.0` days (`critical`)
   - Seed totals verified for Medicine X (`5/100/20`), Medicine Y (`80/10/15`), and Medicine Z (`20/15/120`)
   - Boundary thresholds (`<=5`, `<=10`, `<=21`, `>21`, `Infinity`)
   - Zero consumption (`Infinity`, `low`), negative stock clamping, horizon extrapolation
3. **`src/tests/domain/expiry.test.ts`**
   - Strict FEFO dispensing order (earliest expiry consumed first)
   - Already-expired batches excluded from dispensing and flagged `discard`
   - Medicine X Facility B near-expiry lot (`AMX-26B1`) detected as `redistribute`
   - Zero consumption & empty batch array edge cases
4. **`src/tests/domain/redistribution.test.ts`**
   - Medicine X `Facility B -> Facility A` match using near-expiry lot `AMX-26B1`
   - Donor safety buffer invariant verified across **all** generated proposals
   - Expired-on-arrival / `<7` usable days batches strictly excluded
   - Cold-chain route enforcement & missing transport link exclusion
   - Single facility, no surplus anywhere, and all-facilities-short edge cases
5. **`src/tests/domain/procurement.test.ts`**
   - Lead time + safety stock reorder point & cycle quantity calculation
   - Approved incoming transfer subtraction (including reducing order to `0`)
   - Zero consumption and negative stock safety
6. **`src/tests/services/aiService.test.ts`**
   - Valid structured Gemini response + cache write + in-memory cache hit
   - Remote Firestore cache hit bypasses network
   - Exponential backoff retry (`3` attempts) + deterministic fallback on malformed JSON
   - Timeout cancellation (`AbortController`) + deterministic fallback
   - Zod input validation on `Ask MediFlow` questions + 503 fallback
   - Per-user daily usage cap (`40` calls) serves fallback instead of hitting network
7. **`src/tests/services/dbService.test.ts`**
   - Structured JSON error formatting via `handleFirestoreError`
   - Non-admin user profile defaults to `pharmacist` (prevents self-assigned admin escalation)
   - Atomic `writeBatch` pairing of decision + immutable audit log
   - Unsafe path ID rejection (`../evil/path`)
   - Bounded decision/audit queries, AI cache read/write, usage cap rejection, one-time seed sentinel
8. **`src/tests/components/StockoutRiskTable.test.tsx`**
   - Non-color-only risk labels (`Critical`, `Low`)
   - `Explain` button callback invocation
   - Risk filter producing accessible empty state
   - `role="alert"` error state and `role="status"` skeleton loading state
9. **`src/tests/components/ProposalCard.test.tsx`**
   - Supply Manager sees and triggers `Approve transfer` / `Reject`
   - Facility Pharmacist sees read-only lock notice (separation of duties) while keeping `Explain` access
10. **`firestore.rules.test.ts`**
    - Static contract verification against the "Dirty Dozen" adversarial payloads in `security_spec.md`

## Running Tests

```bash
npm test                 # Run all Vitest suites once
npm run test:coverage    # Run all suites + generate v8 coverage summary
npm run lint:rules       # Lint firestore.rules using @firebase/eslint-plugin-security-rules
```
