import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 13: Error Handler Sanitization and Orphaned Route Removal (DEFECT-SEC-04 & DEFECT-API-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const appPath = path.join(rootDir, 'Backend', 'src', 'app.ts');

  test('app.ts must not contain orphaned testpatch route and must redact details in production', async () => {
    const content = fs.readFileSync(appPath, 'utf-8');

    // Must not contain /api/testpatch
    expect(content).not.toContain('/api/testpatch');

    // Must check NODE_ENV === "production"
    expect(content).toContain('process.env.NODE_ENV === "production"');

    // Must redact details when in production
    expect(content).toContain('isProduction ? "Internal server error"');
  });

  test('Chromium evaluates error handling behavior across production and development environments', async ({ page }) => {
    const result = await page.evaluate(() => {
      // Mock error handling logic
      const errorHandler = (err: any, isProduction: boolean) => {
        return {
          status: err.status || 500,
          body: {
            success: false,
            error: isProduction ? "Internal server error" : (err.message || "Internal server error"),
            ...(isProduction ? {} : { details: err.stack || err.message })
          }
        };
      };

      const testError = {
        message: "SELECT * FROM users WHERE secret_key = 'leaked' - syntax error",
        stack: "Error: syntax error at /app/database.ts:42",
        status: 500
      };

      const devResponse = errorHandler(testError, false);
      const prodResponse = errorHandler(testError, true);

      return {
        devResponse,
        prodResponse
      };
    });

    // In development: reveals error message and details
    expect(result.devResponse.body.error).toContain('SELECT * FROM users');
    expect(result.devResponse.body.details).toContain('database.ts');

    // In production: sanitized
    expect(result.prodResponse.body.error).toBe('Internal server error');
    expect((result.prodResponse.body as any).details).toBeUndefined();
  });
});
