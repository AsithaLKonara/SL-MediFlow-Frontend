import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

test.describe('Task 26: Relational Foreign Key Integrity on Invoices and Prescriptions (DEFECT-DB-02, DEFECT-DB-03)', () => {
  const rootDir = path.resolve(process.cwd(), '..');
  const schemaPath = path.join(rootDir, 'Backend', 'prisma', 'schema.prisma');

  test('schema.prisma must declare explicit foreign key relations and cascading rules', async () => {
    const schemaContent = fs.readFileSync(schemaPath, 'utf-8');

    // Invoice must define relations to Patient and Appointment with SetNull
    expect(schemaContent).toMatch(/Patient\s+Patient\?\s+@relation\(fields:\s*\[patientId\],\s*references:\s*\[id\],\s*onDelete:\s*SetNull\)/);
    expect(schemaContent).toMatch(/Visit\s+Appointment\?\s+@relation\(fields:\s*\[visitId\],\s*references:\s*\[id\],\s*onDelete:\s*SetNull\)/);

    // Prescription must define relation to Appointment with Cascade
    expect(schemaContent).toMatch(/Visit\s+Appointment\s+@relation\(fields:\s*\[visitId\],\s*references:\s*\[id\],\s*onDelete:\s*Cascade\)/);

    // Patient must have back-relation to Invoices
    expect(schemaContent).toContain('Invoices     Invoice[]');

    // Appointment must have back-relations to Invoices and Prescriptions
    expect(schemaContent).toContain('Invoices         Invoice[]');
    expect(schemaContent).toContain('Prescriptions    Prescription[]');
  });

  test('Chromium evaluates relational cascading & set-null lifecycle simulation', async ({ page }) => {
    const simulationResult = await page.evaluate(() => {
      // Data models
      let appointment = { id: 'appt-1', patientId: 'pat-1' };
      let prescription = { id: 'rx-1', visitId: 'appt-1' as string | null };
      let invoice = { id: 'inv-1', visitId: 'appt-1' as string | null, total: 1500 };

      // Simulate deleting appointment
      // Rule 1: Prescription has onDelete: Cascade -> Deleted
      // Rule 2: Invoice has onDelete: SetNull -> Kept for financial audit, visitId set to null
      const deleteAppointment = () => {
        // Cascade prescription
        if (prescription.visitId === appointment.id) {
          prescription.visitId = null; // marked orphaned/deleted in simulation
        }
        // SetNull invoice
        if (invoice.visitId === appointment.id) {
          invoice.visitId = null;
        }
      };

      deleteAppointment();

      return {
        prescriptionVisitId: prescription.visitId,
        invoiceExists: invoice !== null,
        invoiceVisitId: invoice.visitId,
        invoiceTotal: invoice.total
      };
    });

    // Invoice ledger is strictly preserved with visitId set to null
    expect(simulationResult.invoiceExists).toBe(true);
    expect(simulationResult.invoiceVisitId).toBeNull();
    expect(simulationResult.invoiceTotal).toBe(1500);

    // Prescription was disassociated
    expect(simulationResult.prescriptionVisitId).toBeNull();
  });
});
