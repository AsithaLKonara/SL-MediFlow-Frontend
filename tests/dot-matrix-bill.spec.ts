import { test, expect } from '@playwright/test';

test.describe('140mm × 140mm Dot Matrix Bill Receipt Specification', () => {
  test('Bill receipt must strictly fit within 140mm × 140mm boundaries and display all financial details', async ({ page }) => {
    // Navigate to the bill preview page
    await page.goto('http://localhost:3000/bill-preview', { waitUntil: 'domcontentloaded' });

    const receipt = page.locator('#dot-matrix-bill-receipt');
    await expect(receipt).toBeVisible();

    // 1. Hospital Header Assertions
    await expect(receipt.locator('h1')).toHaveText(/AMAZ HOSPITAL/i);
    await expect(receipt).toContainText('OFFICIAL BILL RECEIPT');
    await expect(receipt).toContainText('0472239090');

    // 2. Metadata Assertions
    await expect(receipt).toContainText('INV-98234');
    await expect(receipt).toContainText('Token #:');
    await expect(receipt).toContainText('07');
    await expect(receipt).toContainText('Kamal Wickramasinghe');
    await expect(receipt).toContainText('Dr. V.K.P.A. Mahesh Lakshman');
    await expect(receipt).toContainText('CASH');

    // 3. Line Items — item names still visible
    await expect(receipt).toContainText('Doctor Consultation Fee');
    await expect(receipt).toContainText('Full Blood Count (FBC)');
    await expect(receipt).toContainText('Paracetamol 500mg');
    await expect(receipt).toContainText('Amoxicillin 500mg');

    // 4. MEDICINE PRICE HIDING ASSERTIONS ─────────────────────────────────
    // Medicine rows must show "—" in price/total cells, NOT the raw numeric values.
    // Paracetamol: price=10, total=200 → must NOT appear as individual line values.
    // Amoxicillin: price=40, total=600 → must NOT appear as individual line values.
    const tableRows = receipt.locator('table tbody tr');

    // Find the Paracetamol row and assert its price/total cells show "—"
    const paracetamolRow = tableRows.filter({ hasText: 'Paracetamol 500mg' });
    const paracetamolCells = paracetamolRow.locator('td');
    await expect(paracetamolCells.nth(2)).toHaveText('—'); // Price cell → "—"
    await expect(paracetamolCells.nth(3)).toHaveText('—'); // Total cell → "—"

    // Find the Amoxicillin row and assert its price/total cells show "—"
    const amoxRow = tableRows.filter({ hasText: 'Amoxicillin 500mg' });
    const amoxCells = amoxRow.locator('td');
    await expect(amoxCells.nth(2)).toHaveText('—'); // Price cell → "—"
    await expect(amoxCells.nth(3)).toHaveText('—'); // Total cell → "—"

    // Service rows (non-medicine) must still show real prices
    const consultRow = tableRows.filter({ hasText: 'Doctor Consultation Fee' });
    const consultCells = consultRow.locator('td');
    await expect(consultCells.nth(2)).toHaveText('1500.00'); // Price visible for service
    await expect(consultCells.nth(3)).toHaveText('1500.00'); // Total visible for service

    // Disclaimer must be present when medicines exist
    await expect(receipt).toContainText('Medicine prices shown as summary total below');

    // Medicines total aggregation must still appear in the bottom summary
    await expect(receipt).toContainText('Medicines Total:');
    await expect(receipt).toContainText('800.00'); // 200 + 600 = 800 total medicines

    // 5. Financial Calculations Assertions (bottom totals — unchanged)
    await expect(receipt).toContainText('4100.00'); // Subtotal
    await expect(receipt).toContainText('100.00');  // Discount
    await expect(receipt).toContainText('4000.00'); // Net Total
    await expect(receipt).toContainText('5000.00'); // Tendered
    await expect(receipt).toContainText('1000.00'); // Change

    // 6. Barcode & Footer
    await expect(receipt).toContainText('AMAZ-20261107-0012');
    await expect(receipt).toContainText('Thank you! Wishing you good health.');

    // 7. Strict Physical Geometry & Height Overflow Checks:
    // 140mm is 529.13px at 96 DPI.
    // The printable container is 132mm x 132mm = 498.9px.
    // Bounding height must be <= 515px, ensuring zero spillover onto sheet 2.
    const box = await receipt.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(515);
    expect(box!.height).toBeLessThanOrEqual(515);

    // Assert that the container content does not scroll (scrollHeight <= clientHeight)
    const hasVerticalOverflow = await receipt.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(hasVerticalOverflow).toBe(false);

    // 8. Emulate print media
    await page.emulateMedia({ media: 'print' });
    await expect(receipt).toBeVisible();

    // Generate PDF at exact 140mm x 140mm page size to ensure print engine compatibility
    const pdfBuffer = await page.pdf({
      width: '140mm',
      height: '140mm',
      printBackground: true,
      margin: {
        top: '4mm',
        right: '4mm',
        bottom: '4mm',
        left: '4mm'
      }
    });

    expect(pdfBuffer.length).toBeGreaterThan(1000);
  });
});

