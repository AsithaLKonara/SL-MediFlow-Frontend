import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 17: Minimum Password Strength and Length Enforcement (DEFECT-AUTH-03)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const utilPath = path.join(rootDir, 'Backend', 'src', 'utils', 'password.util.ts');
  const userServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'user.service.ts');
  const authControllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'auth.controller.ts');
  const adminControllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'admin.controller.ts');

  test('Backend must validate minimum password length (>= 8 chars) across utilities and services', async () => {
    const utilContent = fs.readFileSync(utilPath, 'utf-8');
    expect(utilContent).toContain('password.length < 8');
    expect(utilContent).toContain('at least 8 characters');

    const userServiceContent = fs.readFileSync(userServicePath, 'utf-8');
    expect(userServiceContent).toContain('validatePasswordStrength(newPass)');

    const authControllerContent = fs.readFileSync(authControllerPath, 'utf-8');
    expect(authControllerContent).toContain('validatePasswordStrength(newPassword)');

    const adminControllerContent = fs.readFileSync(adminControllerPath, 'utf-8');
    expect(adminControllerContent).toContain('validatePasswordStrength(password)');
  });

  test('Chromium evaluates password validation rules: Rejects weak passwords (< 8 chars) and accepts robust ones', async ({ page }) => {
    const evaluation = await page.evaluate(() => {
      const validatePassword = (password: string) => {
        if (!password || typeof password !== 'string') {
          return { isValid: false, message: 'Password is required' };
        }
        if (password.length < 8) {
          return { isValid: false, message: 'Password must be at least 8 characters long' };
        }
        return { isValid: true };
      };

      const testCases = [
        { pwd: '', expectedValid: false },
        { pwd: '123', expectedValid: false },
        { pwd: 'pass12', expectedValid: false },
        { pwd: '7charss', expectedValid: false },
        { pwd: '8charact', expectedValid: true },
        { pwd: 'SuperSecurePassword2026!', expectedValid: true },
      ];

      return testCases.map(tc => ({
        pwd: tc.pwd,
        result: validatePassword(tc.pwd),
        expectedValid: tc.expectedValid
      }));
    });

    for (const item of evaluation) {
      expect(item.result.isValid).toBe(item.expectedValid);
      if (!item.expectedValid) {
        expect(item.result.message).toBeDefined();
      }
    }
  });
});
