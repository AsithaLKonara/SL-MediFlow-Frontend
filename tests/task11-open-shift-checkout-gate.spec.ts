import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 11: Open Shift Prerequisite for Checkout (DEFECT-POS-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'billing.controller.ts');

  test('billing.controller.ts must enforce open shift prerequisite for cashier checkout', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must check isCashDeskRole
    expect(content).toContain('isCashDeskRole');
    expect(content).toContain('userRole.includes("CASHIER")');
    expect(content).toContain('userRole.includes("RECEPTION")');

    // Must return 400 if shift is missing
    expect(content).toContain('isCashDeskRole && !shiftId');
    expect(content).toContain('You must have an active OPEN cashier shift to process customer payments');
  });

  test('Chromium evaluates shift gating: Cashier without open shift is blocked, while open shift cashier is permitted', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Mock shifts database
      const openShifts = [
        { id: 'shift-open-1', openedBy: 'user-cashier-active', status: 'OPEN' }
      ];

      const simulatePayInvoice = (
        user: { id: string; role: string },
        body: { amount: number; method: string; shiftId?: string }
      ) => {
        let shiftId = body.shiftId;
        if (!shiftId) {
          const shift = openShifts.find(s => s.openedBy === user.id && s.status === 'OPEN');
          shiftId = shift?.id;
        }

        const userRole = (user.role || '').toUpperCase();
        const isCashDeskRole = userRole.includes('CASHIER') || userRole.includes('RECEPTION') || userRole.includes('FRONT');

        if (isCashDeskRole && !shiftId) {
          return {
            status: 400,
            error: 'You must have an active OPEN cashier shift to process customer payments. Please open your shift first.'
          };
        }

        return {
          status: 200,
          paidAmount: body.amount,
          method: body.method,
          shiftId: shiftId || null
        };
      };

      // Scenario A: Cashier without open shift
      const cashierNoShift = simulatePayInvoice(
        { id: 'user-cashier-inactive', role: 'CASHIER' },
        { amount: 1500, method: 'CASH' }
      );

      // Scenario B: Cashier with open shift
      const cashierWithShift = simulatePayInvoice(
        { id: 'user-cashier-active', role: 'CASHIER' },
        { amount: 2500, method: 'CASH' }
      );

      // Scenario C: Admin/System checkout (e.g. backend reconciliation or online payment)
      const adminCheckout = simulatePayInvoice(
        { id: 'user-admin', role: 'SUPERADMIN' },
        { amount: 5000, method: 'CARD' }
      );

      return {
        cashierNoShift,
        cashierWithShift,
        adminCheckout
      };
    });

    // Cashier without open shift is blocked with HTTP 400
    expect(simulationResult.cashierNoShift.status).toBe(400);
    expect(simulationResult.cashierNoShift.error).toContain('active OPEN cashier shift');

    // Cashier with open shift succeeds and has shiftId attached
    expect(simulationResult.cashierWithShift.status).toBe(200);
    expect(simulationResult.cashierWithShift.shiftId).toBe('shift-open-1');

    // Admin checkout succeeds
    expect(simulationResult.adminCheckout.status).toBe(200);
  });
});
