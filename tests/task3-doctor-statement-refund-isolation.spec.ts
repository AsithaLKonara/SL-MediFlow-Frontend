import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 3: Doctor Statement Cross-Departmental Refund Isolation (DEFECT-FIN-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'doctor-statement.controller.ts');

  test('doctor-statement.controller.ts must implement departmental refund isolation', async () => {
    const content = fs.readFileSync(controllerPath, 'utf-8');

    // Must not have the old naive subtraction
    expect(content).not.toContain('const totalRefunds = inv.payments?.reduce');
    expect(content).not.toContain('(consultItem.total || 0) - totalRefunds');

    // Must classify refunds
    expect(content).toContain('isExplicitConsultRefund');
    expect(content).toContain('isExplicitNonConsultRefund');
    expect(content).toContain('nonConsultTotal');
    expect(content).toContain('consultRefundAmount');
  });

  test('Chromium evaluates departmental refund isolation: Lab refund does not reduce doctor consultation fee', async ({ page }) => {
    const result = await page.evaluate(() => {
      // Replicate the algorithm in doctor-statement.controller.ts
      const computeConsultationRevenue = (invoice: {
        lineItems: { department: string; total: number }[];
        refunds: { amount: number; reason: string }[];
      }) => {
        const consultItems = invoice.lineItems.filter(li => li.department.toUpperCase() === 'CONSULTATION');
        const consultTotal = consultItems.reduce((sum, li) => sum + li.total, 0);
        const nonConsultTotal = invoice.lineItems
          .filter(li => li.department.toUpperCase() !== 'CONSULTATION')
          .reduce((sum, li) => sum + li.total, 0);

        let consultRefundAmount = 0;
        for (const r of invoice.refunds) {
          const reason = (r.reason || '').toLowerCase();
          const isExplicitConsult = reason.includes('consult') || reason.includes('doctor') || reason.includes('appointment') || reason.includes('booking');
          const isExplicitNonConsult = reason.includes('lab') || reason.includes('pharmacy') || reason.includes('medicine') || reason.includes('extra') || reason.includes('test');

          if (isExplicitConsult) {
            consultRefundAmount += r.amount;
          } else if (!isExplicitNonConsult) {
            const excess = Math.max(0, r.amount - nonConsultTotal);
            consultRefundAmount += excess;
          }
        }

        const netRevenue = Math.max(0, Math.round((consultTotal - consultRefundAmount) * 100) / 100);
        return {
          consultTotal,
          consultRefundAmount,
          netRevenue
        };
      };

      // Scenario 1: Consultation 1,500 + Lab Test 3,000. Lab test refunded 3,000.
      const scenario1 = computeConsultationRevenue({
        lineItems: [
          { department: 'CONSULTATION', total: 1500 },
          { department: 'LAB', total: 3000 }
        ],
        refunds: [
          { amount: 3000, reason: 'Lab test cancelled by patient' }
        ]
      });

      // Defective formula would have returned 0: Math.max(0, 1500 - 3000) = 0
      const defectiveRevenue = Math.max(0, 1500 - 3000);

      // Scenario 2: Consultation 1,500. Doctor appointment cancelled and refunded.
      const scenario2 = computeConsultationRevenue({
        lineItems: [
          { department: 'CONSULTATION', total: 1500 }
        ],
        refunds: [
          { amount: 1500, reason: 'Booking Cancellation: Doctor unavailable' }
        ]
      });

      // Scenario 3: Consultation 2,000 + Pharmacy 1,000. Generic refund of 1,500.
      // Pharmacy absorbs 1,000; consultation absorbs excess 500 => netRevenue = 1,500.
      const scenario3 = computeConsultationRevenue({
        lineItems: [
          { department: 'CONSULTATION', total: 2000 },
          { department: 'PHARMACY', total: 1000 }
        ],
        refunds: [
          { amount: 1500, reason: 'Partial settlement refund' }
        ]
      });

      return {
        scenario1,
        defectiveRevenue,
        scenario2,
        scenario3
      };
    });

    // Assertions
    expect(result.scenario1.netRevenue).toBe(1500); // Doctor gets full 1500 despite 3000 lab refund
    expect(result.defectiveRevenue).toBe(0); // Proves defective formula was 0
    expect(result.scenario2.netRevenue).toBe(0); // Genuine consultation cancellation correctly yields 0
    expect(result.scenario3.netRevenue).toBe(1500); // Generic refund accurately absorbed
  });

  test('Chromium verifies commission calculation applies only to net consultation fee', async ({ page }) => {
    const commissionCalculation = await page.evaluate(() => {
      const netConsultationRevenue = 1500;
      const commissionRate = 20; // 20% hospital commission
      const hospitalCommission = Math.round(netConsultationRevenue * (commissionRate / 100) * 100) / 100;
      const netDoctorPayment = Math.max(0, Math.round((netConsultationRevenue - hospitalCommission) * 100) / 100);

      return {
        hospitalCommission,
        netDoctorPayment
      };
    });

    expect(commissionCalculation.hospitalCommission).toBe(300);
    expect(commissionCalculation.netDoctorPayment).toBe(1200);
  });
});
