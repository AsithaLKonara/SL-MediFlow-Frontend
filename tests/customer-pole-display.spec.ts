import { test, expect } from '@playwright/test';

async function setupFrontdeskSettingsPage(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'mock-test-jwt-token');
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: 'mock-frontdesk-user-1',
        fullName: 'Asitha Lakmal',
        email: 'reception@amaz.com',
        role: 'RECEPTIONIST',
        department: 'RECEPTION',
      })
    );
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
          department: 'RECEPTION',
        },
      }),
    });
  });

  await page.route('**/api/users/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        fullName: 'Asitha Lakmal',
        email: 'reception@amaz.com',
        specialty: 'Reception Frontdesk',
        roomNumber: 'Reception Counter 1',
      }),
    });
  });

  await page.goto('http://localhost:3000/frontdesk/settings', {
    waitUntil: 'domcontentloaded',
  });

  const hardwareTab = page
    .locator('button:has-text("Hardware & Printers"), [role="tab"]:has-text("Hardware")')
    .first();
  await expect(hardwareTab).toBeVisible({ timeout: 10000 });
  await hardwareTab.click();

  await expect(page.locator('#card-customer-pole-display')).toBeVisible({ timeout: 10000 });
}

test.describe('Customer Display & Pole Display Suite on Frontdesk Settings', () => {
  test('Output modes, protocol auto-baud alignment, custom greetings, and localStorage persistence work cleanly', async ({
    page,
  }) => {
    await setupFrontdeskSettingsPage(page);

    // 1. Mode switching toggles sub-sections properly
    await page.locator('#btn-pole-mode-DUAL_SCREEN').click();
    await expect(page.locator('#select-pole-port')).toBeHidden();
    await expect(page.locator('#btn-launch-customer-display')).toBeVisible();

    await page.locator('#btn-pole-mode-DISABLED').click();
    await expect(page.locator('#select-pole-port')).toBeHidden();
    await expect(page.locator('#btn-launch-customer-display')).toBeHidden();

    await page.locator('#btn-pole-mode-VFD_2X20').click();
    await expect(page.locator('#select-pole-port')).toBeVisible();
    await expect(page.locator('#btn-launch-customer-display')).toBeHidden();

    await page.locator('#btn-pole-mode-BOTH').click();
    await expect(page.locator('#select-pole-port')).toBeVisible();
    await expect(page.locator('#btn-launch-customer-display')).toBeVisible();

    // 2. Switching to PRICE_DISPLAY aligns baud rate to 2400 and shows helper banner
    await page.locator('#select-pole-protocol').selectOption('PRICE_DISPLAY');
    await expect(page.locator('#select-pole-baud')).toHaveValue('2400');

    await page.locator('#select-pole-baud').selectOption('9600');
    await expect(page.locator('#btn-set-2400-baud')).toBeVisible();
    await page.locator('#btn-set-2400-baud').click();
    await expect(page.locator('#select-pole-baud')).toHaveValue('2400');

    // 3. Configure custom CD5220 store name, greeting & auto-revert timeout
    await page.locator('#select-pole-protocol').selectOption('CD5220');
    await page.locator('#select-pole-baud').selectOption('9600');
    await page.locator('#input-pole-store-name').fill('AMAZ PHARMACY');
    await page.locator('#input-pole-welcome-msg').fill('THANK YOU');
    await page.locator('#input-pole-timeout').fill('10');

    const storedJson = await page.evaluate(() =>
      localStorage.getItem('amaz_pos_pole_display_config')
    );
    expect(storedJson).toBeTruthy();
    const parsed = JSON.parse(storedJson!);
    expect(parsed.mode).toBe('BOTH');
    expect(parsed.protocol).toBe('CD5220');
    expect(parsed.baudRate).toBe(9600);
    expect(parsed.storeName).toBe('AMAZ PHARMACY');
    expect(parsed.welcomeMessage).toBe('THANK YOU');
    expect(parsed.changeDisplayTimeoutSeconds).toBe(10);

    // 4. Reload and verify persisted state hydrates cleanly
    await page.reload({ waitUntil: 'domcontentloaded' });
    const hardwareTabAfter = page
      .locator('button:has-text("Hardware & Printers"), [role="tab"]:has-text("Hardware")')
      .first();
    await expect(hardwareTabAfter).toBeVisible({ timeout: 10000 });
    await hardwareTabAfter.click();

    await expect(page.locator('#input-pole-store-name')).toHaveValue('AMAZ PHARMACY');
    await expect(page.locator('#input-pole-welcome-msg')).toHaveValue('THANK YOU');
    await expect(page.locator('#input-pole-timeout')).toHaveValue('10');
    await expect(page.locator('#select-pole-protocol')).toHaveValue('CD5220');
  });

  test('Dispatches compliant binary frames across CD5220, ESCPOS, UTC, AEDEX, and PRICE_DISPLAY to bridge /pole-display', async ({
    page,
  }) => {
    const capturedRequests: Array<{
      port: string;
      baudRate: number;
      protocol: string;
      line1?: string;
      line2?: string;
      data: string;
    }> = [];

    await page.route('http://127.0.0.1:18181/serial/ports', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ports: ['COM1', 'COM3', 'COM7'] }),
      });
    });

    await page.route('http://127.0.0.1:18181/pole-display', async (route) => {
      const payload = route.request().postDataJSON();
      capturedRequests.push(payload);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    await setupFrontdeskSettingsPage(page);

    // Refresh COM ports from mocked bridge and pick COM7
    await page.locator('#btn-refresh-serial-ports').click();
    await expect(page.locator('#select-pole-port option[value="COM7"]')).toHaveCount(1);
    await page.locator('#select-pole-port').selectOption('COM7');

    // A. CD5220 Diagnostic Test Frame
    await page.locator('#select-pole-protocol').selectOption('CD5220');
    await page.locator('#select-pole-baud').selectOption('9600');
    await page.locator('#btn-pole-test-frame').click();
    await expect(page.locator('#pole-display-feedback')).toContainText('Test frame dispatched');

    const cdReq = capturedRequests[capturedRequests.length - 1];
    expect(cdReq.port).toBe('COM7');
    expect(cdReq.baudRate).toBe(9600);
    expect(cdReq.protocol).toBe('CD5220');
    const cdBuf = Buffer.from(cdReq.data, 'base64');
    expect(Array.from(cdBuf.subarray(0, 6))).toEqual([0x1b, 0x40, 0x0c, 0x1b, 0x51, 0x41]);
    expect(cdBuf.subarray(6, 26).toString('ascii').trim()).toBe('AMAZ HOSPITAL');
    expect(cdBuf[26]).toBe(0x0d);
    expect(Array.from(cdBuf.subarray(27, 30))).toEqual([0x1b, 0x51, 0x42]);
    expect(cdBuf.subarray(30, 50).toString('ascii').trim()).toBe('DISPLAY TEST OK');
    expect(cdBuf[50]).toBe(0x0d);

    // B. ESCPOS Item Scan
    await page.locator('#select-pole-protocol').selectOption('ESCPOS');
    await page.locator('#btn-pole-preset-item').click();
    const escBuf = Buffer.from(capturedRequests[capturedRequests.length - 1].data, 'base64');
    expect(Array.from(escBuf.subarray(0, 7))).toEqual([0x1b, 0x40, 0x0c, 0x1f, 0x24, 0x01, 0x01]);
    expect(escBuf.subarray(7, 27).toString('ascii')).toBe('OPD Consultat 750.00');
    expect(Array.from(escBuf.subarray(27, 31))).toEqual([0x1f, 0x24, 0x01, 0x02]);
    expect(escBuf.subarray(31, 51).toString('ascii')).toBe('QTY:2       SUB:1500');

    // C. UTC Payment Total
    await page.locator('#select-pole-protocol').selectOption('UTC');
    await page.locator('#btn-pole-preset-payment').click();
    const utcBuf = Buffer.from(capturedRequests[capturedRequests.length - 1].data, 'base64');
    expect(Array.from(utcBuf.subarray(0, 2))).toEqual([0x0c, 0x0b]);
    expect(utcBuf.subarray(2, 22).toString('ascii')).toBe('SUBTOTAL:   Rs.2,450');
    expect(Array.from(utcBuf.subarray(22, 24))).toEqual([0x1f, 0x42]);
    expect(utcBuf.subarray(24, 44).toString('ascii')).toBe('TOTAL DUE:  Rs.2,200');

    // D. AEDEX Change Due
    await page.locator('#select-pole-protocol').selectOption('AEDEX');
    await page.locator('#btn-pole-preset-completed').click();
    const aedexBuf = Buffer.from(capturedRequests[capturedRequests.length - 1].data, 'base64');
    expect(Array.from(aedexBuf.subarray(0, 3))).toEqual([0x21, 0x23, 0x31]);
    expect(aedexBuf.subarray(3, 23).toString('ascii')).toBe('PAID CASH:  Rs.5,000');
    expect(aedexBuf[23]).toBe(0x0d);
    expect(Array.from(aedexBuf.subarray(24, 27))).toEqual([0x21, 0x23, 0x32]);
    expect(aedexBuf.subarray(27, 47).toString('ascii')).toBe('CHANGE DUE: Rs.2,800');
    expect(aedexBuf[47]).toBe(0x0d);

    // E. PRICE_DISPLAY Numeric & Indicator Lamp Tests (ESC Q A + ESC s n)
    await page.locator('#select-pole-protocol').selectOption('PRICE_DISPLAY');
    await page.locator('#input-pole-test-amount').fill('1450.50');
    await page.locator('#btn-pole-lamp-TOTAL').click();
    const priceTotalBuf = Buffer.from(
      capturedRequests[capturedRequests.length - 1].data,
      'base64'
    );
    expect(Array.from(priceTotalBuf.subarray(0, 7))).toEqual([
      0x0c,
      0x1b,
      0x73,
      0x32,
      0x1b,
      0x51,
      0x41,
    ]);
    expect(priceTotalBuf.subarray(7, 14).toString('ascii')).toBe('1450.50');
    expect(priceTotalBuf[14]).toBe(0x0d);

    await page.locator('#btn-pole-lamp-CHANGE').click();
    const priceChangeBuf = Buffer.from(
      capturedRequests[capturedRequests.length - 1].data,
      'base64'
    );
    expect(Array.from(priceChangeBuf.subarray(0, 4))).toEqual([0x0c, 0x1b, 0x73, 0x34]);

    await page.locator('#btn-pole-preset-clear').click();
    const clearBuf = Buffer.from(capturedRequests[capturedRequests.length - 1].data, 'base64');
    expect(Array.from(clearBuf.subarray(0, 7))).toEqual([
      0x0c,
      0x1b,
      0x73,
      0x30,
      0x1b,
      0x51,
      0x41,
    ]);
    expect(clearBuf.subarray(7, 11).toString('ascii')).toBe('0.00');

    // F. WebSerial UI & Troubleshooting Accordion
    await page.locator('#btn-pole-transport-WEBSERIAL').click();
    await expect(page.locator('#btn-pole-connect-serial')).toBeVisible();

    await page.locator('#btn-pole-troubleshooting').click();
    await expect(page.locator('text=Ports (COM & LPT)')).toBeVisible();
  });

  test('Secondary screen launcher opens /customer-display and BroadcastChannel syncs POS lifecycle states', async ({
    page,
    context,
  }) => {
    await setupFrontdeskSettingsPage(page);

    // 1. Verify Launch Secondary Screen opens /customer-display
    const popupPromise = page.waitForEvent('popup');
    await page.locator('#btn-launch-customer-display').click();
    const displayPage = await popupPromise;
    await displayPage.waitForLoadState('domcontentloaded');
    expect(displayPage.url()).toContain('/customer-display');

    await expect(displayPage.locator('text=Your Receipt')).toBeVisible({ timeout: 10000 });

    // 2. Broadcast SCANNING, PAYMENT (QR), and COMPLETED states via BroadcastChannel
    await page.evaluate(() => {
      const ch = new BroadcastChannel('amaz_pos_customer_display');
      ch.postMessage({
        storeName: 'AMAZ HOSPITAL',
        cashier: 'Asitha Lakmal',
        lastScannedItem: { name: 'OPD Consultation', qty: 1, priceLkr: 1500 },
        itemCount: 1,
        subtotalLkr: 1500,
        discountLkr: 0,
        totalLkr: 1500,
        cart: [{ id: 'c1', name: 'OPD Consultation', qty: 1, price: 1500 }],
        status: 'SCANNING',
      });
      ch.close();
    });

    await expect(displayPage.locator('text=Last Added Item')).toBeVisible();
    await expect(displayPage.locator('text=OPD Consultation').first()).toBeVisible();
    await expect(displayPage.locator('text=LKR 1500.00').first()).toBeVisible();

    await page.evaluate(() => {
      const ch = new BroadcastChannel('amaz_pos_customer_display');
      ch.postMessage({
        storeName: 'AMAZ HOSPITAL',
        cashier: 'Asitha Lakmal',
        itemCount: 1,
        subtotalLkr: 1500,
        discountLkr: 0,
        totalLkr: 1500,
        paymentMethod: 'QR',
        cart: [{ id: 'c1', name: 'OPD Consultation', qty: 1, price: 1500 }],
        status: 'PAYMENT',
      });
      ch.close();
    });

    await expect(displayPage.locator('text=Scan to Pay')).toBeVisible();

    await page.evaluate(() => {
      const ch = new BroadcastChannel('amaz_pos_customer_display');
      ch.postMessage({
        storeName: 'AMAZ HOSPITAL',
        cashier: 'Asitha Lakmal',
        itemCount: 1,
        subtotalLkr: 1500,
        discountLkr: 0,
        totalLkr: 1500,
        amountPaidLkr: 2000,
        changeDueLkr: 500,
        paymentMethod: 'CASH',
        cart: [],
        status: 'COMPLETED',
      });
      ch.close();
    });

    await expect(displayPage.locator('text=Payment Completed!')).toBeVisible();
    await expect(displayPage.locator('text=Change Due: LKR 500.00')).toBeVisible();

    await displayPage.close();
  });

  test('POSPane drives IDLE -> SCANNING -> PAYMENT -> COMPLETED lifecycle to both pole display and BroadcastChannel display', async ({
    page,
  }) => {
    const polePayloads: Array<{ line1?: string; line2?: string; protocol: string }> = [];

    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-test-jwt-token');
      localStorage.setItem(
        'user',
        JSON.stringify({
          id: 'mock-frontdesk-user-1',
          fullName: 'Asitha Lakmal',
          email: 'reception@amaz.com',
          role: 'RECEPTIONIST',
          department: 'RECEPTION',
        })
      );
      localStorage.setItem(
        'amaz_pos_pole_display_config',
        JSON.stringify({
          enabled: true,
          mode: 'BOTH',
          transport: 'BRIDGE',
          port: 'COM3',
          baudRate: 9600,
          protocol: 'CD5220',
          storeName: 'AMAZ HOSPITAL',
          welcomeMessage: 'WELCOME! PLEASE PAY',
          changeDisplayTimeoutSeconds: 1,
        })
      );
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
            department: 'RECEPTION',
          },
        }),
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
          startingCash: 5000,
        }),
      });
    });

    await page.route('**/api/pharmacy/medicines*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'med-paracetamol',
            name: 'Paracetamol 500mg',
            barcode: '890123456',
            stockBatches: [{ unitPrice: 250, currentQuantity: 50 }],
          },
        ]),
      });
    });

    await page.route('**/api/reception/doctors/today', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.route('**/api/prescriptions/pending', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.route('**/api/pharmacy/sell', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, invoiceId: 'INV-POLE-1' }),
      });
    });

    await page.route('http://127.0.0.1:18181/pole-display', async (route) => {
      polePayloads.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    await page.goto('http://localhost:3000/frontdesk/workspace', {
      waitUntil: 'domcontentloaded',
    });

    const openDisplayBtn = page.getByRole('button', { name: 'Open Display' });
    await expect(openDisplayBtn).toBeVisible({ timeout: 15000 });

    const popupPromise = page.waitForEvent('popup');
    await openDisplayBtn.click();
    const displayPage = await popupPromise;
    await displayPage.waitForLoadState('domcontentloaded');

    // 1. Add item -> SCANNING
    const searchBox = page.getByPlaceholder('Scan barcode or search medicine...');
    await searchBox.click();
    await searchBox.fill('Paracetamol');
    await page.locator('button:has-text("Paracetamol 500mg")').dispatchEvent('mousedown');

    await expect(displayPage.locator('text=Last Added Item')).toBeVisible({ timeout: 5000 });
    await expect(displayPage.locator('text=Paracetamol 500mg').first()).toBeVisible();
    await expect
      .poll(() => polePayloads.some((p) => p.line1?.includes('Paracetamol')))
      .toBeTruthy();

    // 2. Open Checkout -> PAYMENT
    await page.getByRole('button', { name: 'Checkout', exact: true }).click();
    await expect
      .poll(() =>
        polePayloads.some(
          (p) => p.line1?.includes('SUBTOTAL:') && p.line2?.includes('TOTAL DUE:')
        )
      )
      .toBeTruthy();

    // 3. Complete Cash Payment -> COMPLETED + Change Due + Auto-Revert IDLE
    await page.getByRole('button', { name: 'Cash', exact: true }).click();
    await page.locator('input[placeholder="250"]').fill('1000');
    await page.getByRole('button', { name: 'Complete Payment', exact: true }).click();

    await expect(displayPage.locator('text=Payment Completed!')).toBeVisible({ timeout: 5000 });
    await expect(displayPage.locator('text=Change Due: LKR 750.00')).toBeVisible();
    await expect
      .poll(() =>
        polePayloads.some(
          (p) => p.line1?.includes('PAID CASH:') && p.line2?.includes('CHANGE DUE:')
        )
      )
      .toBeTruthy();

    // Wait 1.2s for 1s auto-revert timeout to return pole display to IDLE welcome text
    await expect
      .poll(() =>
        polePayloads[polePayloads.length - 1]?.line2?.includes('WELCOME! PLEASE PAY')
      )
      .toBeTruthy();

    await displayPage.close();
  });
});

