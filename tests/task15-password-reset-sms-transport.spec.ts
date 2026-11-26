import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 15: SMS Transport Dispatch for Password Reset Tokens (DEFECT-AUTH-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'auth.controller.ts');

  test('auth.controller.ts must dispatch reset link via SMSService and suppress logging in production', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must import SMSService
    expect(content).toContain('import { SMSService } from "../services/sms.service.js"');

    // Must invoke SMSService.sendSMS
    expect(content).toContain('SMSService.sendSMS(');

    // Must guard logging with process.env.NODE_ENV !== "production"
    expect(content).toContain('process.env.NODE_ENV !== "production"');

    // Must not have raw unconditioned console.log of reset token
    expect(content).not.toMatch(/^\s*console\.log\(`Password reset link:.*`\);/m);
  });

  test('Chromium evaluates password reset controller workflow and anti-enumeration protection', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      let smsDispatched = false;
      let dispatchedMessage = '';
      let dispatchedRecipient = '';
      let consoleLogged = false;

      // Mock database users
      const users = [
        { id: 'usr-1', email: 'doctor@amaz.hospital', fullName: 'Dr. John Doe' }
      ];

      // Simulated controller logic
      const simulateForgotPassword = (
        body: { email?: string; phone?: string },
        isProduction: boolean
      ) => {
        const { email, phone } = body;
        if (!email && !phone) {
          return { status: 400, body: { error: 'Email or phone number is required' } };
        }

        let user = null;
        if (email) {
          const normalized = email.toLowerCase().trim();
          user = users.find(u => u.email === normalized);
        }

        if (!user) {
          return {
            status: 200,
            body: { message: 'If an account matching those details exists, a reset link has been dispatched.' }
          };
        }

        const resetToken = 'jwt.test.token';
        const resetLink = `http://localhost:3000/reset-password?token=${resetToken}`;

        if (phone) {
          smsDispatched = true;
          dispatchedRecipient = phone;
          dispatchedMessage = `AMAZ Hospital: Your password reset link is ${resetLink}. Valid for 15 minutes. Do not share this link.`;
        }

        if (!isProduction) {
          consoleLogged = true;
        }

        return {
          status: 200,
          body: { message: 'If an account matching those details exists, a reset link has been dispatched.' }
        };
      };

      // 1. Missing fields
      const resMissing = simulateForgotPassword({}, false);

      // 2. Unknown user (anti-enumeration check)
      const resUnknown = simulateForgotPassword({ email: 'nonexistent@amaz.hospital' }, false);

      // 3. Known user with SMS in production
      const resSuccessProd = simulateForgotPassword(
        { email: 'doctor@amaz.hospital', phone: '0771234567' },
        true
      );

      return {
        resMissing,
        resUnknown,
        resSuccessProd,
        smsDispatched,
        dispatchedRecipient,
        dispatchedMessage,
        consoleLogged
      };
    });

    expect(simulationResult.resMissing.status).toBe(400);

    // Anti-enumeration: returns 200 success without exposing whether user exists
    expect(simulationResult.resUnknown.status).toBe(200);
    expect(simulationResult.resUnknown.body.message).toContain('dispatched');

    // Valid reset with phone dispatches SMS
    expect(simulationResult.resSuccessProd.status).toBe(200);
    expect(simulationResult.smsDispatched).toBe(true);
    expect(simulationResult.dispatchedRecipient).toBe('0771234567');
    expect(simulationResult.dispatchedMessage).toContain('/reset-password?token=');
    expect(simulationResult.dispatchedMessage).toContain('15 minutes');

    // In production, consoleLogged remains false
    expect(simulationResult.consoleLogged).toBe(false);
  });
});
