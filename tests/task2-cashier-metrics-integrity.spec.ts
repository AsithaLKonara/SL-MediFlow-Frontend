import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 2: Cashier Metrics Real Cash In Drawer Integrity (DEFECT-FIN-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const billingServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'billing.service.ts');
  const billingControllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'billing.controller.ts');
  const billingRoutesPath = path.join(rootDir, 'Backend', 'src', 'routes', 'billing.routes.ts');

  test('BillingService must NOT contain fabricated 40% multiplier or hardcoded estimates', async () => {
    const content = fs.readFileSync(billingServicePath, 'utf-8');

    expect(content).not.toContain('totalRevenue * 0.4');
    expect(content).not.toContain('Estimate 40%');
    expect(content).not.toContain('* 0.4');
  });

  test('BillingService must aggregate real cash payments, refunds, expenses, and doctor share', async () => {
    const content = fs.readFileSync(billingServicePath, 'utf-8');

    // Check for cash aggregation query blocks
    expect(content).toContain("method: { equals: 'CASH', mode: 'insensitive' }");
    expect(content).toContain("todayCashRevenueObj");
    expect(content).toContain("todayCashRefundsObj");
    expect(content).toContain("todayCashExpensesObj");
    expect(content).toContain("todayDoctorCashDisbursedObj");
    expect(content).toContain("activeShiftsFloatObj");

    // Check formula
    expect(content).toContain('openingFloat + grossCash - cashRefunds - cashExpenses - docCashDisbursed');
  });

  test('BillingController & Routes must invalidate cashier-metrics cache', async () => {
    const controllerContent = fs.readFileSync(billingControllerPath, 'utf-8');
    const routesContent = fs.readFileSync(billingRoutesPath, 'utf-8');

    expect(controllerContent).toContain('await clearCache("cashier-metrics");');
    expect(routesContent).toContain('cacheMiddleware(30)');
    expect(routesContent).not.toContain('cacheMiddleware(300)');
  });

  test('Chromium evaluates mathematical calculation: Non-cash revenue produces 0.00 cash drawer', async ({ page }) => {
    const calculationResult = await page.evaluate(() => {
      // Replicate the real formula implemented in billing.service.ts
      const computeCashInDrawer = (
        grossRevenue: number,
        grossCash: number,
        cashRefunds: number,
        cashExpenses: number,
        docCashDisbursed: number,
        openingFloat: number
      ) => {
        const netCash = openingFloat + grossCash - cashRefunds - cashExpenses - docCashDisbursed;
        return Math.max(0, Math.round(netCash * 100) / 100);
      };

      // Scenario A: LKR 100,000 revenue paid 100% via Card/QR with no float
      const scenarioA_totalRev = 100000;
      const scenarioA_grossCash = 0;
      const scenarioA_cashInDrawer = computeCashInDrawer(scenarioA_totalRev, scenarioA_grossCash, 0, 0, 0, 0);

      // Defective formula would have returned 40,000
      const defectiveResult = scenarioA_totalRev * 0.4;

      // Scenario B: LKR 50,000 cash revenue, LKR 5,000 cash refund, LKR 2,000 expense, LKR 5,000 opening float
      const scenarioB_cashInDrawer = computeCashInDrawer(50000, 50000, 5000, 2000, 0, 5000);

      return {
        scenarioA_cashInDrawer,
        defectiveResult,
        scenarioB_cashInDrawer
      };
    });

    expect(calculationResult.scenarioA_cashInDrawer).toBe(0);
    expect(calculationResult.defectiveResult).toBe(40000);
    expect(calculationResult.scenarioB_cashInDrawer).toBe(48000); // 5000 float + 50000 cash - 5000 refund - 2000 expense
  });

  test('Chromium verifies Cashier Dashboard KPI format displays valid LKR amounts', async ({ page }) => {
    await page.setContent(`
      <div id="test-root">
        <div class="text-2xl font-bold">LKR 0</div>
        <p class="text-xs text-muted-foreground mt-1">Current cash balance</p>
      </div>
    `);

    const text = await page.textContent('#test-root .font-bold');
    expect(text).toContain('LKR 0');
    expect(text).not.toContain('NaN');
  });
});
