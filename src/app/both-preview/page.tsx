"use client";

import React, { useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import { MergedReceiptTemplate, MergedReceiptData, MergedTokenItem } from "@/components/printing/MergedReceiptTemplate";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";

const sampleTokens: MergedTokenItem[] = [
  {
    id: "tok-doc-001",
    tokenNumber: "05",
    department: "DOCTOR",
    doctorName: "Dr. V.K.P.A. Mahesh Lakshman",
    roomNumber: "ROOM 2",
    patientName: "Kamal Wickramasinghe",
    patientAge: 42,
    patientPhone: "0771234567",
    appointmentDate: new Date().toISOString(),
    bookingReference: "AMAZ-20261107-0012"
  }
];

const sampleReceiptData: MergedReceiptData = {
  receiptId: "inv-982348a1",
  invoiceNo: "INV-98234",
  date: new Date().toISOString(),
  cashierName: "Asitha L.",
  bookingReference: "AMAZ-20261107-0012",
  refNo: "AMAZ-20261107-0012",
  items: [
    { name: "Doctor Consultation Fee", qty: 1, price: 1500, total: 1500, department: "OPD" },
    { name: "Paracetamol 500mg", qty: 20, price: 10, total: 200, department: "PHARMACY", isMedicine: true },
    { name: "Amoxicillin 500mg", qty: 15, price: 40, total: 600, department: "PHARMACY", isMedicine: true }
  ],
  subtotal: 2300,
  discount: 100,
  total: 2200,
  paymentMethod: "CASH",
  receivedAmount: 3000,
  change: 800
};

export default function BothPreviewPage() {
  const printRef = useRef<HTMLDivElement>(null);
  const [tokens] = useState<MergedTokenItem[]>(sampleTokens);
  const [receipt] = useState<MergedReceiptData>(sampleReceiptData);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: "Token_And_Bill_80mm",
  });

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-background text-foreground p-8 flex flex-col items-center">
      <div className="w-full max-w-2xl bg-card border border-border text-card-foreground p-6 rounded-lg shadow-sm mb-6 flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold">80mm Thermal Combined (Both) Preview</h1>
          <p className="text-sm text-muted-foreground">Live preview of Token + Bill single 80mm slip without medicine unit prices</p>
        </div>
        <Button onClick={() => handlePrint()} className="gap-2">
          <Printer className="w-4 h-4" />
          Test Print
        </Button>
      </div>

      <div
        id="preview-sheet"
        className="bg-white border-2 border-dashed border-gray-400 shadow-md p-2 flex flex-col items-center"
        style={{ width: "84mm" }}
      >
        <p className="text-[10px] text-gray-400 mb-1">--- 80mm Thermal Roll Boundary ---</p>
        <div id="both-thermal-preview-container" className="bg-white border border-gray-200">
          <MergedReceiptTemplate
            ref={printRef}
            tokens={tokens}
            receiptData={receipt}
            cashierName="Asitha L."
            forceVisible={true}
          />
        </div>
      </div>
    </div>
  );
}

