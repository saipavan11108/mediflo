import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(__dirname, 'firestore.rules');

/**
 * Static contract verification of the deployed Firestore rules against the
 * "Dirty Dozen" adversarial invariants defined in security_spec.md.
 */
describe('Firestore Security Rules Hardening Contract', () => {
  const rules = fs.existsSync(rulesPath)
    ? fs.readFileSync(rulesPath, 'utf8')
    : fs.readFileSync(path.resolve(__dirname, 'DRAFT_firestore.rules'), 'utf8');

  it('uses rules_version 2 and opens with a global default-deny catch-all', () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('requires verified email on bootstrapped admin and standard writes (prevents email spoofing)', () => {
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toMatch(/function isBootstrappedAdmin\(\)\s*\{\s*return isVerified\(\)/);
  });

  it('blocks self-assigned admin/supply_manager role on user signup', () => {
    expect(rules).toContain("incoming().role == 'pharmacist'");
    expect(rules).toContain('incoming().role == existing().role');
  });

  it('isolates PII email in /users/{userId}/private/contact with owner/admin-only get and no list', () => {
    expect(rules).toMatch(/match \/private\/\{docId\}/);
    expect(rules).toContain("docId == 'contact' && (isOwner(userId) || isAdmin())");
  });

  it('enforces immutable append-only auditLogs (no update or delete)', () => {
    const auditSection = rules.slice(rules.indexOf('match /auditLogs/{logId}'));
    expect(auditSection).toContain('allow update, delete: if false;');
  });

  it('enforces atomic decision + auditLog pairing with existsAfter', () => {
    expect(rules).toContain('existsAfter(/databases/$(database)/documents/auditLogs/$(incoming().auditLogId))');
  });

  it('enforces facility-scoped RBAC on approvals (pharmacist restricted to own facility procurement)', () => {
    expect(rules).toContain("entityType == 'procurement'");
    expect(rules).toContain('getUserFacility() == facilityId');
  });

  it('rejects shadow fields via hasOnly and restricts path IDs with regex + size guard', () => {
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rules).toContain('id.size() <= 128');
    expect(rules).toContain('data.keys().hasOnly(');
    expect(rules).toContain('affectedKeys().hasOnly(');
  });

  it('forbids listing aiCache and enforces strict daily AI quota cap (<= 40)', () => {
    const cacheSection = rules.slice(
      rules.indexOf('match /aiCache/{cacheKey}'),
      rules.indexOf('match /aiUsage/{usageId}'),
    );
    expect(cacheSection).toContain('allow list: if false;');
    expect(rules).toContain('data.count <= 40');
    expect(rules).toContain('incoming().count == existing().count + 1');
  });

  it('enforces server timestamp request.time integrity', () => {
    expect(rules).toContain('== request.time');
  });
});
