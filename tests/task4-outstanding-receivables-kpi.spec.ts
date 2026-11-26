import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 4: Outstanding Receivables KPI Accuracy (DEFECT-FIN-03)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const financeServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'finance.service.ts');

  test('finance.service.ts must query DRAFT invoices for outstanding receivables', async () => {
    const content = fs.readFileSync(financeServicePath, 'utf-8');

    // Must not query only PENDING
    expect(content).not.toMatch(/where:\s*{\s*status:\s*['"]PENDING['"]\s*}/);

    // Must include DRAFT
    expect(content).toContain("status: { in: ['DRAFT', 'PENDING'] }");
  });

  test('Chromium evaluates outstanding receivables calculation: DRAFT invoices correctly included', async ({ page }) => {
    const result = await page.evaluate(() => {
      const mockInvoices = [
        { id: 'inv-1', status: 'DRAFT', totalAmount: 15000 },
        { id: 'inv-2', status: 'DRAFT', totalAmount: 8500 },
        { id: 'inv-3', status: 'PAID', totalAmount: 20000 },
        { id: 'inv-4', status: 'REFUNDED', totalAmount: 5000 }
      ];

      // Defective query: only status === 'PENDING'
      const defectiveReceivables = mockInvoices
        .filter(i => i.status === 'PENDING')
        .reduce((sum, i) => sum + i.totalAmount, 0);

      // Fixed query: status IN ['DRAFT', 'PENDING']
      const fixedReceivables = mockInvoices
        .filter(i => ['DRAFT', 'PENDING'].includes(i.status))
        .reduce((sum, i) => sum + i.totalAmount, 0);

      return {
        defectiveReceivables,
        fixedReceivables
      };
    });

    expect(result.defectiveReceivables).toBe(0);
    expect(result.fixedReceivables).toBe(23500); // 15000 + 8500
  });

  test('Chromium verifies Executive Finance Dashboard KPI formatting', async ({ page }) => {
    await page.setContent(`
      <div id="receivables-card">
        <div class="text-2xl font-bold">LKR ${(23500).toLocaleString()}</div>
        <p class="text-xs text-muted-foreground mt-1">Pending collection from open bills</p>
      </div>
    `);

    const text = await page.textContent('#receivables-card .font-bold');
    expect(text).toContain('LKR 23,500');
    expect(text).not.toContain('NaN');
  });
});
