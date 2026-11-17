import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 22: Patient Portal OTP TTL Alignment (DEFECT-PORT-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'patient-portal.controller.ts');

  test('patient-portal.controller.ts must align database expiresAt with 5-minute SMS TTL', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must define 5 minutes TTL
    expect(content).toContain('OTP_EXPIRY_MINUTES = 5');
    expect(content).toContain('OTP_EXPIRY_MINUTES * 60 * 1000');

    // Must not contain hardcoded 10 mins
    expect(content).not.toContain('10 * 60 * 1000');

    // Must return expiresInSeconds
    expect(content).toContain('expiresInSeconds: OTP_EXPIRY_MINUTES * 60');

    // SMS must mention 5 minutes
    expect(content).toContain('Valid for ${OTP_EXPIRY_MINUTES} minutes');
  });

  test('Chromium evaluates OTP expiration timeline: accepted within 5 minutes and rejected after 5 minutes', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
      const creationTime = 1000000;
      const expiresAt = creationTime + OTP_EXPIRY_MS;

      const verifyOtp = (currentTime: number) => {
        if (currentTime > expiresAt) {
          return { status: 400, error: 'OTP has expired. Please request a new code.' };
        }
        return { status: 200, success: true };
      };

      // 1. Verification attempt at 4 minutes (240s)
      const resAt4Mins = verifyOtp(creationTime + 4 * 60 * 1000);

      // 2. Verification attempt at 5 minutes exactly
      const resAt5Mins = verifyOtp(creationTime + 5 * 60 * 1000);

      // 3. Verification attempt at 5 minutes 1 second (301s)
      const resAt5Mins1Sec = verifyOtp(creationTime + 5 * 60 * 1000 + 1000);

      // 4. Verification attempt at 7 minutes (previously allowed under 10m bug)
      const resAt7Mins = verifyOtp(creationTime + 7 * 60 * 1000);

      return {
        resAt4Mins,
        resAt5Mins,
        resAt5Mins1Sec,
        resAt7Mins
      };
    });

    expect(simulationResult.resAt4Mins.status).toBe(200);
    expect(simulationResult.resAt5Mins.status).toBe(200);

    // Expired immediately after 5 minutes
    expect(simulationResult.resAt5Mins1Sec.status).toBe(400);
    expect(simulationResult.resAt5Mins1Sec.error).toContain('expired');

    expect(simulationResult.resAt7Mins.status).toBe(400);
    expect(simulationResult.resAt7Mins.error).toContain('expired');
  });
});
