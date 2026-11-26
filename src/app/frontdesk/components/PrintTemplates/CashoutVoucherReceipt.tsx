import React from "react";
import Barcode from "react-barcode";

export interface CashoutVoucherData {
  receiptNumber: string;
  category: string;
  amount: number;
  description: string;
  paymentMethod?: string;
  cashierName: string;
  shiftRef?: string;
  timestamp: string;
}

export const CashoutVoucherReceipt = React.forwardRef<HTMLDivElement, { data: CashoutVoucherData }>(
  ({ data }, ref) => {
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

        {/* Header */}
        <div className="text-center mb-4">
          <img src="/logo.png" alt="SL MediFlow" className="w-40 mx-auto mb-1.5" />
          <p className="text-xs font-semibold text-black">SL MEDIFLOW HEALTHCARE</p>
          <p className="text-[10px] text-black">0112345678 | slmediflow.lk</p>
          <p className="text-[10px] text-black mb-1.5">Debarawewa, Tissamaharama</p>
          <div className="border-y-2 border-dashed border-black py-1 my-1">
            <p className="text-xs font-black tracking-wider uppercase">CASHOUT / EXPENSE VOUCHER</p>
            <p className="text-[10px] text-black font-mono">{data.receiptNumber}</p>
          </div>
        </div>

        {/* Amount Box */}
        <div className="text-center mb-4 border-2 border-black py-2.5 bg-neutral-50">
          <p className="text-[10px] uppercase font-bold tracking-widest text-black">DISBURSED AMOUNT</p>
          <h2 className="text-3xl font-black tracking-tight">Rs. {Number(data.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h2>
          <p className="text-[10px] text-neutral-600 mt-0.5">Method: {data.paymentMethod || "CASH (Drawer)"}</p>
        </div>

        {/* Details Breakdown */}
        <div className="space-y-1.5 border-t border-black pt-2 text-xs">
          <div className="flex justify-between">
            <span className="font-bold">Category:</span>
            <span className="max-w-[160px] truncate text-right font-medium">{data.category}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold">Cashier:</span>
            <span className="max-w-[160px] truncate text-right">{data.cashierName}</span>
          </div>
          {data.shiftRef && (
            <div className="flex justify-between">
              <span className="font-bold">Shift:</span>
              <span className="font-mono text-[11px]">{data.shiftRef}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="font-bold">Date & Time:</span>
            <span className="text-[11px]">{data.timestamp}</span>
          </div>
          <div className="pt-1.5 border-t border-dashed border-neutral-300">
            <span className="font-bold block mb-0.5">Reason / Description:</span>
            <p className="text-[11px] leading-snug bg-neutral-100 p-1.5 rounded text-neutral-800 break-words">
              {data.description}
            </p>
          </div>
        </div>

        {/* Barcode & Signatures */}
        <div className="mt-4 text-center border-t border-black pt-3 flex flex-col items-center">
          {data.receiptNumber && (
            <div className="mb-2 max-w-full flex justify-center overflow-hidden [&>svg]:max-w-full [&>svg]:h-auto">
              <Barcode
                value={data.receiptNumber}
                width={0.85}
                height={28}
                fontSize={9}
                margin={0}
                displayValue={false}
              />
            </div>
          )}
          <p className="text-[9px] text-neutral-500">Official Cash Drawer Disbursement Voucher</p>
          
          <div className="w-full flex justify-between mt-8 pt-2 border-t border-dashed border-neutral-400 text-[9px]">
            <div className="text-center">
              <div className="w-24 border-t border-black pt-1 mb-0.5"></div>
              <span>Cashier Signature</span>
            </div>
            <div className="text-center">
              <div className="w-24 border-t border-black pt-1 mb-0.5"></div>
              <span>Receiver / Approved</span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

CashoutVoucherReceipt.displayName = "CashoutVoucherReceipt";

