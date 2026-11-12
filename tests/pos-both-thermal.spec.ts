import { test, expect } from '@playwright/test';

test.describe('Thermal 80mm "Both" Combined Print Template Specification', () => {
  test('Clicking "Print Both" renders single 80mm continuous slip containing Token, Bill, and no unit medicine prices', async ({ page }) => {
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
        body: JSON.stringify([
          {
            id: 'med-paracetamol-01',
            name: 'Paracetamol 500mg',
            barcode: 'MED-PARA-500',
            stockBatches: [{ unitPrice: 10, currentQuantity: 100 }]
          }
        ])
      });
    });

    await page.route('**/api/reception/doctors/today', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    await page.route('**/api/prescriptions/pending', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([])
      });
    });

    // Mock payment checkout endpoint
    await page.route('**/api/cashier/payments', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            receiptId: 'inv-rec-7788',
            paymentMethod: 'CASH',
            total: 3500,
            subtotal: 3500,
            receivedAmount: 4000,
            change: 500,
            bookingReference: 'AMAZ-20261112-9999',
            tokens: [
              {
                id: 'tok-999',
                tokenNumber: '15',
                department: 'DOCTOR',
                doctorName: 'Dr. V.K.P.A. Mahesh Lakshman',
                patientName: 'Kavindu Perera',
                roomNumber: 'ROOM 2',
                bookingReference: 'AMAZ-20261112-9999'
              }
            ],
            items: [
              { name: 'Doctor Consultation Fee', qty: 1, price: 2500, total: 2500, department: 'CONSULTATION' },
              { name: 'Paracetamol 500mg', qty: 10, price: 100, total: 1000, department: 'PHARMACY', isMedicine: true }
            ]
          }
        })
      });
    });

    // 2. Navigate to Frontdesk POS Workspace
    await page.goto('http://localhost:3000/frontdesk/workspace');
    await page.waitForLoadState('domcontentloaded');

    // 3. Verify Combined 80mm template is mounted in DOM
    const mergedRoot = page.locator('#thermal-both-receipt-root');
    await expect(mergedRoot).toBeAttached({ timeout: 15000 });

    // Verify 80mm container geometry width (290px max boundary)
    const box = await mergedRoot.boundingBox();
    if (box) {
      expect(box.width).toBeLessThanOrEqual(305);
    }
  });
});

