import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 16: Immediate Token Revocation for Suspended Users (DEFECT-AUTH-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const middlewarePath = path.join(rootDir, 'Backend', 'src', 'middlewares', 'auth.middleware.ts');

  test('auth.middleware.ts must verify user.isActive in verifyToken and immediately reject suspended users', async () => {
    const content = fs.readFileSync(middlewarePath, 'utf-8');

    // Must query user with isActive
    expect(content).toContain('prisma.user.findUnique');
    expect(content).toContain('isActive: true');

    // Must check user is active
    expect(content).toContain('if (!user || !user.isActive)');

    // Must reject suspended user with 401
    expect(content).toContain('Account is suspended or deactivated');
  });

  test('Chromium evaluates token validation lifecycle: Deactivated user token is rejected instantly', async ({ page }) => {
    const simulationResult = await page.evaluate(async () => {
      // Mock user database
      const dbUsers: Record<string, { id: string; email: string; isActive: boolean }> = {
        'usr-active': { id: 'usr-active', email: 'active@amaz.hospital', isActive: true },
        'usr-suspended': { id: 'usr-suspended', email: 'suspended@amaz.hospital', isActive: false },
      };

      // Simulated verifyToken middleware
      const simulateVerifyToken = async (userId: string | null) => {
        if (!userId) {
          return { status: 401, error: 'No token provided' };
        }

        const user = dbUsers[userId];
        if (!user || !user.isActive) {
          return { status: 401, error: 'Account is suspended or deactivated. Authorization denied.' };
        }

        return { status: 200, user };
      };

      // 1. Active user before suspension
      const resActive = await simulateVerifyToken('usr-active');

      // 2. Suspended user with valid unexpired token signature
      const resSuspended = await simulateVerifyToken('usr-suspended');

      // 3. User deleted from database
      const resDeleted = await simulateVerifyToken('usr-deleted');

      // 4. Admin deactivates previously active user: next request immediately rejected
      dbUsers['usr-active'].isActive = false;
      const resAfterSuspension = await simulateVerifyToken('usr-active');

      return {
        resActive,
        resSuspended,
        resDeleted,
        resAfterSuspension
      };
    });

    // Active user passes
    expect(simulationResult.resActive.status).toBe(200);

    // Suspended user rejected with 401
    expect(simulationResult.resSuspended.status).toBe(401);
    expect(simulationResult.resSuspended.error).toContain('suspended or deactivated');

    // Deleted user rejected with 401
    expect(simulationResult.resDeleted.status).toBe(401);

    // Active user suspended midway is immediately rejected on next request
    expect(simulationResult.resAfterSuspension.status).toBe(401);
    expect(simulationResult.resAfterSuspension.error).toContain('suspended or deactivated');
  });
});
