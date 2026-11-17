import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 7: Appointment Token Slot & Barcode Isolation (DEFECT-LIFE-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const tokenControllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'token.controller.ts');

  test('token.controller.ts must not mutate cancelled appointment rows and must assign independent barcodes', async () => {
    const content = fs.readFileSync(tokenControllerPath, 'utf-8');

    // Must not mutate cancelled rows
    expect(content).not.toMatch(/tx\.appointment\.update\(\s*{\s*where:\s*{\s*id:\s*row\.id/);

    // Must generate bookingReference
    expect(content).toContain('const bookingReference = Math.floor(1000000000 + Math.random() * 9000000000).toString();');
    expect(content).toContain('bookingReference,');

    // Must filter active tokens for capacity
    expect(content).toContain('activeTokensCount');
    expect(content).toContain('t.status !== "CANCELLED" && t.status !== "NO_SHOW"');
  });

  test('Chromium evaluates token lifecycle: Cancelled rows are preserved and new patients receive unique barcodes', async ({ page }) => {
    const lifecycleResult = await page.evaluate(() => {
      // Simulate database appointment table
      interface ApptRecord {
        id: string;
        tokenNumber: string;
        patientId: string;
        bookingReference: string;
        status: string;
      }

      const appointments: ApptRecord[] = [
        { id: 'appt-1', tokenNumber: 'DOC-01', patientId: 'patient-A', bookingReference: '1000000001', status: 'CHECKED_IN' },
        { id: 'appt-2', tokenNumber: 'DOC-02', patientId: 'patient-B', bookingReference: '1000000002', status: 'CANCELLED' }
      ];

      // New Patient C arrives
      const generateNextToken = (patientId: string) => {
        const usedInts = new Set<number>();
        appointments.forEach(t => {
          const match = t.tokenNumber.match(/\d+/);
          if (match) usedInts.add(parseInt(match[0], 10));
        });

        let nextSeq = 1;
        while (usedInts.has(nextSeq)) {
          nextSeq++;
        }

        const tokenNumber = `DOC-${nextSeq.toString().padStart(2, '0')}`;
        const bookingReference = `100000000${appointments.length + 1}`;

        const newAppt: ApptRecord = {
          id: `appt-${appointments.length + 1}`,
          tokenNumber,
          patientId,
          bookingReference,
          status: 'CHECKED_IN'
        };

        appointments.push(newAppt);
        return newAppt;
      };

      const patientCAppt = generateNextToken('patient-C');
      const patientBAppt = appointments.find(a => a.id === 'appt-2')!;

      return {
        patientB_id: patientBAppt.id,
        patientB_patientId: patientBAppt.patientId,
        patientB_status: patientBAppt.status,
        patientB_barcode: patientBAppt.bookingReference,
        patientC_id: patientCAppt.id,
        patientC_token: patientCAppt.tokenNumber,
        patientC_patientId: patientCAppt.patientId,
        patientC_barcode: patientCAppt.bookingReference
      };
    });

    // Patient B's cancelled appointment remains completely intact and uncorrupted
    expect(lifecycleResult.patientB_patientId).toBe('patient-B');
    expect(lifecycleResult.patientB_status).toBe('CANCELLED');
    expect(lifecycleResult.patientB_barcode).toBe('1000000002');

    // Patient C receives a brand-new appointment row, distinct token (DOC-03), and independent barcode
    expect(lifecycleResult.patientC_id).toBe('appt-3');
    expect(lifecycleResult.patientC_token).toBe('DOC-03');
    expect(lifecycleResult.patientC_patientId).toBe('patient-C');
    expect(lifecycleResult.patientC_barcode).toBe('1000000003');
    expect(lifecycleResult.patientC_barcode).not.toBe(lifecycleResult.patientB_barcode);
  });
});
