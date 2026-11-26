import React from "react";
import Barcode from "react-barcode";
import { get10DigitBarcode } from "@/lib/barcode";
import { formatAgeDisplay, formatAgePill } from "@/lib/patientAgeUtils";

export interface MergedTokenItem {
  id?: string;
  tokenNumber: string | number;
  department?: "OPD" | "DOCTOR" | "LAB" | "EXTRA_SERVICE" | string;
  doctorName?: string;
  roomNumber?: string | number;
  patientName?: string;
  patientAge?: string | number;
  patientPhone?: string;
  appointmentDate?: string | Date;
  refNo?: string;
  bookingReference?: string;
}

export interface MergedBillItem {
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
  /** Syrup/liquid pricing fields */
  isSyrup?: boolean;
  syrupVolumeMl?: number;
  syrupPricePerMl?: number;
  syrupLineTotal?: number;
}

export interface MergedReceiptData {
  receiptId: string;
  invoiceNo?: string;
  date: Date | string;
  items: MergedBillItem[];
  subtotal: number;
  discount?: number;
  total: number;
  paymentMethod: string;
  cashierName?: string;
  receivedAmount?: number;
  change?: number;
  masterBarcode?: string;
  bookingReference?: string;
  refNo?: string;
}

export interface MergedReceiptTemplateProps {
  receiptData: MergedReceiptData | null;
  tokens?: MergedTokenItem | MergedTokenItem[] | null;
  cashierName?: string;
  forceVisible?: boolean;
}

