import React from "react";
import Barcode from "react-barcode";
import { get10DigitBarcode } from "@/lib/barcode";
import { formatAgePill } from "@/lib/patientAgeUtils";

export interface DotMatrixBillItem {
  id?: string;
  name?: string;
  description?: string;
  qty?: number | string;
  quantity?: number | string;
  price?: number;
  unitPrice?: number;
  total?: number;
  department?: string;
  isMedicine?: boolean;
  isSyrup?: boolean;
  syrupVolumeMl?: number;
  syrupPricePerMl?: number;
  syrupLineTotal?: number;
}

export interface DotMatrixReceiptData {
  receiptId: string;
  invoiceNo?: string;
  tokenNumber?: string | number;
  masterBarcode?: string;
  bookingReference?: string;
  refNo?: string;
  date: Date | string;
  patientName?: string;
  patientAge?: string | number;
  patientPhone?: string;
  doctorName?: string;
  cashierName?: string;
  items: DotMatrixBillItem[];
  subtotal: number;
  discount?: number;
  total: number;
  paymentMethod: string;
  receivedAmount?: number;
  change?: number;
}

export interface DotMatrixBillReceiptProps {
  receiptData: DotMatrixReceiptData | null;
  cashierName?: string;
  forceVisible?: boolean;
}

