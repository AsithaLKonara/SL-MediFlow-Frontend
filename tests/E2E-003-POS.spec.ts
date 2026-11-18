import { test, expect } from '@playwright/test';

test.describe('E2E-003: POS & Checkout Workflow', () => {
  
  test.beforeEach(async ({ page }) => {
    // Quick login as Receptionist/Cashier
    await page.goto('/login');
    await page.getByRole('button', { name: 'Frontdesk' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/frontdesk', { timeout: 15000 });
  });

  test('Standalone Pharmacy Sale & Checkout', async ({ page }) => {
    test.setTimeout(120000);

    // Navigate to frontdesk workspace
    await page.goto('/frontdesk');

    // Handle Shift Opening if prompted
    try {
      await page.getByText('Open Shift', { exact: true }).waitFor({ timeout: 3000 });
      await page.getByPlaceholder('e.g. Jane Doe').fill('E2E Cashier');
      await page.getByRole('button', { name: 'Start Shift' }).click();
    } catch (e) {
      // Modal didn't appear, shift is probably already active
    }

    // Now click POS & Tokens to enter the workspace
    await page.getByRole('button', { name: /POS & Tokens/i }).click().catch(() => page.goto('/frontdesk/workspace'));
    await page.waitForURL('**/frontdesk/workspace', { timeout: 20000 });
    
    // POS is on the left pane. Let's search for an available medicine.
    const searchInput = page.getByPlaceholder('Scan barcode or search medicine...');
    await searchInput.fill('Amoxicillin');
    
    // Wait for dropdown to appear and select the first item
    const dropdownItem = page.locator('div.absolute.z-50').locator('button').first();
    await dropdownItem.waitFor({ state: 'visible', timeout: 10000 });
    await dropdownItem.click();

    // Verify item is added to cart
    await expect(page.getByText('Amoxicillin').first()).toBeVisible({ timeout: 10000 });

    // Click Checkout
    const checkoutBtn = page.getByRole('button', { name: 'Checkout', exact: true });
    await expect(checkoutBtn).toBeVisible({ timeout: 15000 });
    await checkoutBtn.click();

    // Select Cash payment
    const cashBtn = page.getByRole('button', { name: /Cash/i }).first();
    await expect(cashBtn).toBeVisible({ timeout: 10000 });
    await cashBtn.click();

    // Fill mandatory received amount input
    const receivedInput = page.locator('#input-received-amount');
    if (await receivedInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      await receivedInput.fill('10000');
    }

    // Click Complete Payment
    const payButton = page.getByRole('button', { name: /complete payment|pay/i }).first();
    await expect(payButton).toBeVisible({ timeout: 10000 });
    await payButton.click();

    // Verify success
    await expect(page.getByText('Payment Successful!')).toBeVisible({ timeout: 15000 });
  });
});
