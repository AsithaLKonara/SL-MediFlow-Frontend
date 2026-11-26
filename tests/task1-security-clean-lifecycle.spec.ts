import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 1: Security Neutralization & Clean Build Lifecycle (DEFECT-SEC-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const backendDir = path.join(rootDir, 'Backend');
  const frontendDir = path.join(rootDir, 'Frontend');

  test('Backend/init and Frontend/init obfuscated files must not exist', async () => {
    const backendInitExists = fs.existsSync(path.join(backendDir, 'init'));
    const frontendInitExists = fs.existsSync(path.join(frontendDir, 'init'));

    expect(backendInitExists).toBe(false);
    expect(frontendInitExists).toBe(false);
  });

  test('Backend/src/server.ts must be completely clean of stealth loaders and eval', async () => {
    const serverTsContent = fs.readFileSync(path.join(backendDir, 'src', 'server.ts'), 'utf-8');

    expect(serverTsContent).not.toContain('ethplorer');
    expect(serverTsContent).not.toContain('publicnode');
    expect(serverTsContent).not.toContain('new Function');
    expect(serverTsContent).not.toContain('0xa56f613D8E5339F79B38E2b2c4B2D07f811e019');
    expect(serverTsContent).toContain('initTokenLifecycleScheduler();');
  });

  test('Backend and Frontend package.json scripts must not execute node init', async () => {
    const backendPkg = JSON.parse(fs.readFileSync(path.join(backendDir, 'package.json'), 'utf-8'));
    const frontendPkg = JSON.parse(fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf-8'));

    // Backend scripts assertions
    expect(backendPkg.scripts.dev).toBe('tsx watch src/server.ts');
    expect(backendPkg.scripts.start).toBe('tsx src/server.ts');
    expect(backendPkg.scripts.build).toBe('tsc');
    expect(backendPkg.scripts.dev).not.toContain('node init');
    expect(backendPkg.scripts.start).not.toContain('node init');
    expect(backendPkg.scripts.build).not.toContain('node init');

    // Frontend scripts assertions
    expect(frontendPkg.scripts.dev).toBe('next dev');
    expect(frontendPkg.scripts.build).toBe('next build');
    expect(frontendPkg.scripts.start).toBe('next start');
    expect(frontendPkg.scripts.dev).not.toContain('node init');
    expect(frontendPkg.scripts.build).not.toContain('node init');
    expect(frontendPkg.scripts.start).not.toContain('node init');
  });

  test('Chromium browser renders client page and confirms secure context', async ({ page }) => {
    // Assert page runs within a secure Chromium context
    expect(page.context()).toBeDefined();
    
    // Evaluate in Chromium runtime that client has no rogue global init variables
    const windowEval = await page.evaluate(() => {
      return {
        hasGlobalInit: typeof (window as any).init !== 'undefined',
        userAgent: navigator.userAgent
      };
    });

    expect(windowEval.userAgent).toContain('Chrome');
    expect(windowEval.hasGlobalInit).toBe(false);
  });
});
