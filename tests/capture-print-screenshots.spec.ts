import { test } from '@playwright/test';

test.describe('Take Screenshots of Print Templates', () => {
  test('Capture Bill (80mm), Token (80mm), and Both (80mm)', async ({ page }) => {
    // 1. Bill Preview (80mm Thermal)
    await page.goto('http://localhost:3000/bill-preview', { waitUntil: 'networkidle' });
    const billReceipt = page.locator('#dot-matrix-bill-receipt');
    await billReceipt.waitFor({ state: 'visible' });
    await billReceipt.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/bill_receipt_80mm.png' });
    await billReceipt.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/bill_receipt_140x140.png' });

    // 2. Token Preview (80mm Thermal)
    await page.goto('http://localhost:3000/token-preview', { waitUntil: 'networkidle' });
    const tokenReceipt = page.locator('#thermal-token-receipt-root');
    await tokenReceipt.waitFor({ state: 'visible' });
    await tokenReceipt.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/token_receipt_80mm.png' });

    // 3. Both Preview (80mm Combined Token + Bill)
    await page.goto('http://localhost:3000/both-preview', { waitUntil: 'networkidle' });
    const bothReceipt = page.locator('#thermal-both-receipt-root');
    await bothReceipt.waitFor({ state: 'visible' });
    await bothReceipt.screenshot({ path: '/Volumes/240GB SSD/Projects/AMAZ-Hospital/Screenshots/both_combined_80mm.png' });
  });
});

