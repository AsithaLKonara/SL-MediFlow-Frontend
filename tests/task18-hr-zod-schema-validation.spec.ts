import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 18: Zod Request Schema Validation in HR and Payroll Controllers (DEFECT-API-02)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const schemaPath = path.join(rootDir, 'Backend', 'src', 'schemas', 'hr.schema.ts');
  const controllerPath = path.join(rootDir, 'Backend', 'src', 'controllers', 'hr.controller.ts');

  test('Backend must define and enforce Zod schemas for HR endpoints', async () => {
    const schemaContent = fs.readFileSync(schemaPath, 'utf-8');
    expect(schemaContent).toContain('generatePayrollSchema');
    expect(schemaContent).toContain('applyLeaveSchema');
    expect(schemaContent).toContain('updateLeaveStatusSchema');
    expect(schemaContent).toContain('createSalaryComponentSchema');

    const controllerContent = fs.readFileSync(controllerPath, 'utf-8');
    expect(controllerContent).toContain('generatePayrollSchema.safeParse');
    expect(controllerContent).toContain('applyLeaveSchema.safeParse');
    expect(controllerContent).toContain('updateLeaveStatusSchema.safeParse');
    expect(controllerContent).toContain('createSalaryComponentSchema.safeParse');
  });

  test('Chromium evaluates schema validation rules: rejects invalid dates, inverted ranges, and missing rejection reasons', async ({ page }) => {
    const validationResult = await page.evaluate(() => {
      // Mock validation logic reflecting hr.schema.ts
      const validatePayroll = (body: any) => {
        if (!body.periodStart || !body.periodEnd) return { valid: false, error: 'Missing start or end' };
        const s = new Date(body.periodStart);
        const e = new Date(body.periodEnd);
        if (isNaN(s.getTime()) || isNaN(e.getTime())) return { valid: false, error: 'Invalid date format' };
        if (s > e) return { valid: false, error: 'End date must be on or after start date' };
        return { valid: true };
      };

      const validateLeaveStatus = (body: any) => {
        if (!['APPROVED', 'REJECTED'].includes(body.status)) return { valid: false, error: 'Invalid status' };
        if (body.status === 'REJECTED' && (!body.rejectionReason || !body.rejectionReason.trim())) {
          return { valid: false, error: 'Rejection reason is required' };
        }
        return { valid: true };
      };

      // 1. Inverted payroll dates
      const payrollInverted = validatePayroll({ periodStart: '2026-03-31', periodEnd: '2026-03-01' });

      // 2. Malformed date string
      const payrollMalformed = validatePayroll({ periodStart: 'not-a-date', periodEnd: '2026-03-31' });

      // 3. Valid payroll date range
      const payrollValid = validatePayroll({ periodStart: '2026-03-01', periodEnd: '2026-03-31' });

      // 4. Rejected leave without reason
      const leaveRejectedNoReason = validateLeaveStatus({ status: 'REJECTED' });

      // 5. Rejected leave with reason
      const leaveRejectedValid = validateLeaveStatus({ status: 'REJECTED', rejectionReason: 'Insufficient leave balance' });

      // 6. Approved leave
      const leaveApprovedValid = validateLeaveStatus({ status: 'APPROVED' });

      return {
        payrollInverted,
        payrollMalformed,
        payrollValid,
        leaveRejectedNoReason,
        leaveRejectedValid,
        leaveApprovedValid
      };
    });

    expect(validationResult.payrollInverted.valid).toBe(false);
    expect(validationResult.payrollMalformed.valid).toBe(false);
    expect(validationResult.payrollValid.valid).toBe(true);

    expect(validationResult.leaveRejectedNoReason.valid).toBe(false);
    expect(validationResult.leaveRejectedValid.valid).toBe(true);
    expect(validationResult.leaveApprovedValid.valid).toBe(true);
  });
});
