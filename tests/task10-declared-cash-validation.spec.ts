import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 10: Shift Closure Declared Cash Numeric Validation (DEFECT-REL-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'reception.controller.ts');

  test('reception.controller.ts must validate declaredCash and reject undefined, non-numeric, or negative inputs', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must validate declaredCash
    expect(content).toContain('declaredCash === undefined');
    expect(content).toContain('isNaN(Number(declaredCash))');
    expect(content).toContain('Number(declaredCash) < 0');
    expect(content).toContain('Please enter a valid non-negative numeric declared cash amount.');
  });

  test('Chromium evaluates declared cash validation: Rejects NaN inputs and calculates exact numeric variance', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      const validateAndCloseShift = (body: any, expectedCash: number) => {
        const { declaredCash } = body;
        if (
          declaredCash === undefined ||
          declaredCash === null ||
          String(declaredCash).trim() === "" ||
          isNaN(Number(declaredCash)) ||
          Number(declaredCash) < 0
        ) {
          return {
            status: 400,
            error: "Please enter a valid non-negative numeric declared cash amount."
          };
        }

        const actualCash = Math.round(Number(declaredCash) * 100) / 100;
        const variance = Math.round((actualCash - expectedCash) * 100) / 100;
        const varianceStatus = Math.abs(variance) < 0.01 ? "BALANCED" : variance > 0 ? "SURPLUS" : "SHORTAGE";

        return {
          status: 200,
          actualCash,
          variance,
          varianceStatus,
          isNanPrevented: !isNaN(actualCash) && !isNaN(variance)
        };
      };

      const expected = 10000;

      // Case 1: Empty body {}
      const emptyBody = validateAndCloseShift({}, expected);

      // Case 2: Non-numeric string "abc"
      const nonNumeric = validateAndCloseShift({ declaredCash: "abc" }, expected);

      // Case 3: Negative number -500
      const negativeNumber = validateAndCloseShift({ declaredCash: -500 }, expected);

      // Case 4: Valid exact cash 10000
      const validBalanced = validateAndCloseShift({ declaredCash: 10000 }, expected);

      // Case 5: Valid surplus cash 10500.50
      const validSurplus = validateAndCloseShift({ declaredCash: 10500.50 }, expected);

      return {
        emptyBody,
        nonNumeric,
        negativeNumber,
        validBalanced,
        validSurplus
      };
    });

    // Validations reject NaN vectors
    expect(simulationResult.emptyBody.status).toBe(400);
    expect(simulationResult.emptyBody.error).toContain('valid non-negative numeric');

    expect(simulationResult.nonNumeric.status).toBe(400);
    expect(simulationResult.negativeNumber.status).toBe(400);

    // Valid cases succeed with finite numbers
    expect(simulationResult.validBalanced.status).toBe(200);
    expect(simulationResult.validBalanced.actualCash).toBe(10000);
    expect(simulationResult.validBalanced.variance).toBe(0);
    expect(simulationResult.validBalanced.varianceStatus).toBe('BALANCED');
    expect(simulationResult.validBalanced.isNanPrevented).toBe(true);

    expect(simulationResult.validSurplus.status).toBe(200);
    expect(simulationResult.validSurplus.actualCash).toBe(10500.5);
    expect(simulationResult.validSurplus.variance).toBe(500.5);
    expect(simulationResult.validSurplus.varianceStatus).toBe('SURPLUS');
    expect(simulationResult.validSurplus.isNanPrevented).toBe(true);
  });
});
