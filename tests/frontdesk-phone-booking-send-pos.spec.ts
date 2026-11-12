import { test, expect } from '@playwright/test';

test.describe('Frontdesk Phone Booking - Send to POS Button & Checkout Flow', () => {

  test.beforeEach(async ({ page }) => {
    // Mock user login in localStorage
    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-test-jwt-token');
      localStorage.setItem('user', JSON.stringify({
        id: 'mock-receptionist-id',
        fullName: 'Receptionist Frontdesk',
        email: 'reception@amaz.com',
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
          user: {
            id: 'mock-receptionist-id',
            fullName: 'Receptionist Frontdesk',
            email: 'reception@amaz.com',
            role: 'RECEPTIONIST',
            roleName: 'RECEPTIONIST'
          }
        })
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
            specialty: 'General Medicine',
            status: 'ARRIVED',
            feeType: 'UPFRONT',
            consultationFee: 1500,
            room: { roomNumber: 'ROOM 01' }
          }
        ])
      });
    });

    // Mock doctors list
    await page.route('**/api/booking/doctors', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'doc-001',
            fullName: 'Dr. Sunil Perera',
            specialty: 'General Medicine',
            feeType: 'UPFRONT',
            consultationFee: 1500,
            room: { roomNumber: 'ROOM 01' }
          }
        ])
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

    // Mock lab catalog & extra services
    await page.route('**/api/lab/catalog', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/extra-services', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/prescriptions/pending', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });

    // Mock phone bookings list
    const mockPhoneBookings = [
      {
        id: 'phone-booking-001',
        tokenNumber: '101',
        bookingReference: 'REF-PHONE-101',
        bookingType: 'PHONE',
        status: 'PENDING',
        department: 'CONSULTATION',
        appointmentDate: new Date().toISOString(),
        doctorId: 'doc-001',
        patientName: 'Kamal Silva',
        patientPhone: '0771234567',
        User: {
          id: 'doc-001',
          fullName: 'Dr. Sunil Perera',
          feeType: 'UPFRONT',
          consultationFee: 1500
        },
        Patient: {
          id: 'patient-001',
          fullName: 'Kamal Silva',
          phone: '0771234567',
          age: 45
        }
      }
    ];

    await page.route('**/api/booking/appointments?**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: mockPhoneBookings
        })
      });
    });

    // Mock barcode lookup for phone booking checkout
    await page.route('**/api/barcode/phone-booking-001', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'APPOINTMENT',
          data: {
            appointment: mockPhoneBookings[0],
            allAppointments: [mockPhoneBookings[0]],
            invoice: null
          }
        })
      });
    });
  });

  test('Send to POS button appears at top and bottom of phone booking popup and loads checkout into POS', async ({ page }) => {
    // Navigate to frontdesk workspace
    await page.goto('/frontdesk/workspace');
    await page.waitForLoadState('networkidle');

    // 1. Switch to the Booking tab
    const bookingTab = page.locator('[data-testid="tab-booking"]');
    await expect(bookingTab).toBeVisible({ timeout: 10000 });
    await bookingTab.click();

    // 2. Click "View Phone Bookings" button to open popup
    const viewBookingsBtn = page.locator('[data-testid="btn-view-phone-bookings"]');
    await expect(viewBookingsBtn).toBeVisible({ timeout: 10000 });
    await viewBookingsBtn.click();

    // 3. Verify Phone Bookings popup / dialog is open
    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await expect(dialog).toContainText('Phone Bookings');

    // 4. Verify the booking card is listed
    const bookingCard = page.locator('[data-testid="booking-card-phone-booking-001"]');
    await expect(bookingCard).toBeVisible({ timeout: 10000 });
    await expect(bookingCard).toContainText('Kamal Silva');
    await expect(bookingCard).toContainText('Token #101');

    // 5. Verify the Send to POS button exists directly on the booking card
    const cardSendPosBtn = page.locator('[data-testid="btn-send-pos-card-phone-booking-001"]');
    await expect(cardSendPosBtn).toBeVisible();
    await expect(cardSendPosBtn).toContainText('Send to POS');

    // 6. Verify sticky bottom Send to POS button is present
    const bottomSendPosBtn = page.locator('[data-testid="btn-send-pos-phone-booking"]');
    await expect(bottomSendPosBtn).toBeVisible();
    await expect(bottomSendPosBtn).toContainText('Send to POS');

    // 7. Select the booking by clicking the card
    await bookingCard.click();

    // 8. Verify the Top Action Bar appears at the top of the popup
    const topActionBar = page.locator('[data-testid="phone-booking-top-action-bar"]');
    await expect(topActionBar).toBeVisible({ timeout: 5000 });
    await expect(topActionBar).toContainText('#101');
    await expect(topActionBar).toContainText('Kamal Silva');

    const topSendPosBtn = page.locator('[data-testid="btn-send-pos-top"]');
    await expect(topSendPosBtn).toBeVisible();
    await expect(topSendPosBtn).toContainText('Send to POS');

    // 9. Click Send to POS (using the top action button to verify feature)
    await topSendPosBtn.click();

    // 10. Verify Phone Bookings popup is closed
    await expect(dialog).not.toBeVisible({ timeout: 5000 });

    // 11. Verify POS panel on the left loads the appointment details
    await expect(page.locator('text=Remove Appointment from POS')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Patient: Kamal Silva').first()).toBeVisible();

    // Verify consultation fee is shown in POS checkout (LKR 1500.00)
    await expect(page.locator('text=LKR 1500.00').first()).toBeVisible();
    await expect(page.locator('text=Dr. Sunil Perera').first()).toBeVisible();
  });

  test('Send to POS button at sticky bottom also successfully loads appointment into POS', async ({ page }) => {
    await page.goto('/frontdesk/workspace');
    await page.waitForLoadState('networkidle');

    // 1. Switch to Booking tab and open popup
    await page.locator('[data-testid="tab-booking"]').click();
    await page.locator('[data-testid="btn-view-phone-bookings"]').click();

    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    // 2. Select booking card
    const bookingCard = page.locator('[data-testid="booking-card-phone-booking-001"]');
    await bookingCard.click();

    // 3. Click the bottom sticky Send to POS button
    const bottomSendPosBtn = page.locator('[data-testid="btn-send-pos-phone-booking"]');
    await expect(bottomSendPosBtn).toBeVisible();
    await expect(bottomSendPosBtn).toBeEnabled();
    await bottomSendPosBtn.click();

    // 4. Verify popup closed and POS loaded
    await expect(dialog).not.toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Remove Appointment from POS')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Patient: Kamal Silva').first()).toBeVisible();
    await expect(page.locator('text=Dr. Sunil Perera').first()).toBeVisible();
  });

});
