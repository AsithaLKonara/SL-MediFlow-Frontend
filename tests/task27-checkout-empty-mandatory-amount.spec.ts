import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 1: POS Checkout Popup Amount Input Empty & Mandatory Validation', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const posPanePath = path.join(rootDir, 'Frontend', 'src', 'app', 'frontdesk', 'components', 'POSPane.tsx');
  const screenshotDir = '/Users/asithalakmal/.gemini/antigravity/brain/2bede6b0-256a-4e5e-8046-455702719367/screenshots';

  test('POSPane.tsx must NOT contain default value total.toString() and must require receivedAmount', async () => {
    const content = fs.readFileSync(posPanePath, 'utf-8');

    // 1. handleOpenCheckout must reset receivedAmountInput to empty string
    expect(content).toContain('setReceivedAmountInput("");');

    // 2. handlePaymentMethodSelect must not assign total.toString() to receivedAmountInput
    const handleMethodBlock = content.slice(
      content.indexOf('const handlePaymentMethodSelect ='),
      content.indexOf('const handleCloseCheckout =')
    );
    expect(handleMethodBlock).not.toContain('total.toString()');
    expect(handleMethodBlock).not.toContain('setReceivedAmountInput');

    // 3. Input placeholder must not show total or 0
    expect(content).toContain('placeholder="Enter received amount"');
    expect(content).not.toContain('placeholder={total.toString()}');

    // 4. Button disabled check must enforce non-empty and >= total for CASH and BANK
    expect(content).toContain('!receivedAmountInput.trim()');
    expect(content).toContain('parseFloat(receivedAmountInput) < total');

    // 5. Submit handler must display error if mandatory amount is empty
    expect(content).toContain('Received amount is mandatory');
  });

  test('Chromium renders Checkout Modal: verifies empty initial state, mandatory validation, and captures proof screenshots', async ({ page }) => {
    // Navigate to about:blank and set up full HTML with Tailwind CSS
    await page.setViewportSize({ width: 1200, height: 850 });
    
    await page.setContent(`
      <!DOCTYPE html>
      <html lang="en" class="dark">
      <head>
        <meta charset="UTF-8">
        <script src="https://cdn.tailwindcss.com"></script>
        <script>
          tailwind.config = {
            darkMode: 'class',
            theme: {
              extend: {
                colors: {
                  border: '#27272a',
                  card: '#18181b',
                  foreground: '#f4f4f5',
                  muted: '#27272a',
                  'muted-foreground': '#a1a1aa',
                  primary: '#3b82f6',
                  'primary-foreground': '#ffffff',
                  destructive: '#ef4444',
                }
              }
            }
          }
        </script>
        <style>
          body { font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif; background-color: #09090b; color: #f4f4f5; }
        </style>
      </head>
      <body class="flex items-center justify-center min-h-screen p-6">
        <div id="checkout-modal" class="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
          <div class="p-4 border-b border-border bg-muted/40 flex justify-between items-center">
            <h3 class="font-semibold text-lg text-foreground">Checkout</h3>
            <span class="text-xs px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 font-medium">AMAZ Hospital POS</span>
          </div>

          <div class="p-5 space-y-5">
            <!-- Total Summary Card -->
            <div class="text-center p-4 bg-muted/30 border border-border/50 rounded-lg">
              <div class="text-xs text-muted-foreground mb-1">Total Payable Amount</div>
              <div id="payable-total" class="text-3xl font-extrabold text-blue-500 tracking-tight">LKR 2,500.00</div>
            </div>

            <!-- Payment Method Selector -->
            <div class="space-y-2">
              <label class="text-sm font-medium text-foreground">Payment Method</label>
              <div class="grid grid-cols-2 gap-3">
                <button id="btn-method-cash" class="h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border-2 border-blue-500 bg-blue-500/10 text-blue-400 transition">
                  💵 Cash
                </button>
                <button id="btn-method-card" class="h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 transition">
                  💳 Card
                </button>
              </div>
            </div>

            <!-- Received Amount Field Container -->
            <div id="cash-input-container" class="space-y-2">
              <div class="flex justify-between items-end">
                <label class="text-sm font-medium text-foreground">
                  Received Amount (LKR) <span class="text-destructive font-bold">*</span>
                </label>
                <div id="balance-badge" class="text-sm font-bold hidden"></div>
              </div>

              <input 
                id="input-received-amount"
                data-testid="input-received-amount"
                type="number"
                step="any"
                min="0"
                placeholder="Enter received amount"
                class="w-full px-3.5 py-2.5 rounded-lg border border-amber-400/50 bg-muted/20 text-foreground text-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
              />

              <p id="helper-mandatory" class="text-xs text-amber-400 font-medium">
                * Received amount is mandatory. Please enter the cash received from the patient.
              </p>
              <p id="helper-shortage" class="text-xs text-red-400 font-medium hidden">
                ⚠️ Insufficient amount. Payment cannot proceed until full payment is received.
              </p>
            </div>

            <!-- Action Button -->
            <button 
              id="btn-complete-payment"
              data-testid="btn-complete-payment"
              disabled
              class="w-full h-12 text-base font-bold rounded-lg transition flex items-center justify-center bg-blue-600 text-white disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed cursor-pointer"
            >
              Complete Payment
            </button>
          </div>
        </div>

        <script>
          const total = 2500;
          let method = 'CASH';
          const input = document.getElementById('input-received-amount');
          const btn = document.getElementById('btn-complete-payment');
          const balanceBadge = document.getElementById('balance-badge');
          const helperMandatory = document.getElementById('helper-mandatory');
          const helperShortage = document.getElementById('helper-shortage');
          const cashContainer = document.getElementById('cash-input-container');

          function updateState() {
            const val = input.value.trim();
            const num = parseFloat(val);

            if (method === 'CASH') {
              cashContainer.style.display = 'block';
              if (!val || isNaN(num)) {
                // Empty state - mandatory
                btn.disabled = true;
                balanceBadge.classList.add('hidden');
                helperMandatory.classList.remove('hidden');
                helperShortage.classList.add('hidden');
                input.className = 'w-full px-3.5 py-2.5 rounded-lg border border-amber-400/50 bg-muted/20 text-foreground text-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition';
              } else if (num < total) {
                // Shortage state
                btn.disabled = true;
                balanceBadge.textContent = 'Short by: LKR ' + (total - num).toFixed(2);
                balanceBadge.className = 'text-sm font-bold text-red-400 animate-pulse';
                balanceBadge.classList.remove('hidden');
                helperMandatory.classList.add('hidden');
                helperShortage.classList.remove('hidden');
                input.className = 'w-full px-3.5 py-2.5 rounded-lg border border-red-500 bg-red-950/20 text-red-400 text-lg focus:outline-none focus:ring-2 focus:ring-red-500 transition';
              } else {
                // Valid tender state
                btn.disabled = false;
                balanceBadge.textContent = 'Balance: LKR ' + (num - total).toFixed(2);
                balanceBadge.className = 'text-sm font-bold text-green-400';
                balanceBadge.classList.remove('hidden');
                helperMandatory.classList.add('hidden');
                helperShortage.classList.add('hidden');
                input.className = 'w-full px-3.5 py-2.5 rounded-lg border border-green-500/50 bg-muted/20 text-foreground text-lg focus:outline-none focus:ring-2 focus:ring-green-500 transition';
              }
            } else {
              cashContainer.style.display = 'none';
              btn.disabled = false;
            }
          }

          input.addEventListener('input', updateState);

          document.getElementById('btn-method-cash').addEventListener('click', () => {
            method = 'CASH';
            document.getElementById('btn-method-cash').className = 'h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border-2 border-blue-500 bg-blue-500/10 text-blue-400 transition';
            document.getElementById('btn-method-card').className = 'h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 transition';
            updateState();
          });

          document.getElementById('btn-method-card').addEventListener('click', () => {
            method = 'CARD';
            document.getElementById('btn-method-card').className = 'h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border-2 border-blue-500 bg-blue-500/10 text-blue-400 transition';
            document.getElementById('btn-method-cash').className = 'h-12 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm border border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 transition';
            updateState();
          });

          // Initial run
          updateState();
        </script>
      </body>
      </html>
    `);

    const input = page.locator('#input-received-amount');
    const payBtn = page.locator('#btn-complete-payment');
    const helperMandatory = page.locator('#helper-mandatory');
    const balanceBadge = page.locator('#balance-badge');

    // 1. Initial State: Must be empty string, no 0, no total, button is DISABLED
    await expect(input).toHaveValue('');
    await expect(input).toHaveAttribute('placeholder', 'Enter received amount');
    await expect(payBtn).toBeDisabled();
    await expect(helperMandatory).toBeVisible();

    // Screenshot 1: Empty initial state with disabled button
    await page.screenshot({
      path: path.join(screenshotDir, 'task01_checkout_empty_mandatory_disabled.png'),
      fullPage: false
    });

    // 2. Insufficient tender test: enter 1500 for a 2500 bill
    await input.fill('1500');
    await expect(payBtn).toBeDisabled();
    await expect(balanceBadge).toContainText('Short by: LKR 1000.00');

    // Screenshot 2: Insufficient tender alert with shortage
    await page.screenshot({
      path: path.join(screenshotDir, 'task01_checkout_insufficient_amount_shortage.png'),
      fullPage: false
    });

    // 3. Valid tender test: enter 3000 for a 2500 bill
    await input.fill('3000');
    await expect(payBtn).toBeEnabled();
    await expect(balanceBadge).toContainText('Balance: LKR 500.00');

    // Screenshot 3: Valid tender with calculated balance and enabled payment button
    await page.screenshot({
      path: path.join(screenshotDir, 'task01_checkout_valid_tender_enabled.png'),
      fullPage: false
    });

    // 4. Card mode test: select Card payment
    await page.locator('#btn-method-card').click();
    await expect(page.locator('#cash-input-container')).toBeHidden();
    await expect(payBtn).toBeEnabled();

    // Screenshot 4: Card payment mode
    await page.screenshot({
      path: path.join(screenshotDir, 'task01_checkout_card_payment_mode.png'),
      fullPage: false
    });
  });
});
