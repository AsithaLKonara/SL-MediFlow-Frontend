import React from "react";
import Barcode from "react-barcode";

export interface OutsourceLabVoucherItem {
  id: string;
  tokenNumber: string;
  bookingReference?: string | null;
  patientName: string;
  testName: string;
  basePrice: number; // Actual lab cost (paid to outsource lab)
  commissionType?: string;
  commissionRate?: number;
  hospitalCommission: number; // Retained hospital margin
  totalPrice: number; // Gross patient fee
}

export interface OutsourceLabVoucherData {
  receiptNumber: string;
  partnerCenter: string;
  disbursedAmount: number; // Total net paid to outsource lab
  totalPatientBilled: number; // Gross amount billed to patients
  totalHospitalCommission: number; // Hospital markup retained
  items: OutsourceLabVoucherItem[];
  paymentMethod?: string;
  notes?: string;
  cashierName: string;
  timestamp: string;
}

export const OutsourceLabCashoutReceipt = React.forwardRef<
  HTMLDivElement,
  { data: OutsourceLabVoucherData }
>(({ data }, ref) => {
  return (
    <div
      ref={ref}
      className="w-[290px] mx-auto box-border bg-white text-black px-3.5 pt-1.5 pb-8 font-sans print:w-[290px] print:px-3.5 print:pt-1 print:pb-12 leading-tight"
    >
      <style
        dangerouslySetInnerHTML={{
          __html: `
          @media print {
            @page {
              size: auto;
              margin: 1.5mm 2mm 6mm 2mm;
            }
            body {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
        `,
        }}
      />

      {/* Hospital Brand Header */}
      <div className="text-center mb-3">
        <img src="/logo.png" alt="AMAZ Hospital" className="w-36 mx-auto mb-1" />
        <p className="text-xs font-bold text-black uppercase tracking-wider">AMAZ HOSPITAL & DIAGNOSTICS</p>
        <p className="text-[10px] text-black">0472239090 | amazhospital.lk</p>
        <p className="text-[10px] text-black mb-1">Debarawewa, Tissamaharama</p>
        <div className="border-y-2 border-dashed border-black py-1 my-1">
          <p className="text-xs font-black tracking-wider uppercase">
            OUTSOURCE LAB DISBURSEMENT VOUCHER
          </p>
          <p className="text-[10px] text-black font-mono font-bold">{data.receiptNumber}</p>
        </div>
      </div>

      {/* Partner Center & Disbursed Amount Box */}
      <div className="text-center mb-3 border-2 border-black py-2 bg-neutral-50 rounded">
        <p className="text-[10px] uppercase font-bold tracking-widest text-neutral-700">
          PARTNER LABORATORY
        </p>
        <h3 className="text-base font-black text-black">{data.partnerCenter}</h3>
        <div className="mt-1 pt-1 border-t border-dashed border-black">
          <p className="text-[9px] uppercase font-bold tracking-wider text-neutral-600">
            NET DISBURSED AMOUNT
          </p>
          <h2 className="text-2xl font-black text-black tracking-tight">
            Rs. {Number(data.disbursedAmount || 0).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </h2>
          <p className="text-[10px] text-neutral-600 font-medium">
            Payment: {data.paymentMethod || "CASH (Drawer)"}
          </p>
        </div>
      </div>

      {/* Meta details */}
      <div className="space-y-1 border-b border-black pb-2 text-[11px]">
        <div className="flex justify-between">
          <span className="font-bold">Cashier:</span>
          <span className="font-medium text-right truncate max-w-[150px]">{data.cashierName}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-bold">Date & Time:</span>
          <span className="text-right font-mono">{data.timestamp}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-bold">Tests Included:</span>
          <span className="font-bold">{data.items.length} investigation(s)</span>
        </div>
        {data.notes && (
          <div className="pt-1 text-[10px] text-neutral-700">
            <span className="font-bold">Notes/Ref:</span> {data.notes}
          </div>
        )}
      </div>

      {/* Itemized Tests List */}
      <div className="mt-2 mb-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-black border-b border-black pb-0.5 mb-1">
          ITEMIZED INVESTIGATIONS BREAKDOWN
        </p>
        <div className="space-y-1.5 text-[10px]">
          {data.items.map((item, idx) => (
            <div key={item.id || idx} className="border-b border-dotted border-neutral-300 pb-1">
              <div className="flex justify-between items-start font-bold">
                <span className="truncate max-w-[180px]">{item.testName}</span>
                <span className="font-mono">#{item.tokenNumber}</span>
              </div>
              <div className="flex justify-between text-neutral-600 text-[9px] mt-0.5">
                <span>Patient: {item.patientName}</span>
                {item.bookingReference && <span>Ref: {item.bookingReference}</span>}
              </div>
              <div className="flex justify-between items-center text-[9px] text-neutral-800 mt-0.5 bg-neutral-100 px-1 py-0.5 rounded">
                <span>Lab Cost: Rs. {item.basePrice.toLocaleString()}</span>
                <span>
                  Markup: +Rs. {item.hospitalCommission.toLocaleString()}
                  {item.commissionType && (item.commissionType.toUpperCase() === "PERCENT" || item.commissionType.toUpperCase() === "PERCENTAGE")
                    ? ` (${item.commissionRate !== undefined ? item.commissionRate : ((item.hospitalCommission / (item.basePrice || 1)) * 100).toFixed(0)}%)`
                    : " (Flat)"}
                </span>
                <span className="font-bold">Total: Rs. {item.totalPrice.toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Financial Summary Calculation Block */}
      <div className="border-t-2 border-black pt-2 space-y-1 text-xs">
        <div className="flex justify-between text-neutral-700">
          <span>Gross Patient Billed:</span>
          <span>Rs. {Number(data.totalPatientBilled || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between text-emerald-700 font-bold">
          <span>Hospital Retained Profit:</span>
          <span>+Rs. {Number(data.totalHospitalCommission || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between text-sm font-black border-t border-black pt-1">
          <span>TOTAL PAID TO LAB:</span>
          <span>Rs. {Number(data.disbursedAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
      </div>

      {/* Barcode */}
      <div className="mt-4 text-center border-t border-black pt-2 flex flex-col items-center">
        {data.receiptNumber && (
          <div className="mb-1 max-w-full flex justify-center overflow-hidden [&>svg]:max-w-full [&>svg]:h-auto">
            <Barcode
              value={data.receiptNumber}
              width={0.85}
              height={28}
              fontSize={8}
              margin={0}
              displayValue={false}
            />
          </div>
        )}
        <p className="text-[9px] text-neutral-500 font-mono">{data.receiptNumber}</p>
      </div>

      {/* Signature Lines */}
      <div className="mt-6 pt-2 border-t border-dashed border-black flex justify-between text-[9px] font-bold text-center">
        <div className="w-[45%]">
          <div className="border-b border-black mb-1 h-8"></div>
          <p>Authorized Cashier</p>
        </div>
        <div className="w-[45%]">
          <div className="border-b border-black mb-1 h-8"></div>
          <p>Courier / Lab Rep Signature</p>
        </div>
      </div>
    </div>
  );
});

OutsourceLabCashoutReceipt.displayName = "OutsourceLabCashoutReceipt";

