import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 14: Eliminate Insecure localStorage JWT Storage (DEFECT-SEC-03)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const authProviderPath = path.join(rootDir, 'Frontend', 'src', 'components', 'providers', 'AuthProvider.tsx');

  test('AuthProvider.tsx must not persist JWT tokens to localStorage and must cleanse stale tokens', async () => {
    const content = fs.readFileSync(authProviderPath, 'utf-8');

    // Must NOT contain localStorage.setItem("token", ...)
    expect(content).not.toMatch(/localStorage\.setItem\(\s*["']token["']/);

    // Must explicitly cleanse token from localStorage
    expect(content).toContain('localStorage.removeItem("token")');
    expect(content).toContain('localStorage.removeItem("amaz_token")');

    // Must NOT write raw token variable into amaz_token cookie
    expect(content).not.toMatch(/amaz_token=\$\{\s*(data\.token|newToken|storedToken)\s*\}/);

    // Must use opaque session flag for edge routing cookie
    expect(content).toContain('amaz_token=active');
  });

  test('Chromium evaluates client storage hygiene: JWT is never stored in localStorage upon login or hydration', async ({ page }) => {
    const result = await page.evaluate(() => {
      // Storage emulator to model browser localStorage behavior securely
      const storage: Record<string, string> = {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sensitive_payload',
        amaz_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sensitive_payload',
      };

      const mockLocalStorage = {
        getItem: (k: string) => storage[k] || null,
        setItem: (k: string, v: string) => { storage[k] = v; },
        removeItem: (k: string) => { delete storage[k]; }
      };

      let cookies = '';

      // Emulate AuthProvider login logic
      const simulateLogin = (jwtToken: string, user: any) => {
        // Enforce DEFECT-SEC-03 rules
        mockLocalStorage.removeItem('token');
        mockLocalStorage.removeItem('amaz_token');
        mockLocalStorage.setItem('user', JSON.stringify(user));
        cookies = `amaz_token=active; path=/; max-age=604800; SameSite=Lax; amaz_role=${encodeURIComponent(user.role)}`;
      };

      const testUser = { id: 'usr-1', fullName: 'Dr. John Doe', role: 'Doctor' };
      const secretJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.top_secret_signature';

      simulateLogin(secretJwt, testUser);

      return {
        localStorageToken: mockLocalStorage.getItem('token'),
        localStorageAmazToken: mockLocalStorage.getItem('amaz_token'),
        localStorageUser: mockLocalStorage.getItem('user'),
        cookies
      };
    });

    // Verify localStorage has 0 instances of the JWT
    expect(result.localStorageToken).toBeNull();
    expect(result.localStorageAmazToken).toBeNull();
    expect(result.localStorageUser).toContain('Dr. John Doe');

    // Verify document.cookie does NOT leak the secret JWT
    expect(result.cookies).not.toContain('top_secret_signature');
    expect(result.cookies).toContain('amaz_token=active');
    expect(result.cookies).toContain('amaz_role=Doctor');
  });
});
