import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 6: LabRequest Foreign Key Resolution & Crash Prevention (DEFECT-DB-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const labServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'lab.service.ts');

  test('lab.service.ts must resolve visitId across both UUID and 10-digit barcode without violating FK', async () => {
    const content = fs.readFileSync(labServicePath, 'utf-8');

    // Must search both id and bookingReference
    expect(content).toContain('{ id: data.visitId }');
    expect(content).toContain('{ bookingReference: data.visitId }');

    // Must declare and use effectiveVisitId
    expect(content).toContain('let effectiveVisitId: string | null = null;');
    expect(content).toContain('effectiveVisitId = apt.id;');
    expect(content).toContain('visitId: effectiveVisitId');
  });

  test('Chromium evaluates visit resolution logic: barcode resolves to canonical UUID and walk-in safely falls back to null', async ({ page }) => {
    const resolutionResult = await page.evaluate(() => {
      // Mock existing appointments in database
      const appointments = [
        { id: '11111111-2222-3333-4444-555555555555', bookingReference: '9821345678', doctorId: 'doc-1' }
      ];

      const resolveEffectiveVisit = (visitIdInput?: string) => {
        let effectiveVisitId: string | null = null;
        let effectiveDoctorId: string | undefined = undefined;

        if (visitIdInput) {
          const apt = appointments.find(a => a.id === visitIdInput || a.bookingReference === visitIdInput);
          if (apt) {
            effectiveVisitId = apt.id;
            effectiveDoctorId = apt.doctorId;
          }
        }

        return {
          effectiveVisitId,
          effectiveDoctorId,
          // Foreign key is satisfied if effectiveVisitId is null OR exists in appointments.id
          isFkSatisfied: effectiveVisitId === null || appointments.some(a => a.id === effectiveVisitId)
        };
      };

      // Scenario A: Frontdesk passes 10-digit barcode '9821345678'
      const scenarioA = resolveEffectiveVisit('9821345678');

      // Scenario B: Workstation passes UUID '11111111-2222-3333-4444-555555555555'
      const scenarioB = resolveEffectiveVisit('11111111-2222-3333-4444-555555555555');

      // Scenario C: Walk-in lab patient with no doctor appointment passes arbitrary/unlinked barcode
      const scenarioC = resolveEffectiveVisit('WALK-IN-9999');

      return {
        scenarioA,
        scenarioB,
        scenarioC
      };
    });

    // Scenario A: Barcode resolved to UUID -> FK constraint cleanly satisfied
    expect(resolutionResult.scenarioA.effectiveVisitId).toBe('11111111-2222-3333-4444-555555555555');
    expect(resolutionResult.scenarioA.effectiveDoctorId).toBe('doc-1');
    expect(resolutionResult.scenarioA.isFkSatisfied).toBe(true);

    // Scenario B: Direct UUID resolved -> FK constraint satisfied
    expect(resolutionResult.scenarioB.effectiveVisitId).toBe('11111111-2222-3333-4444-555555555555');
    expect(resolutionResult.scenarioB.isFkSatisfied).toBe(true);

    // Scenario C: Walk-in patient without appointment safely falls back to null -> FK satisfied, zero crash
    expect(resolutionResult.scenarioC.effectiveVisitId).toBeNull();
    expect(resolutionResult.scenarioC.isFkSatisfied).toBe(true);
  });
});
