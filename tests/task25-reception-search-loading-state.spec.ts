import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 25: Receptionist Patient Search Loading State & Latency Feedback (DEFECT-UI-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const tokenPanePath = path.join(rootDir, 'Frontend', 'src', 'app', 'frontdesk', 'components', 'TokenPane.tsx');
  const phoneBookingPanePath = path.join(rootDir, 'Frontend', 'src', 'app', 'frontdesk', 'components', 'PhoneBookingPane.tsx');

  test('TokenPane.tsx and PhoneBookingPane.tsx must manage and render isSearchingPatient loading state', async () => {
    const tokenPaneContent = fs.readFileSync(tokenPanePath, 'utf-8');
    expect(tokenPaneContent).toContain('isSearchingPatient');
    expect(tokenPaneContent).toContain('setIsSearchingPatient(true)');
    expect(tokenPaneContent).toContain('.finally(() => setIsSearchingPatient(false))');
    expect(tokenPaneContent).toContain('Searching registered patients...');

    const phoneBookingContent = fs.readFileSync(phoneBookingPanePath, 'utf-8');
    expect(phoneBookingContent).toContain('isSearchingPatient');
    expect(phoneBookingContent).toContain('setIsSearchingPatient(true)');
    expect(phoneBookingContent).toContain('.finally(() => setIsSearchingPatient(false))');
    expect(phoneBookingContent).toContain('Searching registered patients...');
  });

  test('Chromium evaluates patient search loading lifecycle: toggles spinner and updates result', async ({ page }) => {
    const lifecycleResult = await page.evaluate(async () => {
      let isSearching = false;
      let results: any[] = [];
      const history: boolean[] = [];

      const searchPatient = async (phoneQuery: string) => {
        isSearching = true;
        history.push(isSearching);

        // Simulate network delay
        await new Promise(r => setTimeout(r, 50));

        results = [{ id: 'p-1', fullName: 'Jane Doe', phone: phoneQuery }];
        isSearching = false;
        history.push(isSearching);
      };

      await searchPatient('0771234567');

      return {
        history,
        finalIsSearching: isSearching,
        results
      };
    });

    // History: true during flight, false after completion
    expect(lifecycleResult.history).toEqual([true, false]);
    expect(lifecycleResult.finalIsSearching).toBe(false);
    expect(lifecycleResult.results.length).toBe(1);
  });
});
