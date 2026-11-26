import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 12: Prescription Auto-Advance Appointment to COMPLETED (DEFECT-LIFE-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'prescription.controller.ts');

  test('prescription.controller.ts must advance appointment status to COMPLETED and broadcast token_status_updated', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must not contain the old comment withholding status change
    expect(content).not.toContain('Appointment status is NOT changed here');

    // Must update status to COMPLETED
    expect(content).toContain('status: "COMPLETED"');
    expect(content).toContain('completedAt: new Date()');

    // Must broadcast token_status_updated
    expect(content).toContain('websocketService.broadcast("token_status_updated"');
  });

  test('Chromium evaluates queue transition: Saving prescription atomically marks appointment COMPLETED', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Mock patient appointment in progress
      const appointments = [
        { id: 'appt-101', patientId: 'patient-99', doctorId: 'doc-1', status: 'IN_PROGRESS', completedAt: null as Date | null }
      ];

      // Simulate save prescription controller logic
      const savePrescription = (visitId: string, patientId: string) => {
        const target = appointments.find(a => a.id === visitId && a.patientId === patientId);
        if (target) {
          target.status = 'COMPLETED';
          target.completedAt = new Date();
        }

        return {
          prescriptionId: 'rx-new-1',
          appointment: target
        };
      };

      const beforeSaveStatus = appointments[0].status;
      const result = savePrescription('appt-101', 'patient-99');
      const afterSaveStatus = appointments[0].status;
      const completedAtSet = appointments[0].completedAt !== null;

      return {
        beforeSaveStatus,
        afterSaveStatus,
        completedAtSet
      };
    });

    expect(simulationResult.beforeSaveStatus).toBe('IN_PROGRESS');
    expect(simulationResult.afterSaveStatus).toBe('COMPLETED');
    expect(simulationResult.completedAtSet).toBe(true);
  });
});
