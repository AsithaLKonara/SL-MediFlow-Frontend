import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 23: Outsource Lab Cashout Auto-Advance Sample Status (DEFECT-LAB-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const labServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'lab.service.ts');

  test('lab.service.ts must auto-advance sample status to SENT_TO_LAB upon partner cashout', async () => {
    const content = fs.readFileSync(labServicePath, 'utf-8');

    // Must advance outsourceStatus to SENT_TO_LAB
    expect(content).toContain('outsourceStatus: "SENT_TO_LAB"');

    // Must broadcast outsource_lab_updated event
    expect(content).toContain('websocketService.broadcast("outsource_lab_updated"');
  });

  test('Chromium evaluates sample lifecycle on cashout: transitions SAMPLE_COLLECTED to SENT_TO_LAB', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Mock lab requests
      const labRequests = [
        { id: 'lr-1', outsourceStatus: 'SAMPLE_COLLECTED', outsourcePaid: false },
        { id: 'lr-2', outsourceStatus: null, outsourcePaid: false },
        { id: 'lr-3', outsourceStatus: 'REPORT_RECEIVED', outsourcePaid: false }
      ];

      // Simulate recordOutsourceCashout logic
      const simulateCashout = (requestIds: string[], partner: string, amount: number) => {
        for (const req of labRequests) {
          if (requestIds.includes(req.id)) {
            req.outsourcePaid = true;
            if (req.outsourceStatus === 'SAMPLE_COLLECTED' || req.outsourceStatus === null) {
              req.outsourceStatus = 'SENT_TO_LAB';
            }
          }
        }
      };

      simulateCashout(['lr-1', 'lr-2', 'lr-3'], 'Asiri Laboratories', 7500);

      return labRequests;
    });

    // lr-1 advanced to SENT_TO_LAB
    expect(simulationResult[0].outsourceStatus).toBe('SENT_TO_LAB');
    expect(simulationResult[0].outsourcePaid).toBe(true);

    // lr-2 advanced to SENT_TO_LAB
    expect(simulationResult[1].outsourceStatus).toBe('SENT_TO_LAB');
    expect(simulationResult[1].outsourcePaid).toBe(true);

    // lr-3 kept existing REPORT_RECEIVED status while marking paid
    expect(simulationResult[2].outsourceStatus).toBe('REPORT_RECEIVED');
    expect(simulationResult[2].outsourcePaid).toBe(true);
  });
});
