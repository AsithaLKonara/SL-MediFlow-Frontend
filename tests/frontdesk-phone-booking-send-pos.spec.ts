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
          },
          {
            id: 'doc-002',
            fullName: 'Dr. Silva',
            specialty: 'OPD',
            feeType: 'UPFRONT',
            consultationFee: 2500,
            room: { roomNumber: 'ROOM 02' }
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
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'lab-001', name: 'Test', price: 1800, sampleType: 'Blood', turnaroundTime: '2 hours' }
        ])
      });
    });
    await page.route('**/api/extra-services', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'svc-001', title: 'extra test', price: 1100 }
        ])
      });
    });
    await page.route('**/api/prescriptions/pending', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });
    await page.route('**/api/pharmacy/medicines**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 'med-001',
              name: 'Domperidone',
              brandName: 'Domperidone',
              retailPrice: 175,
              unit: 'TAB',
              stockBatches: [{ id: 'b-01', unitPrice: 175, currentQuantity: 100, quantity: 100 }]
            }
          ]
        })
      });
    });
    await page.route('**/api/pharmacy/sell', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, invoiceId: 'inv-pharm-01' })
      });
    });
    await page.route('**/api/reception/token', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            tokens: [{ id: 'tok-002', tokenNumber: '02', department: 'CONSULTATION', doctorName: 'Dr. Silva' }],
            invoice: {
              id: '0c3ebf9f-mock',
              totalAmount: 5400,
              lineItems: [
                { description: 'Consultation - Dr. Silva', quantity: 1, unitPrice: 2500, total: 2500, department: 'CONSULTATION' },
                { description: 'Lab Test: Test', quantity: 1, unitPrice: 1800, total: 1800, department: 'LAB' },
                { description: 'Extra Service: extra test', quantity: 1, unitPrice: 1100, total: 1100, department: 'EXTRA_SERVICE' }
              ]
            }
          }
        })
      });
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

    // Mock appointment checkout
    await page.route('**/api/reception/checkout-appointment', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            appointment: mockPhoneBookings[0],
            tokenNumber: '101',
            invoice: {
              id: 'inv-phone-001',
              totalAmount: 1500,
              lineItems: []
            }
          }
        })
      });
    });
  });

  test('Send to POS button appears at top and bottom of phone booking popup and loads checkout into POS', async ({ page }) => {
    // Navigate to frontdesk workspace
    await page.goto('/frontdesk/workspace', { waitUntil: 'domcontentloaded' });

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
    await page.goto('/frontdesk/workspace', { waitUntil: 'domcontentloaded' });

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

  test('Checkout modal does not request mandatory customer details and completes checkout cleanly', async ({ page }) => {
    await page.goto('/frontdesk/workspace', { waitUntil: 'domcontentloaded' });

    // 1. Switch to Booking tab, select booking, send to POS
    await page.locator('[data-testid="tab-booking"]').click();
    await page.locator('[data-testid="btn-view-phone-bookings"]').click();

    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });

    const bookingCard = page.locator('[data-testid="booking-card-phone-booking-001"]');
    await bookingCard.click();
    await page.locator('[data-testid="btn-send-pos-phone-booking"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 5000 });

    // 2. Open Checkout modal
    const checkoutBtn = page.locator('[data-testid="btn-open-pos-checkout"]');
    await expect(checkoutBtn).toBeVisible({ timeout: 10000 });
    await checkoutBtn.click();

    // 3. Verify Checkout modal is open and shows total amount
    const checkoutHeader = page.locator('h3:has-text("Checkout")');
    await expect(checkoutHeader).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=LKR 1500.00').first()).toBeVisible();

    // 4. Verify Customer/Patient Details section and inputs are removed from checkout modal
    await expect(page.locator('text=Patient Details *')).toHaveCount(0);
    await expect(page.locator('text=Required for checkout')).toHaveCount(0);
    await expect(page.locator('#pos-patient-name')).toHaveCount(0);
    await expect(page.locator('#pos-patient-phone')).toHaveCount(0);
    await expect(page.locator('#pos-patient-age')).toHaveCount(0);

    // 5. Select Cash payment
    const cashBtn = page.locator('[data-testid="btn-pay-cash"]');
    await expect(cashBtn).toBeVisible();
    await cashBtn.click();

    // 6. Complete Payment button is immediately enabled without customer details input
    const completePaymentBtn = page.locator('#btn-complete-payment');
    await expect(completePaymentBtn).toBeVisible();
    await expect(completePaymentBtn).toBeEnabled();
    await completePaymentBtn.click();

    // 7. Verify payment successfully completed without throwing validation errors
    await expect(page.locator('text=Payment completed successfully!')).toBeVisible({ timeout: 10000 });
  });

  test('POS Checkout with Medicine, Doctor Upfront Fee, Lab Test, and Extra Service correctly populates all items in printed bill receipt', async ({ page }) => {
    await page.goto('/frontdesk/workspace', { waitUntil: 'domcontentloaded' });

    // Wait for POSPane to fully mount and register event listeners
    await expect(page.locator('text=Cart is empty. Scan an item to begin.')).toBeVisible({ timeout: 10000 });

    // 1. Dispatch token with Doctor Consultation (Upfront), Lab Test, and Extra Service
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('frontdesk-rx-pos-event', {
          detail: {
            type: 'TOKEN_CHECKOUT',
            payload: {
              patientName: 'gihan viraj',
              patientPhone: '0771234567',
              patientAge: 28,
              ageFallback: 28,
              doctorId: 'doc-002',
              doctorName: 'Silva',
              doctorFee: 2500,
              isUpfront: true,
              tests: [{ id: 'lab-001', name: 'Test', price: 1800 }],
              testIds: ['lab-001'],
              services: [{ id: 'svc-001', name: 'extra test', price: 1100 }],
              serviceIds: ['svc-001'],
              expectedTotal: 5400
            }
          }
        })
      );
    });

    // 2. Verify all 3 token items are visible in the POS cart
    await expect(page.locator('text=Consultation - Dr. Silva').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Test').first()).toBeVisible();
    await expect(page.locator('text=extra test').first()).toBeVisible();
    await expect(page.locator('text=Remove Token from POS')).toBeVisible();

    // 3. Add Medicine (Domperidone) to cart via search
    const searchInput = page.locator('input[placeholder*="Scan barcode or search medicine..."]');
    await searchInput.fill('Domperidone');
    const medBtn = page.locator('button:has-text("Domperidone")').first();
    await expect(medBtn).toBeVisible({ timeout: 5000 });
    await medBtn.click();

    // Set Domperidone quantity to 2
    const qtyInput = page.locator('#qty-input-med-001');
    await expect(qtyInput).toBeVisible({ timeout: 5000 });
    await qtyInput.fill('2');
    await qtyInput.dispatchEvent('change');

    // 4. Open Checkout modal
    const checkoutBtn = page.locator('[data-testid="btn-open-pos-checkout"]');
    await expect(checkoutBtn).toBeVisible({ timeout: 10000 });
    await checkoutBtn.click();

    // 5. Verify Checkout modal displays total of 5750.00
    const checkoutHeader = page.locator('h3:has-text("Checkout")');
    await expect(checkoutHeader).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=LKR 5750.00').first()).toBeVisible();

    // 6. Select Cash payment
    const cashBtn = page.locator('[data-testid="btn-pay-cash"]');
    await expect(cashBtn).toBeVisible();
    await cashBtn.click();

    // 7. Complete Payment
    const completePaymentBtn = page.locator('#btn-complete-payment');
    await expect(completePaymentBtn).toBeVisible();
    await expect(completePaymentBtn).toBeEnabled();
    await completePaymentBtn.click();

    // 8. Verify payment success
    await expect(page.locator('text=Payment completed successfully!')).toBeVisible({ timeout: 10000 });

    // 9. Verify that the rendered bill receipt includes ALL items: Domperidone, Consultation, Lab Test, Extra Service
    const billReceipt = page.locator('#dot-matrix-bill-receipt');
    await expect(billReceipt).toBeAttached();

    const receiptText = await billReceipt.innerText();
    expect(receiptText).toContain('Domperidone');
    expect(receiptText).toContain('Consultation - Dr. Silva');
    expect(receiptText).toContain('Test');
    expect(receiptText).toContain('extra test');
    expect(receiptText).toContain('5750.00');
  });

});
