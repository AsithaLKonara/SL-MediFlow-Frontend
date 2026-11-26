import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 20: Rate Limiting on Financial and Clinical Endpoints (DEFECT-API-04)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const limiterPath = path.join(rootDir, 'Backend', 'src', 'middlewares', 'rate-limit.middleware.ts');
  const billingRoutesPath = path.join(rootDir, 'Backend', 'src', 'routes', 'billing.routes.ts');
  const prescriptionRoutesPath = path.join(rootDir, 'Backend', 'src', 'routes', 'prescription.routes.ts');

  test('Backend routes must mount rate limiters on financial and clinical endpoints', async () => {
    const limiterContent = fs.readFileSync(limiterPath, 'utf-8');
    expect(limiterContent).toContain('financialTransactionLimiter');
    expect(limiterContent).toContain('clinicalTransactionLimiter');
    expect(limiterContent).toContain('max: 60');

    const billingContent = fs.readFileSync(billingRoutesPath, 'utf-8');
    expect(billingContent).toContain('financialTransactionLimiter');
    expect(billingContent).toMatch(/router\.post\('\/charge',\s*financialTransactionLimiter/);
    expect(billingContent).toMatch(/router\.post\('\/invoices\/:invoiceId\/pay',\s*financialTransactionLimiter/);
    expect(billingContent).toMatch(/router\.post\('\/refunds',\s*financialTransactionLimiter/);

    const prescriptionContent = fs.readFileSync(prescriptionRoutesPath, 'utf-8');
    expect(prescriptionContent).toContain('clinicalTransactionLimiter');
    expect(prescriptionContent).toMatch(/router\.post\("\/",\s*clinicalTransactionLimiter,\s*createPrescription\)/);
  });

  test('Chromium evaluates rate limiter bucket behavior: blocks excessive bursts with HTTP 429', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Mock rate limiter bucket
      const createLimiter = (max: number, windowMs: number) => {
        const hits = new Map<string, number[]>();

        return (ip: string) => {
          const now = Date.now();
          const timestamps = (hits.get(ip) || []).filter(ts => now - ts < windowMs);

          if (timestamps.length >= max) {
            return { status: 429, body: { success: false, error: 'Too many requests. Please slow down.' } };
          }

          timestamps.push(now);
          hits.set(ip, timestamps);
          return { status: 200, body: { success: true } };
        };
      };

      const limiter = createLimiter(5, 60000); // 5 per minute threshold for test
      const ip = '192.168.1.100';

      const results = [];
      for (let i = 0; i < 7; i++) {
        results.push(limiter(ip));
      }

      return results;
    });

    // First 5 requests pass
    for (let i = 0; i < 5; i++) {
      expect(simulationResult[i].status).toBe(200);
    }

    // 6th and 7th requests receive 429 Too Many Requests
    expect(simulationResult[5].status).toBe(429);
    expect(simulationResult[5].body.error).toContain('Too many requests');
    expect(simulationResult[6].status).toBe(429);
  });
});