export const MergedReceiptTemplate = React.forwardRef<HTMLDivElement, MergedReceiptTemplateProps>(
  ({ receiptData, tokens, cashierName, forceVisible = false }, ref) => {
    const tokenList: MergedTokenItem[] = tokens
      ? Array.isArray(tokens)
        ? tokens
        : [tokens]
      : [];

    const effectiveCashier = receiptData?.cashierName || cashierName || "Front Desk";

    const formattedDate = (d?: string | Date) => {
      const dt = d ? new Date(d) : new Date();
      return dt.toLocaleDateString([], {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    };

    const isMedicineItem = (item: MergedBillItem) => {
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

    return (
      <div className={forceVisible ? "block" : "hidden"}>
        {/* Printable 80mm root */}
        <div
          ref={ref}
          id="thermal-both-receipt-root"
          className="w-[290px] mx-auto box-border bg-white text-black px-3.5 pt-1.5 pb-8 font-mono text-sm print:w-[290px] print:px-3.5 print:pt-1 print:pb-16 leading-tight"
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
              #thermal-both-receipt-root {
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

          {/* ========================================================= */}
          {/* SECTION 1: QUEUE TOKEN(S)                                 */}
          {/* ========================================================= */}
          {tokenList.length > 0 && (
            <div className="mb-4">
              {tokenList.map((token, index) => {
                const rawTokenStr = String(token.tokenNumber || "");
                const displayToken = /[a-zA-Z]/.test(rawTokenStr)
                  ? rawTokenStr
                  : String(rawTokenStr.replace(/\D/g, "")).padStart(2, "0");

                const deptLabel =
                  token.department === "LAB"
                    ? "Laboratory Queue Token"
                    : token.department === "EXTRA_SERVICE"
                    ? "Extra Service Token"
                    : "Doctor Consultation Token";

                const roomText = token.roomNumber
                  ? String(token.roomNumber).toUpperCase().startsWith("ROOM")
                    ? String(token.roomNumber).toUpperCase()
                    : `ROOM ${token.roomNumber}`
                  : null;

                return (
                  <div
                    key={token.id || index}
                    className="text-center pb-4 mb-4 border-b-2 border-dashed border-black"
                  >
                    {/* Header */}
                    <div className="flex justify-center mb-1">
                      <img
                        src="/logo.png"
                        alt="SL MediFlow Logo"
                        className="w-[150px] h-auto object-contain mx-auto print:grayscale"
                      />
                    </div>
                    <p className="text-[10px] text-black font-medium">0112345678 | slmediflow.lk</p>
                    <div className="mt-1 border-t border-b border-black py-0.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide">{deptLabel}</p>
                    </div>

                    {/* Token Number */}
                    <div className="my-2">
                      <p className="text-[10px] uppercase font-medium text-black/70">Your Token Number</p>
                      <h2 className="text-6xl font-black tracking-tight text-black">{displayToken}</h2>
                    </div>

                    {/* Room Routing Box */}
                    {roomText && (
                      <div className="my-2 border-2 border-black py-1 px-3 bg-white text-black inline-block">
                        <p className="text-[9px] uppercase font-bold tracking-widest text-black">Proceed To</p>
                        <h3 className="text-xl font-black text-black">{roomText}</h3>
                      </div>
                    )}

                    {/* Patient & Doctor metadata */}
                    <div className="space-y-1 border-t border-dashed border-black pt-2 text-xs text-left">
                      {token.doctorName && (
                        <div className="flex justify-between items-start">
                          <span className="font-bold">
                            {token.department === "LAB" || token.department === "EXTRA_SERVICE"
                              ? "Service:"
                              : "Doctor:"}
                          </span>
                          <span className="text-right max-w-[170px] font-semibold break-words">
                            {token.department === "LAB" || token.department === "EXTRA_SERVICE"
                              ? token.doctorName
                              : token.doctorName.startsWith("Dr.")
                              ? token.doctorName
                              : `Dr. ${token.doctorName}`}
                          </span>
                        </div>
                      )}

                      {token.patientName && (
                        <div className="flex justify-between items-start">
                          <span className="font-bold">Patient:</span>
                          <span className="text-right max-w-[170px] truncate">
                            {token.patientName}
                            {token.patientAge ? formatAgePill(token.patientAge) : ""}
                          </span>
                        </div>
                      )}

                      {token.patientAge && (
                        <div className="flex justify-between items-start">
                          <span className="font-bold">Age:</span>
                          <span className="text-right font-semibold">{formatAgeDisplay(token.patientAge)}</span>
                        </div>
                      )}

                      <div className="flex justify-between">
                        <span className="font-bold">Date:</span>
                        <span suppressHydrationWarning>{formattedDate(token.appointmentDate)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ========================================================= */}
          {/* SECTION 2: BILL RECEIPT                                   */}
          {/* ========================================================= */}
          {receiptData && (
            <div className="pt-1">
              {/* If no tokens were rendered above, render the logo/header here */}
              {tokenList.length === 0 && (
                <div className="text-center mb-3 border-b-2 border-black pb-2">
                  <img src="/logo.png" alt="SL MediFlow" className="w-44 mx-auto mb-2 grayscale" />
                  <p className="text-xs font-bold uppercase tracking-widest mt-1">Healthcare / POS</p>
                  <p className="text-xs mt-1">0112345678 | slmediflow.lk</p>
                  <p className="text-[10px]">No. 123, Healthcare Blvd, Colombo 07</p>
                </div>
              )}

              {/* Bill Title / Tag */}
              <div className="text-center mb-2 border-b border-black pb-1">
                <span className="text-xs font-black uppercase tracking-wider">OFFICIAL BILL RECEIPT</span>
              </div>

              {/* Metadata */}
              <div className="mb-3 text-xs space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-bold">Receipt #:</span>
                  <span>{receiptData.receiptId.replace(/^inv-/, "").substring(0, 8).toUpperCase()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold">Date:</span>
                  <span suppressHydrationWarning>{new Date(receiptData.date).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold">Cashier:</span>
                  <span className="truncate max-w-[150px]">{effectiveCashier}</span>
                </div>
              </div>

              {/* Items Table - Strict: Hides per-medicine unit price */}
              {receiptData.items && receiptData.items.length > 0 && (() => {
                const seen = new Set<string>();
                const deduplicatedItems: MergedBillItem[] = [];

                for (const item of receiptData.items) {
                  const rawDesc = (item.name || item.description || "Service/Item").trim();
                  const isPharmacy = isMedicineItem(item);
                  const baseKey = isPharmacy
                    ? rawDesc.split(" @ ")[0].trim().toLowerCase()
                    : rawDesc.toLowerCase();

                  if (seen.has(baseKey)) {
                    continue;
                  }
                  seen.add(baseKey);
                  deduplicatedItems.push(item);
                }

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

                return (
                  <>
                    <div className="border-t-2 border-black pt-1 mb-2">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-dashed border-black">
                            <th className="py-1 w-3/4 text-left font-bold">Item Description</th>
                            <th className="py-1 w-1/4 text-right font-bold">Qty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {deduplicatedItems.map((item, idx) => {
                            const desc = item.name || item.description || "Service/Item";
                            const qty = item.isSyrup && item.syrupVolumeMl
                              ? `${item.syrupVolumeMl} ml`
                              : (item.qty ?? item.quantity ?? 1);

                            return (
                              <tr
                                key={item.id || idx}
                                className="align-top border-b border-dotted border-black/20 last:border-b-0"
                              >
                                <td className="py-1 pr-2 break-words leading-tight">{desc}</td>
                                <td className="py-1 text-right font-semibold">{qty}</td>
                              </tr>
                            );
                          })}
                          {hasMedicines && (
                            <tr>
                              <td colSpan={2} className="pt-1 pb-0.5 italic text-[9px] text-gray-600">
                                * Medicine prices shown as summary total below.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Financial Summary */}
                    <div className="border-t-2 border-black pt-2 mb-3 text-sm space-y-0.5">
                      <div className="flex justify-between">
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
                        <div className="flex justify-between font-medium text-xs">
                          <span>Discount:</span>
                          <span>- LKR {receiptData.discount.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-black text-base mt-1 pt-1 border-t border-dashed border-black">
                        <span>NET TOTAL:</span>
                        <span>LKR {(receiptData.total ?? 0).toFixed(2)}</span>
                      </div>

                      <div className="flex justify-between mt-2 pt-1 border-t border-dotted border-black text-xs">
                        <span>Pay Mode:</span>
                        <span className="font-bold uppercase">{receiptData.paymentMethod || "CASH"}</span>
                      </div>

                      {receiptData.receivedAmount !== undefined && receiptData.total > 0 && (
                        <div className="flex justify-between text-xs">
                          <span>Tendered:</span>
                          <span>LKR {receiptData.receivedAmount.toFixed(2)}</span>
                        </div>
                      )}

                      {receiptData.change !== undefined && receiptData.total > 0 && (
                        <div className="flex justify-between font-bold text-xs">
                          <span>Change:</span>
                          <span>LKR {receiptData.change.toFixed(2)}</span>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Master Barcode & Footer Greeting */}
              <div className="text-center mt-4 pt-2 border-t border-dashed border-black flex flex-col items-center">
                {(() => {
                  const masterBarcode =
                    receiptData.bookingReference ||
                    receiptData.masterBarcode ||
                    receiptData.refNo ||
                    tokenList[0]?.bookingReference ||
                    tokenList[0]?.refNo ||
                    (receiptData.receiptId
                      ? get10DigitBarcode(receiptData.receiptId)
                      : tokenList[0]?.id
                      ? get10DigitBarcode(tokenList[0].id)
                      : null);

                  if (!masterBarcode) return null;

                  return (
                    <div className="mb-2 w-full flex flex-col items-center justify-center overflow-hidden">
                      <Barcode
                        value={masterBarcode}
                        width={1.2}
                        height={40}
                        fontSize={10}
                        margin={0}
                        displayValue={true}
                      />
                    </div>
                  );
                })()}
                <p className="text-xs font-bold uppercase">Thank you! Wishing you good health.</p>
                <p className="text-[9px] text-gray-600 mt-0.5">SL MediFlow Medical Network</p>
              </div>
            </div>
          )}

          {/* Cutter safety feed margin */}
          <div className="h-8 print:h-12 w-full" aria-hidden="true" />
        </div>
      </div>
    );
  }
);

MergedReceiptTemplate.displayName = "MergedReceiptTemplate";
