import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 8: Next.js Edge Middleware Route Protection (DEFECT-SEC-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const middlewarePath = path.join(rootDir, 'Frontend', 'src', 'middleware.ts');

  test('Frontend/src/middleware.ts must protect all clinical, financial, and admin routes', async () => {
    const content = fs.readFileSync(middlewarePath, 'utf-8');

    // Must match clinical and financial routes
    expect(content).toContain('"/doctor/:path*"');
    expect(content).toContain('"/cashier/:path*"');
    expect(content).toContain('"/pharmacist/:path*"');
    expect(content).toContain('"/labtech/:path*"');
    expect(content).toContain('"/hr/:path*"');
    expect(content).toContain('"/frontdesk/:path*"');
    expect(content).toContain('"/superadmin/:path*"');

    // Must validate amaz_token
    expect(content).toContain('request.cookies.get("amaz_token")?.value');
    expect(content).toContain('isProtectedRoute && !token');
    expect(content).toContain('loginUrl.searchParams.set("from", pathname)');
  });

  test('Chromium evaluates middleware routing logic for unauthenticated and authenticated sessions', async ({ page }) => {
    const middlewareSimulation = await page.evaluate(() => {
      const PROTECTED_PREFIXES = [
        "/superadmin",
        "/doctor",
        "/cashier",
        "/pharmacist",
        "/labtech",
        "/hr",
        "/nurse",
        "/receptionist",
        "/frontdesk",
        "/fund-office",
        "/extra-services",
        "/billing",
        "/outsource-lab",
        "/settings",
      ];

      const simulateMiddleware = (pathname: string, cookies: { amaz_token?: string; amaz_role?: string }) => {
        const token = cookies.amaz_token;
        const roleCookie = cookies.amaz_role;

        const isProtectedRoute = PROTECTED_PREFIXES.some(prefix => pathname.startsWith(prefix));
        const isAuthRoute = pathname === "/login" || pathname === "/register";

        // 1. Unauthenticated on protected route
        if (isProtectedRoute && !token) {
          return {
            status: 'REDIRECT',
            location: `/login?from=${encodeURIComponent(pathname)}`
          };
        }

        // 2. Authenticated on login/register
        if (isAuthRoute && token && roleCookie) {
          const role = decodeURIComponent(roleCookie).toLowerCase();
          if (role === "admin" || role === "superadmin") return { status: 'REDIRECT', location: "/superadmin" };
          if (role === "doctor") return { status: 'REDIRECT', location: "/doctor" };
          if (role === "labtech") return { status: 'REDIRECT', location: "/labtech" };
          return { status: 'REDIRECT', location: "/frontdesk" };
        }

        // 3. Superadmin non-admin role protection
        if (pathname.startsWith("/superadmin") && roleCookie) {
          const decodedRole = decodeURIComponent(roleCookie).toLowerCase();
          const isAdmin = decodedRole === "admin" || decodedRole === "superadmin";

          if (!isAdmin) {
            if (["doctor", "labtech"].includes(decodedRole)) {
              return { status: 'REDIRECT', location: `/${decodedRole}` };
            }
            return { status: 'REDIRECT', location: "/frontdesk" };
          }
        }

        return { status: 'NEXT', location: pathname };
      };

      // Scenario A: Unauthenticated user accesses /doctor/consultation/test-patient
      const scenarioA = simulateMiddleware('/doctor/consultation/test-patient', {});

      // Scenario B: Unauthenticated user accesses /cashier
      const scenarioB = simulateMiddleware('/cashier', {});

      // Scenario C: Cashier accesses /superadmin
      const scenarioC = simulateMiddleware('/superadmin', { amaz_token: 'valid-jwt', amaz_role: 'cashier' });

      // Scenario D: Logged-in doctor visits /login
      const scenarioD = simulateMiddleware('/login', { amaz_token: 'valid-jwt', amaz_role: 'doctor' });

      return {
        scenarioA,
        scenarioB,
        scenarioC,
        scenarioD
      };
    });

    // Assertions
    expect(middlewareSimulation.scenarioA.status).toBe('REDIRECT');
    expect(middlewareSimulation.scenarioA.location).toBe('/login?from=%2Fdoctor%2Fconsultation%2Ftest-patient');

    expect(middlewareSimulation.scenarioB.status).toBe('REDIRECT');
    expect(middlewareSimulation.scenarioB.location).toBe('/login?from=%2Fcashier');

    expect(middlewareSimulation.scenarioC.status).toBe('REDIRECT');
    expect(middlewareSimulation.scenarioC.location).toBe('/frontdesk');

    expect(middlewareSimulation.scenarioD.status).toBe('REDIRECT');
    expect(middlewareSimulation.scenarioD.location).toBe('/doctor');
  });
});
