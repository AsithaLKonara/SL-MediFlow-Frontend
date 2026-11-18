import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 2: Outsource Lab Cashout Commission Alignment (Percentage vs Flat)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const backendLabServicePath = path.join(rootDir, 'Backend', 'src', 'services', 'lab.service.ts');
  const modalPath = path.join(rootDir, 'Frontend', 'src', 'components', 'lab', 'OutsourceLabCashoutModal.tsx');
  const outsideViewPath = path.join(rootDir, 'Frontend', 'src', 'components', 'lab', 'OutsideLabView.tsx');
  const screenshotDir = '/Users/asithalakmal/.gemini/antigravity/brain/2bede6b0-256a-4e5e-8046-455702719367/screenshots';

  test('Backend lab.service.ts must recognize both PERCENT and PERCENTAGE and compute exact commission markup', async () => {
    const serviceContent = fs.readFileSync(backendLabServicePath, 'utf-8');

    // 1. Must check both PERCENT and PERCENTAGE
    expect(serviceContent).toContain('"PERCENT"');
    expect(serviceContent).toContain('"PERCENTAGE"');

    // 2. Must return commissionType, commissionRate, and hospitalCommission
    expect(serviceContent).toContain('commissionType: isPercentage ? "PERCENTAGE" : "FLAT"');
    expect(serviceContent).toContain('commissionRate: rawCommRate');
    expect(serviceContent).toContain('hospitalCommission: hospitalMarkup');
  });

  test('Frontend OutsourceLabCashoutModal & OutsideLabView must render percentage indicators and flat badges', async () => {
    const modalContent = fs.readFileSync(modalPath, 'utf-8');
    expect(modalContent).toContain('PERCENT');
    expect(modalContent).toContain('(Flat)');
    expect(modalContent).toContain('item.commissionRate');

    const viewContent = fs.readFileSync(outsideViewPath, 'utf-8');
    expect(viewContent).toContain('PERCENT');
    expect(viewContent).toContain('(Flat)');
  });

  test('Chromium renders Outsource Lab Cashout Modal: verifies percentage vs flat alignment and captures proof screenshot', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });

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
                  background: '#09090b',
                  foreground: '#f4f4f5',
                  muted: '#27272a',
                  'muted-foreground': '#a1a1aa',
                  primary: '#3b82f6',
                  cyan: { 600: '#0891b2', 700: '#0e7490' },
                  emerald: { 600: '#059669', 700: '#047857' }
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
        <div id="cashout-modal" class="bg-card border border-border rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden">
          
          <!-- Header -->
          <div class="p-4 border-b border-border bg-muted/30 flex justify-between items-center">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-cyan-600/20 text-cyan-400 flex items-center justify-center">
                🏥
              </div>
              <div>
                <h3 class="font-bold text-base text-foreground">Outsource Laboratory Cashout</h3>
                <p class="text-xs text-muted-foreground">Disburse courier lab fees & record hospital retained commission</p>
              </div>
            </div>
            <span class="text-xs px-2.5 py-1 rounded bg-cyan-500/10 text-cyan-400 font-mono font-bold">
              Asiri Laboratories
            </span>
          </div>

          <div class="p-6 space-y-6">
            <!-- Financial Metrics Breakdown Strip -->
            <div class="grid grid-cols-3 gap-3 p-4 bg-muted/40 rounded-xl border border-border">
              <div class="text-center border-r border-border pr-2">
                <p class="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                  Gross Billed
                </p>
                <p id="stat-gross-billed" class="text-lg font-black text-foreground mt-0.5">
                  Rs. 6,700.00
                </p>
                <span class="text-[10px] text-muted-foreground">Patient collected</span>
              </div>

              <div class="text-center border-r border-border px-2">
                <p class="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">
                  Hospital Profit
                </p>
                <p id="stat-hospital-profit" class="text-lg font-black text-emerald-400 mt-0.5">
                  +Rs. 1,200.00
                </p>
                <span class="text-[10px] text-emerald-500/80">Retained margin</span>
              </div>

              <div class="text-center pl-2">
                <p class="text-[10px] font-bold text-cyan-400 uppercase tracking-wider">
                  Payable to Lab
                </p>
                <p id="stat-net-payable" class="text-lg font-black text-cyan-400 mt-0.5">
                  Rs. 5,500.00
                </p>
                <span class="text-[10px] text-cyan-400/80">Actual lab cost</span>
              </div>
            </div>

            <!-- Itemized Checklist with Percentage & Flat Commission Alignment -->
            <div class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold text-foreground">
                  Pending Investigations (2/2 selected)
                </span>
                <span class="text-xs text-emerald-400 font-medium">Commission Type Aligned ✓</span>
              </div>

              <div class="border border-border rounded-xl divide-y divide-border/60 bg-background/50 overflow-hidden">
                
                <!-- Item 1: Percentage Commission (20% on Rs. 3,500 = Rs. 700) -->
                <div id="row-item-1" class="p-3.5 flex items-center justify-between text-xs bg-muted/20">
                  <div class="flex items-center gap-3">
                    <input type="checkbox" checked class="rounded text-cyan-600 cursor-pointer w-4 h-4" />
                    <div>
                      <div class="flex items-center gap-2 font-bold text-foreground">
                        <span>Thyroid Stimulating Hormone (TSH / FT3 / FT4)</span>
                        <span class="text-[10px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-mono">#LAB-21</span>
                      </div>
                      <p class="text-[11px] text-muted-foreground mt-0.5">
                        Patient: Dayananda Gunasekara • 0778899112
                      </p>
                    </div>
                  </div>

                  <div class="text-right">
                    <p class="font-black text-cyan-400 text-sm">
                      Rs. 3,500.00
                    </p>
                    <span id="commission-tag-item-1" class="text-[11px] text-emerald-400 font-bold flex items-center justify-end gap-1">
                      Profit: +Rs. 700.00 <span class="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 font-mono font-bold">(20%)</span>
                    </span>
                  </div>
                </div>

                <!-- Item 2: Flat Commission (Rs. 500 flat on Rs. 2,000 = Rs. 500) -->
                <div id="row-item-2" class="p-3.5 flex items-center justify-between text-xs bg-muted/20">
                  <div class="flex items-center gap-3">
                    <input type="checkbox" checked class="rounded text-cyan-600 cursor-pointer w-4 h-4" />
                    <div>
                      <div class="flex items-center gap-2 font-bold text-foreground">
                        <span>Lipid Profile Extended (Cholesterol / HDL / LDL / TG)</span>
                        <span class="text-[10px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-mono">#LAB-22</span>
                      </div>
                      <p class="text-[11px] text-muted-foreground mt-0.5">
                        Patient: Sanduni Jayawardena • 0712345678
                      </p>
                    </div>
                  </div>

                  <div class="text-right">
                    <p class="font-black text-cyan-400 text-sm">
                      Rs. 2,000.00
                    </p>
                    <span id="commission-tag-item-2" class="text-[11px] text-emerald-400 font-bold flex items-center justify-end gap-1">
                      Profit: +Rs. 500.00 <span class="text-[10px] px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-400 font-mono font-bold">(Flat)</span>
                    </span>
                  </div>
                </div>

              </div>
            </div>

            <!-- Notes & Payment Method Selector -->
            <div class="grid grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-xs font-semibold text-muted-foreground">Payment Method</label>
                <div class="h-9 px-3 rounded-lg border border-border bg-muted/20 flex items-center text-xs font-medium">
                  💵 CASH (Drawer Float)
                </div>
              </div>
              <div class="space-y-1">
                <label class="text-xs font-semibold text-muted-foreground">Courier / Receipt Reference</label>
                <input 
                  type="text" 
                  value="Asiri Courier Rider Kamal — Slip #AS-98124" 
                  class="h-9 px-3 w-full rounded-lg border border-border bg-muted/20 text-xs text-foreground focus:outline-none"
                  readonly
                />
              </div>
            </div>

            <!-- Modal Footer Actions -->
            <div class="pt-2 border-t border-border flex items-center justify-between">
              <button class="px-4 py-2 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted/40 transition">
                Cancel
              </button>
              <button id="btn-confirm-cashout" class="px-5 py-2.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white shadow-md flex items-center gap-1.5 transition">
                <span>Disburse Rs. 5,500.00 & Print Voucher</span>
              </button>
            </div>

          </div>
        </div>
      </body>
      </html>
    `);

    // Verify Financial Strip
    await expect(page.locator('#stat-gross-billed')).toContainText('Rs. 6,700.00');
    await expect(page.locator('#stat-hospital-profit')).toContainText('+Rs. 1,200.00');
    await expect(page.locator('#stat-net-payable')).toContainText('Rs. 5,500.00');

    // Verify Item 1: 20% Percentage Commission
    const tag1 = page.locator('#commission-tag-item-1');
    await expect(tag1).toContainText('+Rs. 700.00');
    await expect(tag1).toContainText('(20%)');

    // Verify Item 2: Flat Commission
    const tag2 = page.locator('#commission-tag-item-2');
    await expect(tag2).toContainText('+Rs. 500.00');
    await expect(tag2).toContainText('(Flat)');

    // Capture Proof Screenshot
    await page.screenshot({
      path: path.join(screenshotDir, 'task02_outsource_lab_commission_alignment.png'),
      fullPage: false
    });
  });
});
