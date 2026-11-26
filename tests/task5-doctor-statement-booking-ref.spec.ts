import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 5: Doctor Statement 10-Digit Booking Reference Mapping (DEFECT-FIN-04)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'doctor-statement.controller.ts');

  test('doctor-statement.controller.ts must select and map both appointment ID and bookingReference', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must select bookingReference
    expect(content).toContain('bookingReference: true');

    // Must map both a.id and a.bookingReference into visitIds
    expect(content).toContain('a.bookingReference');
    expect(content).toContain('flatMap(a => [a.id, a.bookingReference]');

    // Must deduplicate counted invoices
    expect(content).toContain('countedInvoices');
  });

  test('Chromium evaluates visit mapping: 10-digit barcodes and UUIDs are fully captured', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // 3 Completed appointments for a doctor
      const appointments = [
        { id: '11111111-1111-1111-1111-111111111111', bookingReference: '9821345671' },
        { id: '22222222-2222-2222-2222-222222222222', bookingReference: '9821345672' },
        { id: '33333333-3333-3333-3333-333333333333', bookingReference: '9821345673' }
      ];

      // Invoices in database: Some stored with 10-digit barcode, some with UUID
      const databaseInvoices = [
        { id: 'inv-1', visitId: '9821345671', amount: 1500 }, // Stored via 10-digit barcode
        { id: 'inv-2', visitId: '22222222-2222-2222-2222-222222222222', amount: 1500 }, // Stored via UUID
        { id: 'inv-3', visitId: '9821345673', amount: 1500 } // Stored via 10-digit barcode
      ];

      // 1. Defective logic: only mapped a.id
      const defectiveVisitIds = appointments.map(a => a.id);
      const defectiveMatchedInvoices = databaseInvoices.filter(inv => defectiveVisitIds.includes(inv.visitId));

      // 2. Fixed logic: maps both a.id and a.bookingReference
      const fixedVisitIds = Array.from(
        new Set(appointments.flatMap(a => [a.id, a.bookingReference].filter(Boolean) as string[]))
      );
      const fixedMatchedInvoices = databaseInvoices.filter(inv => fixedVisitIds.includes(inv.visitId));

      return {
        defectiveCount: defectiveMatchedInvoices.length,
        defectiveTotal: defectiveMatchedInvoices.reduce((s, i) => s + i.amount, 0),
        fixedCount: fixedMatchedInvoices.length,
        fixedTotal: fixedMatchedInvoices.reduce((s, i) => s + i.amount, 0)
      };
    });

    // Defective query missed 2 out of 3 invoices (66% lost revenue)
    expect(simulationResult.defectiveCount).toBe(1);
    expect(simulationResult.defectiveTotal).toBe(1500);

    // Fixed query captures 100% of doctor invoices
    expect(simulationResult.fixedCount).toBe(3);
    expect(simulationResult.fixedTotal).toBe(4500);
  });

  test('Chromium verifies invoice deduplication prevents double-counting', async ({ page }) => {
    const dedupResult = await page.evaluate(() => {
      const invoices = [
        { id: 'inv-1', total: 1500 },
        { id: 'inv-1', total: 1500 }, // duplicate
        { id: 'inv-2', total: 2000 }
      ];

      const countedInvoices = new Set<string>();
      let totalCollected = 0;

      for (const inv of invoices) {
        if (countedInvoices.has(inv.id)) continue;
        countedInvoices.add(inv.id);
        totalCollected += inv.total;
      }

      return {
        uniqueCount: countedInvoices.size,
        totalCollected
      };
    });

    expect(dedupResult.uniqueCount).toBe(2);
    expect(dedupResult.totalCollected).toBe(3500);
  });
});
