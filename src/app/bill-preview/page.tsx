"use client";

import React, { useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import { DotMatrixBillReceipt, DotMatrixReceiptData } from "@/components/printing/DotMatrixBillReceipt";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

const sampleReceiptData: DotMatrixReceiptData = {
  receiptId: "inv-982348a1",
  invoiceNo: "INV-98234",
  tokenNumber: "07",
  bookingReference: "AMAZ-20261107-0012",
  refNo: "AMAZ-20261107-0012",
  date: new Date().toISOString(),
  patientName: "Kamal Wickramasinghe",
  patientAge: 42,
  patientPhone: "0771234567",
  doctorName: "Dr. V.K.P.A. Mahesh Lakshman",
  cashierName: "Asitha L.",
  items: [
    { name: "Doctor Consultation Fee", qty: 1, price: 1500, total: 1500, department: "OPD" },
    { name: "Full Blood Count (FBC)", qty: 1, price: 1800, total: 1800, department: "LAB" },
    { name: "Paracetamol 500mg", qty: 20, price: 10, total: 200, department: "PHARMACY", isMedicine: true },
    { name: "Amoxicillin 500mg", qty: 15, price: 40, total: 600, department: "PHARMACY", isMedicine: true }
  ],
  subtotal: 4100,
  discount: 100,
  total: 4000,
  paymentMethod: "CASH",
  receivedAmount: 5000,
  change: 1000
};

export default function BillPreviewPage() {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [data] = useState<DotMatrixReceiptData>(sampleReceiptData);

  const handlePrint = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: "Bill_Receipt_80mm",
  });

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-background text-foreground p-8 flex flex-col items-center">
      <div className="w-full max-w-2xl bg-card border border-border text-card-foreground p-6 rounded-lg shadow-sm mb-6 flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold">80mm Thermal Bill Preview</h1>
          <p className="text-sm text-muted-foreground">Live preview of the 80mm thermal bill receipt with hospital logo</p>
        </div>
        <Button onClick={() => handlePrint()} className="gap-2">
          <Printer className="w-4 h-4" />
          Test Print
        </Button>
      </div>

      {/* Visible Container for On-Screen Inspection & Playwright Assertions */}
      <div
        id="preview-sheet"
        className="bg-white border-2 border-dashed border-gray-400 shadow-md p-2 flex flex-col items-center"
        style={{ width: "84mm" }}
      >
        <p className="text-[10px] text-gray-400 mb-1">--- 80mm Thermal Roll Boundary ---</p>
        <div id="bill-thermal-preview-container" className="bg-white border border-gray-200">
          {/* We render DotMatrixBillReceipt here with printable ref */}
          <DotMatrixBillReceipt ref={receiptRef} receiptData={data} cashierName={data.cashierName} forceVisible={true} />
        </div>
      </div>
    </div>
  );
}
