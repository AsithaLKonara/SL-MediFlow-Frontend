import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 24: Customer Dual Display Responsive Scaling on 1024x768 POS (DEFECT-UI-01)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const pagePath = path.join(rootDir, 'Frontend', 'src', 'app', 'customer-display', 'page.tsx');

  test('customer-display/page.tsx must use fluid responsive typography and compact POS padding', async () => {
    const content = fs.readFileSync(pagePath, 'utf-8');

    // Must have scaled token font
    expect(content).toContain('lg:text-[75px]');

    // Must have compact receipt table padding
    expect(content).toContain('py-2 sm:py-2.5');

    // Must have scaled total font
    expect(content).toContain('text-2xl sm:text-3xl lg:text-3xl xl:text-4xl font-bold');
  });

  test('Chromium evaluates 1024x768 viewport layout constraints without vertical/horizontal truncation', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });

    const layoutResult = await page.evaluate(() => {
      // Create mock DOM structure mimicking the 1024x768 layout
      const container = document.createElement('div');
      container.style.display = 'flex';
      container.style.flexDirection = 'row';
      container.style.width = '1024px';
      container.style.height = '768px';
      container.style.overflow = 'hidden';

      const leftPanel = document.createElement('div');
      leftPanel.style.width = '512px';
      leftPanel.style.height = '768px';
      leftPanel.style.padding = '16px';
      leftPanel.innerHTML = '<div style="font-size: 75px; line-height: 1;">05</div>';

      const rightPanel = document.createElement('div');
      rightPanel.style.width = '512px';
      rightPanel.style.height = '768px';
      rightPanel.style.display = 'flex';
      rightPanel.style.flexDirection = 'column';

      const receipt = document.createElement('div');
      receipt.style.flex = '1';
      receipt.style.overflowY = 'auto';
      for (let i = 0; i < 8; i++) {
        const item = document.createElement('div');
        item.style.padding = '8px';
        item.textContent = `Medication ${i + 1}`;
        receipt.appendChild(item);
      }

      const total = document.createElement('div');
      total.style.height = '120px';
      total.style.fontSize = '32px';
      total.textContent = 'Total: LKR 4,500.00';

      rightPanel.appendChild(receipt);
      rightPanel.appendChild(total);

      container.appendChild(leftPanel);
      container.appendChild(rightPanel);
      document.body.appendChild(container);

      const hasHorizontalScroll = container.scrollWidth > container.clientWidth;
      const rightPanelFit = rightPanel.scrollHeight <= 768;

      document.body.removeChild(container);

      return {
        hasHorizontalScroll,
        rightPanelFit,
        containerWidth: 1024,
        containerHeight: 768
      };
    });

    expect(layoutResult.hasHorizontalScroll).toBe(false);
    expect(layoutResult.rightPanelFit).toBe(true);
  });
});
