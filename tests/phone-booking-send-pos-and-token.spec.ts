import { test, expect } from '@playwright/test';

test.describe('Phone Booking Popup & Token Template Enhancement', () => {
  test('Send to POS button appears when booking selected, transfers to POS, and Token displays patient age & room number', async ({ page }) => {
    // 1. Mock Authentication
    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-test-jwt-token');
      localStorage.setItem('user', JSON.stringify({
        id: 'mock-frontdesk-user-1',
        fullName: 'Asitha Lakmal',
        email: 'reception@amaz.com',
        role: 'RECEPTIONIST',
        department: 'RECEPTION'
      }));
    });

    await page.route('**/api/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'mock-frontdesk-user-1',
            fullName: 'Asitha Lakmal',
            email: 'reception@amaz.com',
            role: 'RECEPTIONIST',
            department: 'RECEPTION'
          }
        })
      });
    });

    await page.route('**/api/reception/shift/current', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-shift-1',
          status: 'OPEN',
          cashierId: 'mock-frontdesk-user-1',
          startingCash: 5000
        })
      });
    });

    await page.route('**/api/pharmacy/medicines*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    const mockDoctor = {
      id: 'doc-001',
      fullName: 'V.K.P.A. Mahesh Lakshman',
      specialty: 'Cardiologist',
      consultationFee: 2500,
      feeType: 'UPFRONT',
      room: { roomNumber: 'ROOM 3' }
    };

    await page.route('**/api/reception/doctors/today', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([mockDoctor])
      });
    });

    await page.route('**/api/prescriptions/pending', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    const mockPhoneAppt = {
      id: 'phone-booking-991',
      bookingReference: 'AMAZ-PHONE-991',
      tokenNumber: '07',
      bookingType: 'PHONE',
      status: 'BOOKED',
      appointmentDate: new Date().toISOString(),
      patientName: 'Sunil Wickramasinghe',
      patientPhone: '0771234567',
      doctorId: 'doc-001',
      doctorName: 'Dr. V.K.P.A. Mahesh Lakshman',
      Patient: {
        id: 'pat-991',
        fullName: 'Sunil Wickramasinghe',
        phone: '0771234567',
        age: 48,
        ageFallback: 48
      },
      User: {
        id: 'doc-001',
        fullName: 'Dr. V.K.P.A. Mahesh Lakshman',
        consultationFee: 2500,
        feeType: 'UPFRONT',
        room: { roomNumber: 'ROOM 3' }
      },
      groupedTokens: [
        {
          id: 'phone-booking-991',
          tokenNumber: '07',
          department: 'CONSULTATION',
          doctorName: 'Dr. V.K.P.A. Mahesh Lakshman',
          doctorId: 'doc-001',
          roomNumber: 'ROOM 3',
          User: {
            fullName: 'Dr. V.K.P.A. Mahesh Lakshman',
            consultationFee: 2500,
            feeType: 'UPFRONT',
            room: { roomNumber: 'ROOM 3' }
          }
        }
      ]
    };

    await page.route('**/api/booking/appointments?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [mockPhoneAppt]
        })
      });
    });

    await page.route('**/api/barcode/*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          type: 'APPOINTMENT',
          data: {
            appointment: mockPhoneAppt,
            allAppointments: mockPhoneAppt.groupedTokens,
            rooms: { consultation: 'ROOM 3' },
            invoice: null
          }
        })
      });
    });

    // Mock appointment checkout API returning token with patient age and room number
    await page.route('**/api/reception/checkout-appointment', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            appointment: { ...mockPhoneAppt, status: 'WAITING', roomNumber: 'ROOM 3' },
            tokenNumber: '07',
            department: 'CONSULTATION',
            doctorName: 'Dr. V.K.P.A. Mahesh Lakshman',
            patientName: 'Sunil Wickramasinghe',
            patientAge: 48,
            roomNumber: 'ROOM 3',
            tokens: [
              {
                id: 'phone-booking-991',
                bookingReference: 'AMAZ-PHONE-991',
                tokenNumber: '07',
                department: 'CONSULTATION',
                doctorName: 'Dr. V.K.P.A. Mahesh Lakshman',
                patientName: 'Sunil Wickramasinghe',
                patientAge: 48,
                roomNumber: 'ROOM 3',
                appointmentDate: new Date().toISOString()
              }
            ],
            invoice: {
              id: 'inv-phone-991',
              totalAmount: 2500,
              lineItems: [
                {
                  description: 'Specialist Consultation - Dr. V.K.P.A. Mahesh Lakshman',
                  quantity: 1,
                  unitPrice: 2500,
                  total: 2500,
                  department: 'CONSULTATION'
                }
              ]
            }
          }
        })
      });
    });

    // 2. Open workspace
    await page.goto('http://localhost:3000/frontdesk/workspace');
    await page.waitForLoadState('domcontentloaded');

    // 3. Switch to Phone tab
    const phoneTab = page.locator('button[role="tab"]:has-text("Phone")');
    await expect(phoneTab).toBeVisible({ timeout: 10000 });
    await phoneTab.click();

    // 4. Open "View Phone Bookings" modal
    const viewBookingsBtn = page.locator('[data-testid="btn-view-phone-bookings"]');
    await expect(viewBookingsBtn).toBeVisible({ timeout: 10000 });
    await viewBookingsBtn.click();

    // 5. Verify modal opens
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    // 6. Select the booking card
    const bookingCard = page.locator(`[data-testid="booking-card-${mockPhoneAppt.id}"]`);
    await expect(bookingCard).toBeVisible({ timeout: 10000 });
    await bookingCard.click();

    // 7. Verify "Send to POS" button is now visible at TOP and BOTTOM
    const topSendBtn = page.locator('[data-testid="btn-top-send-to-pos"]');
    await expect(topSendBtn).toBeVisible({ timeout: 5000 });

    const bottomSendBtn = page.locator('[data-testid="btn-send-pos-phone-booking"]');
    await expect(bottomSendBtn).toBeVisible({ timeout: 5000 });
    await expect(bottomSendBtn).toBeEnabled();

    // Capture screenshot of Phone Bookings popup with Send to POS visible
    await page.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/phone_booking_popup_send_pos.png' });

    // 8. Click "Send to POS"
    await bottomSendBtn.click();

    // Verify modal closes
    await expect(dialog).not.toBeVisible({ timeout: 5000 });

    // 9. Verify POS Pane has loaded the appointment
    const posPane = page.locator('text=Phone Booking - Token 07').first();
    await expect(posPane).toBeVisible({ timeout: 10000 });

    // Click Checkout
    const checkoutBtn = page.getByRole('button', { name: /Checkout/i });
    await expect(checkoutBtn).toBeVisible();
    await checkoutBtn.click();

    // Select Cash and Complete Payment
    const cashBtn = page.getByRole('button', { name: /Cash/i }).first();
    await expect(cashBtn).toBeVisible();
    await cashBtn.click();

    const completeBtn = page.getByRole('button', { name: /Complete Payment/i });
    await expect(completeBtn).toBeVisible();
    await completeBtn.click();

    // 10. Verify Payment Successful modal opens and click Token print
    await expect(page.locator('text=Payment Successful!')).toBeVisible({ timeout: 10000 });

    // 11. Inspect the mounted Token Thermal Receipt DOM
    const thermalRoot = page.locator('#thermal-token-receipt-root');
    await expect(thermalRoot).toBeAttached({ timeout: 5000 });

    // Verify Room Number is rendered prominently
    await expect(thermalRoot).toContainText('ROOM 3');
    await expect(thermalRoot).toContainText('PROCEED TO');

    // Verify Patient Name and Patient Age (48y) are rendered
    await expect(thermalRoot).toContainText('Sunil Wickramasinghe (48y)');

    // Capture screenshot of the thermal receipt
    await thermalRoot.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/token_receipt_with_age_and_room.png' });
  });
});

