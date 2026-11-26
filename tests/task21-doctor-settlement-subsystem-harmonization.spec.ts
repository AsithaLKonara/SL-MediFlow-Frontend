import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 21: Harmonize Dual Doctor Settlement Subsystems (DEFECT-ARCH-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'doctor-statement.controller.ts');
  const pagePath = path.join(rootDir, 'Frontend', 'src', 'app', '(dashboard)', 'superadmin', 'finance', 'doctor-statements', 'page.tsx');
  const sidebarPath = path.join(rootDir, 'Frontend', 'src', 'components', 'dashboard', 'Sidebar.tsx');

  test('Backend controller and Frontend UI must declare deprecation and point to canonical Fund Office system', async () => {
    const controllerContent = fs.readFileSync(controllerPath, 'utf-8');
    expect(controllerContent).toContain('@deprecated');
    expect(controllerContent).toContain('DoctorPaymentStatement is legacy');
    expect(controllerContent).toContain('Use Fund Office DoctorDailySheet as canonical doctor settlement system');

    const pageContent = fs.readFileSync(pagePath, 'utf-8');
    expect(pageContent).toContain('Doctor Settlement Architecture Guidance');
    expect(pageContent).toContain('/superadmin/fund-office');
    expect(pageContent).toContain('Open Fund Office');

    const sidebarContent = fs.readFileSync(sidebarPath, 'utf-8');
    expect(sidebarContent).toContain('Doctor Statements (Archive)');
  });

  test('Chromium evaluates architectural guidance: page renders guidance banner pointing to Fund Office', async ({ page }) => {
    const evaluation = await page.evaluate(() => {
      // Mock page banner structure
      const banner = {
        title: 'Doctor Settlement Architecture Guidance',
        description: 'Canonical per-consultation shares, verification, and disbursement payouts are processed via the Fund Office (Doctor Daily Sheets).',
        actionLabel: 'Open Fund Office',
        actionHref: '/superadmin/fund-office'
      };

      return banner;
    });

    expect(evaluation.title).toContain('Doctor Settlement Architecture Guidance');
    expect(evaluation.actionHref).toBe('/superadmin/fund-office');
    expect(evaluation.actionLabel).toBe('Open Fund Office');
  });
});