export const DotMatrixBillReceipt = React.forwardRef<HTMLDivElement, DotMatrixBillReceiptProps>(
  ({ receiptData, cashierName, forceVisible = false }, ref) => {
    if (!receiptData) return null;

    const invoiceNumber =
      receiptData.invoiceNo ||
      (receiptData.receiptId
        ? receiptData.receiptId.replace(/^inv-/, "").substring(0, 8).toUpperCase()
        : "N/A");

    const effectiveCashier = receiptData.cashierName || cashierName || "Front Desk";
    const formattedDate = new Date(receiptData.date).toLocaleString([], {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

    const isMedicineItem = (item: DotMatrixBillItem) => {
      if (item.isMedicine !== undefined) return Boolean(item.isMedicine);
      if (item.department === "PHARMACY") return true;
      if (item.department && item.department !== "PHARMACY") return false;
      const desc = (item.name || item.description || "").toLowerCase();
      if (
        desc.includes("consultation") ||
        desc.includes("dr.") ||
        desc.includes("doctor") ||
        desc.includes("test") ||
        desc.includes("lab") ||
        desc.includes("service") ||
        desc.includes("fee") ||
        desc.includes("certificate")
      ) {
        return false;
      }
      return true;
    };

    // Deduplicate items defensively: eliminates duplicate pharmacy lines (e.g. cart item "Acifree - 60 ml" vs backend invoice "Acifree - 60 ml @ LKR 6.67/ml")
    const deduplicatedItems = React.useMemo(() => {
      const seen = new Set<string>();
      const result: DotMatrixBillItem[] = [];

      for (const item of (receiptData.items || [])) {
        const rawDesc = (item.name || item.description || "Service/Item").trim();
        const isPharmacy = isMedicineItem(item);
        // Normalize pharmacy item keys by stripping unit-price and dosage suffixes
        const baseKey = isPharmacy
          ? rawDesc.split(" @ ")[0].trim().toLowerCase()
          : rawDesc.toLowerCase();

        if (seen.has(baseKey)) {
          continue;
        }
        seen.add(baseKey);
        result.push(item);
      }
      return result;
    }, [receiptData.items]);

    const medItems = deduplicatedItems.filter(isMedicineItem);
    const hasMedicines = medItems.length > 0;
    const totalMedicines = medItems.reduce(
      (acc, item) =>
        acc +
        (item.isSyrup && item.syrupLineTotal != null
          ? item.syrupLineTotal
          : item.total ||
            (Number(item.qty) || Number(item.quantity) || 1) * (item.price || item.unitPrice || 0) ||
            0),
      0
    );

    const masterBarcode =
      receiptData.bookingReference ||
      receiptData.masterBarcode ||
      receiptData.refNo ||
      (receiptData.receiptId ? get10DigitBarcode(receiptData.receiptId) : null);

    return (
      <div className={forceVisible ? "block" : "hidden"}>
        {/*
          80mm Thermal Bill Receipt Box.
          Width constrained to 290px (~76-80mm printable thermal width) with auto height for roll paper.
        */}
        <div
          ref={ref}
          id="dot-matrix-bill-receipt"
          data-testid="dotmatrix-bill-receipt"
          className="w-[290px] mx-auto box-border bg-white text-black px-3.5 pt-1.5 pb-8 font-mono text-xs leading-tight print:w-[290px] print:px-3.5 print:pt-1 print:pb-16"
          style={{ boxSizing: "border-box" }}
        >
          <style
            dangerouslySetInnerHTML={{
              __html: `
            @media print {
              @page {
                size: 80mm auto;
                margin: 0mm 2mm 5mm 2mm;
              }
              html, body {
                width: 80mm !important;
                min-width: 80mm !important;
                max-width: 80mm !important;
                height: auto !important;
                min-height: auto !important;
                max-height: none !important;
                overflow: visible !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              #dot-matrix-bill-receipt {
                width: 290px !important;
                max-width: 290px !important;
                height: auto !important;
                overflow: visible !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }
            }
          `,
            }}
          />

          {/* Hospital Header with Logo */}
          <div className="text-center mb-3 border-b-2 border-black pb-2">
            <div className="flex justify-center mb-1">
              <img
                src="/logo.png"
                alt="SL MediFlow Logo"
                className="w-[170px] h-auto object-contain mx-auto print:grayscale print:contrast-150"
              />
            </div>
            <h1 className="text-sm font-black tracking-wider uppercase">SL MEDIFLOW</h1>
            <p className="text-xs font-bold uppercase tracking-widest mt-0.5">Healthcare / POS</p>
            <p className="text-[11px] font-medium mt-0.5">0112345678 | slmediflow.lk</p>
            <p className="text-[10px]">No. 123, Healthcare Blvd, Colombo 07</p>
            <div className="mt-1.5 border-t border-dashed border-black pt-1">
              <span className="text-xs font-black uppercase tracking-wider">OFFICIAL BILL RECEIPT</span>
            </div>
          </div>

          {/* Metadata Section */}
          <div className="mb-3 text-xs space-y-0.5 border-b border-black pb-2">
            <div className="flex justify-between">
              <span className="font-bold">Bill #:</span>
              <span className="font-bold">{invoiceNumber}</span>
            </div>
            {receiptData.tokenNumber ? (
              <div className="flex justify-between items-center">
                <span className="font-bold">Token #:</span>
                <span className="font-black px-1.5 py-0.5 border border-black bg-white text-xs leading-none">
                  {receiptData.tokenNumber}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between">
              <span className="font-bold">Date:</span>
              <span suppressHydrationWarning>{formattedDate}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">Patient:</span>
              <span className="font-semibold truncate max-w-[170px]">
                {receiptData.patientName || "Walk-in Patient"}
                {receiptData.patientAge ? formatAgePill(receiptData.patientAge) : ""}
              </span>
            </div>
            {receiptData.doctorName && (
              <div className="flex justify-between">
                <span className="font-bold">Doctor:</span>
                <span className="truncate max-w-[170px]">
                  {receiptData.doctorName.startsWith("Dr.")
                    ? receiptData.doctorName
                    : `Dr. ${receiptData.doctorName}`}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="font-bold">Cashier:</span>
              <span className="truncate max-w-[170px]">{effectiveCashier}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">Pay Mode:</span>
              <span className="font-bold uppercase">{receiptData.paymentMethod || "CASH"}</span>
            </div>
          </div>

          {/* Items Table */}
          <div className="w-full mb-2">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-black font-bold text-left">
                  <th className="py-1 w-[46%]">Item Description</th>
                  <th className="py-1 text-center w-[14%]">Qty</th>
                  <th className="py-1 text-right w-[20%]">Price</th>
                  <th className="py-1 text-right w-[20%]">Total</th>
                </tr>
              </thead>
              <tbody>
                {deduplicatedItems.map((item, idx) => {
                  const desc = item.name || item.description || "Service/Item";
                  const qty = item.isSyrup && item.syrupVolumeMl
                    ? `${item.syrupVolumeMl} ml`
                    : (item.qty ?? item.quantity ?? 1);
                  const price = item.isSyrup && item.syrupPricePerMl != null
                    ? item.syrupPricePerMl
                    : (item.price ?? item.unitPrice ?? 0);
                  const lineTotal = item.isSyrup && item.syrupLineTotal != null
                    ? item.syrupLineTotal
                    : (item.total ?? (typeof qty === 'number' ? price * qty : price));
                  const isPharmacy = isMedicineItem(item);

                  return (
                    <tr
                      key={item.id || idx}
                      className="align-top border-b border-dotted border-black/30"
                    >
                      <td className="py-1 pr-1 break-words leading-tight">{desc}</td>
                      <td className="py-1 text-center font-semibold">{qty}</td>
                      {/* Medicine prices are hidden — only service/consultation fees show unit price */}
                      <td className="py-1 text-right text-black">
                        {isPharmacy ? "—" : price.toFixed(2)}
                      </td>
                      <td className="py-1 text-right font-semibold text-black">
                        {isPharmacy ? "—" : lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
                {hasMedicines && (
                  <tr>
                    <td colSpan={4} className="pt-1.5 pb-0.5 italic text-[10px] text-gray-700">
                      * Medicine prices shown as summary total below.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Section: Totals, Barcode & Footer */}
          <div className="border-t-2 border-black pt-2 mb-3 text-xs space-y-1">
            <div className="flex justify-between text-sm">
              <span>Subtotal:</span>
              <span>LKR {(receiptData.subtotal ?? receiptData.total ?? 0).toFixed(2)}</span>
            </div>
            {hasMedicines && (
              <div className="flex justify-between text-xs font-semibold text-gray-800">
                <span>Medicines Total:</span>
                <span>LKR {totalMedicines.toFixed(2)}</span>
              </div>
            )}
            {receiptData.discount !== undefined && receiptData.discount > 0 && (
              <div className="flex justify-between font-medium">
                <span>Discount:</span>
                <span>- LKR {receiptData.discount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-sm pt-1 border-t border-dashed border-black">
              <span>NET TOTAL:</span>
              <span>LKR {(receiptData.total ?? 0).toFixed(2)}</span>
            </div>

            {receiptData.receivedAmount !== undefined && receiptData.total > 0 && (
              <div className="flex justify-between pt-1 border-t border-dotted border-black">
                <span>Tendered:</span>
                <span>LKR {receiptData.receivedAmount.toFixed(2)}</span>
              </div>
            )}

            {receiptData.change !== undefined && receiptData.total > 0 && (
              <div className="flex justify-between font-bold">
                <span>Change:</span>
                <span>LKR {receiptData.change.toFixed(2)}</span>
              </div>
            )}
          </div>

          {/* Barcode & Footer Greeting */}
          <div className="text-center pt-2 border-t border-dashed border-black flex flex-col items-center">
            {masterBarcode && (
              <div className="w-full flex justify-center mb-1 overflow-hidden">
                <Barcode
                  value={masterBarcode}
                  width={1.1}
                  height={32}
                  fontSize={9}
                  margin={0}
                  displayValue={true}
                />
              </div>
            )}
            <p className="text-[11px] font-bold tracking-tight uppercase">
              Thank you! Wishing you good health.
            </p>
          </div>
        </div>
      </div>
    );
  }
);

DotMatrixBillReceipt.displayName = "DotMatrixBillReceipt";
export const ThermalBillReceipt = DotMatrixBillReceipt;
