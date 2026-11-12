import { test, expect } from '@playwright/test';

test.describe('Token Template Integration & Doctor Select Popup Scrollbar', () => {

  test('80mm Thermal & Frontdesk Token Templates include Patient Age and Assigned Room Number', async ({ page }) => {
    // Navigate to the token preview page
    await page.goto('/token-preview', { waitUntil: 'domcontentloaded' });

    // 1. Verify Thermal Token Receipt root
    const thermalRoot = page.locator('#thermal-token-receipt-root');
    await expect(thermalRoot).toBeVisible({ timeout: 15000 });

    // 2. Doctor Consultation Token: Check Assigned Room Number & Patient Age
    await expect(thermalRoot).toContainText('Doctor Consultation Token');
    await expect(thermalRoot.locator('h2').first()).toHaveText('05');
    
    // Check Assigned Room Number "ROOM 2" in Proceed To box
    await expect(thermalRoot).toContainText('Proceed To');
    await expect(thermalRoot).toContainText('ROOM 2');
    
    // Check Patient Name & Patient Age in Thermal receipt
    await expect(thermalRoot).toContainText('Kamal Wickramasinghe (42y)');
    await expect(thermalRoot).toContainText('42 yrs');
    await expect(thermalRoot).toContainText('Dr. V.K.P.A. Mahesh Lakshman');

    // 3. Laboratory Queue Token: Check Assigned Room Number & Patient Age
    await expect(thermalRoot).toContainText('Laboratory Queue Token');
    await expect(thermalRoot.locator('h2').nth(1)).toHaveText('LA-01');
    await expect(thermalRoot).toContainText('LAB A');

    // 4. Verify Frontdesk TokenReceipt Template
    const frontdeskWrapper = page.locator('#frontdesk-token-receipt-wrapper');
    await expect(frontdeskWrapper).toBeVisible();

    // Check Token number
    await expect(frontdeskWrapper.locator('h2')).toHaveText('05');
    // Check Assigned Room Number
    await expect(frontdeskWrapper).toContainText('Proceed To');
    await expect(frontdeskWrapper).toContainText('ROOM 2');
    // Check Patient Name and Age
    await expect(frontdeskWrapper).toContainText('Kamal Wickramasinghe (42y)');
    await expect(frontdeskWrapper).toContainText('42 yrs');
    await expect(frontdeskWrapper).toContainText('Dr. V.K.P.A. Mahesh Lakshman');

    // Capture Proof Screenshot
    await page.screenshot({
      path: 'playwright-screenshots/token-templates-proof.png',
      fullPage: true,
    });
  });

  test('Doctor select popup displays token matrix with functional scrollbar', async ({ page }) => {
    // Set viewport
    await page.setViewportSize({ width: 1280, height: 800 });

    // Mock user login in localStorage
    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-test-jwt-token');
      localStorage.setItem('user', JSON.stringify({
        id: 'mock-receptionist-id',
        fullName: 'Frontdesk Officer',
        email: 'frontdesk@amaz.com',
        role: 'RECEPTIONIST',
        roleName: 'RECEPTIONIST'
      }));
    });

    // Mock auth refresh
    await page.route('**/api/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'mock-test-jwt-token',
          user: {
            id: 'mock-receptionist-id',
            fullName: 'Frontdesk Officer',
            email: 'frontdesk@amaz.com',
            role: 'RECEPTIONIST',
            roleName: 'RECEPTIONIST'
          }
        })
      });
    });

    // Mock doctors list with assigned room number
    await page.route('**/api/booking/doctors', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 'doc-001',
              fullName: 'Dr. Sunil Perera',
              specialty: 'General Physician',
              feeType: 'POST',
              roomNumber: 'ROOM 02',
              room: { roomNumber: 'ROOM 02' },
              consultationFee: 1500,
              isArrived: true,
              arrivedAt: new Date().toISOString()
            }
          ]
        })
      });
    });

    // Mock lab catalog
    await page.route('**/api/lab/catalog', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    // Mock extra services
    await page.route('**/api/extra-services', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    // Mock active doctors
    await page.route('**/api/reception/doctors/active', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'doc-001',
            fullName: 'Dr. Sunil Perera',
            specialty: 'General Physician',
            status: 'ARRIVED',
            roomNumber: 'ROOM 02',
            room: { roomNumber: 'ROOM 02' }
          }
        ])
      });
    });

    // Mock doctor calendar data
    await page.route('**/api/frontdesk/doctors/**/calendar**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          schedules: [
            {
              validFrom: '2026-01-01T00:00:00.000Z',
              validUntil: '2026-12-31T23:59:59.000Z',
              sessions: [
                { dayOfWeek: 0, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 1, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 2, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 3, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 4, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 5, isActive: true, tokenCapacity: 40 },
                { dayOfWeek: 6, isActive: true, tokenCapacity: 40 }
              ]
            }
          ],
          bookedAppointments: []
        })
      });
    });

    // Mock current shift
    await page.route('**/api/reception/shift/current', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'shift-mock-01',
          status: 'OPEN',
          openedBy: 'mock-receptionist-id'
        })
      });
    });

    // Mock availability with 40 tokens to guarantee overflow scrolling
    await page.route('**/api/booking/availability**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            available: true,
            activeSessionId: 'sess-01',
            sessions: [{ id: 'sess-01', sessionName: 'Morning Clinic', startTime: '08:00', endTime: '12:00', roomNumber: '02' }],
            bookedSlots: 2,
            totalSlots: 40,
            tokens: Array.from({ length: 40 }, (_, i) => ({
              tokenNumber: (i + 1).toString().padStart(2, '0'),
              status: i < 2 ? 'BOOKED' : 'AVAILABLE'
            }))
          }
        })
      });
    });

    // Go to Frontdesk Workspace
    await page.goto('/frontdesk/workspace', { waitUntil: 'domcontentloaded' });

    // 1. Open Doctor selection popup
    const selectDocTrigger = page.locator('[data-testid="tile-select-doctor-walkin"]');
    await expect(selectDocTrigger).toBeVisible({ timeout: 15000 });
    await selectDocTrigger.click();

    // 2. Select the doctor from the list
    const doctorItem = page.locator('button', { hasText: 'Dr. Sunil Perera' }).first();
    await expect(doctorItem).toBeVisible({ timeout: 10000 });
    await doctorItem.click();

    // 3. Confirm Schedule & Tokens section expands
    const scheduleHeader = page.locator('h3', { hasText: 'Schedule & Tokens' });
    await expect(scheduleHeader).toBeVisible({ timeout: 5000 });

    // 4. Select the session to render the token matrix
    const sessionBtn = page.locator('[data-testid="walkin-session-btn-sess-01"]');
    if (await sessionBtn.isVisible()) {
      await sessionBtn.click();
    }

    // 5. Verify the Token Matrix container exists and has scrollbar classes
    const tokenMatrix = page.locator('[data-testid="doctor-tokens-matrix"]');
    await expect(tokenMatrix).toBeVisible({ timeout: 5000 });
    await expect(tokenMatrix).toHaveClass(/overflow-y-auto/);
    await expect(tokenMatrix).toHaveClass(/scrollbar-thin/);

    // Wait for the 40 tokens to be populated from the availability API
    await expect(tokenMatrix.locator('button')).toHaveCount(40, { timeout: 10000 });

    // 6. Verify scrollability: scrollHeight > clientHeight
    const isScrollable = await tokenMatrix.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(isScrollable).toBe(true);

    // 7. Scroll down inside the token matrix container and assert scrolling works
    await tokenMatrix.evaluate((el) => { el.scrollTop = 100; });
    const scrollTop = await tokenMatrix.evaluate((el) => el.scrollTop);
    expect(scrollTop).toBeGreaterThan(0);

    // Capture Proof Screenshot of Doctor Select Popup with Scrollbar
    await page.screenshot({
      path: 'playwright-screenshots/doctor-select-token-matrix-scrollbar.png',
      fullPage: true,
    });
  });
});
