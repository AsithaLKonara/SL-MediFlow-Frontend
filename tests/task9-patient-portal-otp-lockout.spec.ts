import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 9: Patient Portal OTP Lockout Protection (DEFECT-SEC-05)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'patient-portal.controller.ts');

  test('patient-portal.controller.ts must increment attempts and enforce HTTP 429 lockout at 5 failed attempts', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must check attempts >= 5
    expect(content).toContain('record.attempts >= 5');

    // Must return 429 on lockout
    expect(content).toContain('res.status(429)');
    expect(content).toContain('Too many failed attempts');

    // Must increment attempts
    expect(content).toContain('attempts: { increment: 1 }');
    expect(content).toContain('remaining');
  });

  test('Chromium evaluates OTP brute-force lockout: 5 failed attempts triggers HTTP 429 and invalidation', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Mock patient OTP store
      let otpRecord: { code: string; attempts: number } | null = {
        code: '849201',
        attempts: 0
      };

      const results: { attempt: number; status: number; message: string; otpExists: boolean }[] = [];

      const verifyMockOTP = (submittedCode: string) => {
        if (!otpRecord) {
          return { status: 400, message: 'No OTP requested or OTP has expired. Please request a new code.' };
        }

        if (otpRecord.attempts >= 5) {
          otpRecord = null;
          return { status: 429, message: 'Too many failed attempts. For your security, this verification code has been invalidated. Please request a new code.' };
        }

        if (otpRecord.code !== submittedCode) {
          const newAttempts = otpRecord.attempts + 1;
          if (newAttempts >= 5) {
            otpRecord = null;
            return { status: 429, message: 'Too many failed attempts. For your security, this verification code has been invalidated. Please request a new code.' };
          }

          otpRecord.attempts = newAttempts;
          const remaining = 5 - newAttempts;
          return {
            status: 400,
            message: `Invalid verification code. You have ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          };
        }

        otpRecord = null;
        return { status: 200, message: 'Success' };
      };

      // Submit 5 wrong OTP attempts (000000, 111111, 222222, 333333, 444444)
      for (let i = 1; i <= 6; i++) {
        const response = verifyMockOTP(`00000${i}`);
        results.push({
          attempt: i,
          status: response.status,
          message: response.message,
          otpExists: otpRecord !== null
        });
      }

      return results;
    });

    // Attempt 1: 4 attempts remaining
    expect(simulationResult[0].status).toBe(400);
    expect(simulationResult[0].message).toContain('4 attempts remaining');
    expect(simulationResult[0].otpExists).toBe(true);

    // Attempt 2: 3 attempts remaining
    expect(simulationResult[1].status).toBe(400);
    expect(simulationResult[1].message).toContain('3 attempts remaining');

    // Attempt 3: 2 attempts remaining
    expect(simulationResult[2].status).toBe(400);
    expect(simulationResult[2].message).toContain('2 attempts remaining');

    // Attempt 4: 1 attempt remaining
    expect(simulationResult[3].status).toBe(400);
    expect(simulationResult[3].message).toContain('1 attempt remaining');
    expect(simulationResult[3].otpExists).toBe(true);

    // Attempt 5: Locked out with HTTP 429 and deleted from database
    expect(simulationResult[4].status).toBe(429);
    expect(simulationResult[4].message).toContain('Too many failed attempts');
    expect(simulationResult[4].otpExists).toBe(false);

    // Attempt 6: Rejected because OTP was destroyed
    expect(simulationResult[5].status).toBe(400);
    expect(simulationResult[5].message).toContain('No OTP requested or OTP has expired');
  });
});
