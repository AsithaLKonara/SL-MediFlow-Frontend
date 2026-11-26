"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { History, Search, Printer } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useRef } from "react";
import { useReactToPrint } from "react-to-print";
import { TokenThermalReceipt } from "../../../components/printing/TokenThermalReceipt";
import { DotMatrixBillReceipt } from "../../../components/printing/DotMatrixBillReceipt";
import { CashoutVoucherReceipt, CashoutVoucherData } from "./PrintTemplates/CashoutVoucherReceipt";
import { triggerPrinterAutoCut } from "@/lib/printerAutoCut";

export function POSHistoryModal() {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | "BILLS" | "CASHOUTS">("ALL");
  const [loading, setLoading] = useState(false);
  const [receiptData, setReceiptData] = useState<any>(null);
  const [tokenData, setTokenData] = useState<any[] | null>(null);
  const [selectedExpense, setSelectedExpense] = useState<CashoutVoucherData | null>(null);
  const tokenPrintRef = useRef<HTMLDivElement>(null);
  const billPrintRef = useRef<HTMLDivElement>(null);
  const cashoutPrintRef = useRef<HTMLDivElement>(null);

  const performPrintToken = useReactToPrint({
    contentRef: tokenPrintRef,
    documentTitle: "Token_Receipt_80mm",
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  const performPrintBill = useReactToPrint({
    contentRef: billPrintRef,
    documentTitle: "Bill_Receipt_80mm",
  });

  const performPrintCashout = useReactToPrint({
    contentRef: cashoutPrintRef,
    documentTitle: `Cashout_Voucher_${selectedExpense?.receiptNumber || "SLMF"}`,
  });

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/history?search=${search}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setHistory(data.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      fetchHistory();
    }
  }, [open, search]);

  const handlePrint = (item: any, mode: "ALL" | "TOKEN" | "INVOICE" = "ALL") => {
    if (item.type === "CASHOUT") {
      const expData: CashoutVoucherData = item.expense || {
        receiptNumber: item.receiptNumber || item.invoiceId || item.id,
        category: item.category || "Cashout / Drawer Drop",
        amount: Number(item.totalAmount) || 0,
        description: item.description || "Drawer Cashout",
        paymentMethod: item.paymentMethod || "CASH (Drawer)",
        cashierName: item.cashierName || user?.fullName || "Cashier",
        timestamp: new Date(item.createdAt).toISOString()
      };
      setSelectedExpense(expData);
      setTimeout(() => {
        performPrintCashout();
      }, 150);
      return;
    }

    let rData: any = null;
    let tData: any[] | null = null;

    if (item.invoice && (mode === "ALL" || mode === "INVOICE")) {
      rData = {
        receiptId: item.invoice.receiptId || item.invoice.id,
        invoiceNo: item.invoice.invoiceNumber || item.invoice.receiptId || item.invoice.id,
        tokenNumber: item.token?.tokenNumber || item.tokenNumber || item.appointment?.tokenNumber,
        date: item.invoice.date || item.createdAt,
        patientName: item.Patient?.fullName || item.patientName || item.token?.patientName || "Walk-in Patient",
        doctorName: item.doctorName || item.Doctor?.fullName || item.token?.doctorName,
        items: item.invoice.items || (item.lineItems || []).map((li: any) => ({
          name: li.description || li.name,
          qty: li.quantity || li.qty || 1,
          price: li.unitPrice || li.price || 0,
          total: li.total || ((li.quantity || li.qty || 1) * (li.unitPrice || li.price || 0)),
          department: li.department
        })),
        subtotal: item.invoice.subtotal || item.totalAmount,
        total: item.invoice.total || item.totalAmount,
        paymentMethod: item.paymentMethod || "CASH"
      };
    }

    if (item.token && (mode === "ALL" || mode === "TOKEN")) {
      tData = [{
        id: item.token.id,
        refNo: item.token.refNo || item.bookingReference,
        bookingReference: item.bookingReference || item.token.bookingReference || item.token.refNo,
        tokenNumber: item.token.tokenNumber,
        department: item.token.department,
        status: item.token.status || item.appointmentStatus,
        doctorName: item.token.doctorName || item.doctorName,
        patientName: item.Patient?.fullName || item.token.patientName || "Walk-in Patient",
        patientAge: item.token.patientAge || item.Patient?.ageFallback || (item.Patient?.dateOfBirth ? (new Date().getFullYear() - new Date(item.Patient.dateOfBirth).getFullYear()) : null),
        appointmentDate: item.token.appointmentDate || item.createdAt,
        roomNumber: item.token.roomNumber || item.roomNumber || item.room?.roomNumber || item.Doctor?.room?.roomNumber || null
      }];
    }

    setReceiptData(rData);
    setTokenData(tData);

    setTimeout(() => {
      if (mode === "TOKEN") {
        performPrintToken();
      } else if (mode === "INVOICE") {
        performPrintBill();
      } else {
        performPrintToken();
        setTimeout(() => {
          performPrintBill();
        }, 600);
      }
    }, 150);
  };

  const filteredHistory = history.filter((item: any) => {
    if (filterType === "BILLS") return item.type !== "CASHOUT";
    if (filterType === "CASHOUTS") return item.type === "CASHOUT";
    return true;
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger onClick={() => setOpen(true)} render={<Button id="btn-pos-history-modal" variant="outline" size="sm" />}>
        <History className="w-4 h-4 mr-2" />
        History
      </DialogTrigger>
      <DialogContent className="w-[95vw] max-w-5xl sm:max-w-5xl md:max-w-6xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader className="pb-2 border-b">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-xl font-bold flex items-center gap-2">
                <History className="w-5 h-5 text-primary" />
                POS Transaction History
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Unified audit trail of Tokens, Invoices, and settled customer bills.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 my-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Search by Invoice / Voucher ID, Token No, Booking Ref, Patient Name, Phone..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-10"
            />
          </div>
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border shrink-0 text-xs">
            <button
              type="button"
              onClick={() => setFilterType("ALL")}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                filterType === "ALL" 
                  ? "bg-background text-foreground shadow-xs font-bold" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All ({history.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType("BILLS")}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                filterType === "BILLS" 
                  ? "bg-background text-emerald-600 dark:text-emerald-400 shadow-xs font-bold" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Bills & Tokens ({history.filter(i => i.type !== "CASHOUT").length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType("CASHOUTS")}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                filterType === "CASHOUTS" 
                  ? "bg-background text-rose-600 dark:text-rose-400 shadow-xs font-bold" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Cashouts ({history.filter(i => i.type === "CASHOUT").length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto border rounded-lg shadow-inner">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-muted/70 sticky top-0 backdrop-blur-sm z-10 border-b">
              <tr className="text-xs font-semibold text-muted-foreground">
                <th className="p-2.5 text-left pl-4">Date / Time</th>
                <th className="p-2.5 text-left">Type</th>
                <th className="p-2.5 text-left">Token No</th>
                <th className="p-2.5 text-left">Invoice #</th>
                <th className="p-2.5 text-left">Patient Details</th>
                <th className="p-2.5 text-left">Doctor / Service</th>
                <th className="p-2.5 text-right">Amount (LKR)</th>
                <th className="p-2.5 text-center">Status</th>
                <th className="p-2.5 text-center pr-4">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Loading POS transactions...</td></tr>
              ) : filteredHistory.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">No matching {filterType === "CASHOUTS" ? "cashout" : "history"} records found.</td></tr>
              ) : filteredHistory.map((item, idx) => {
                const isVisit = item.type === "VISIT";
                const isInvoice = item.type === "INVOICE";
                const isToken = item.type === "TOKEN";
                const isCashout = item.type === "CASHOUT";

                const formattedToken = item.tokenNumber
                  ? (item.department === "LAB" ? `LAB-${item.tokenNumber}` : `TKN-${item.tokenNumber}`)
                  : "—";

                const formattedInvoice = item.invoiceId
                  ? item.invoiceId.substring(0, 8).toUpperCase()
                  : "—";

                return (
                  <tr key={`${item.id}-${idx}`} className="hover:bg-muted/30 transition-colors">
                    <td className="p-2.5 pl-4 text-xs text-muted-foreground whitespace-nowrap">
                      <div>{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      <div className="text-[10px] opacity-75">{new Date(item.createdAt).toLocaleDateString()}</div>
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      {isVisit && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-200">
                          TOKEN + BILL
                        </span>
                      )}
                      {isInvoice && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200">
                          BILL ONLY
                        </span>
                      )}
                      {isToken && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200">
                          TOKEN ONLY
                        </span>
                      )}
                      {isCashout && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-200">
                          CASHOUT
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-xs font-semibold whitespace-nowrap">
                      {!isCashout && formattedToken !== "—" ? (
                        <span className="px-1.5 py-0.5 rounded bg-muted font-bold text-foreground">
                          {formattedToken}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-xs whitespace-nowrap">
                      {isCashout ? (
                        <span className="text-rose-600 dark:text-rose-400 font-medium font-mono text-[11px]">{item.receiptNumber || item.invoiceId}</span>
                      ) : formattedInvoice !== "—" ? (
                        <span className="text-primary font-medium">{formattedInvoice}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-2.5 text-xs">
                      {isCashout ? (
                        <div>
                          <div className="font-medium text-foreground">{item.cashierName ? `Staff: ${item.cashierName}` : "Drawer Disbursement"}</div>
                          <div className="text-[10px] text-muted-foreground">{item.category}</div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-medium text-foreground">{item.Patient?.fullName || "Walk-in Patient"}</div>
                          {item.Patient?.phone && <div className="text-[10px] text-muted-foreground">{item.Patient.phone}</div>}
                        </div>
                      )}
                    </td>
                    <td className="p-2.5 text-xs">
                      {isCashout ? (
                        <div>
                          <div className="font-medium text-foreground">{item.category}</div>
                          {item.description && <div className="text-[10px] text-muted-foreground line-clamp-1">{item.description}</div>}
                        </div>
                      ) : item.doctorName ? (
                        <div>
                          <div className="font-medium text-foreground">{item.doctorName}</div>
                          {item.roomNumber && <div className="text-[10px] text-muted-foreground">Room {item.roomNumber}</div>}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">{item.department || "Pharmacy POS"}</span>
                      )}
                    </td>
                    <td className="p-2.5 text-right text-xs whitespace-nowrap">
                      {isCashout ? (
                        <div>
                          <div className="font-bold text-rose-600 dark:text-rose-400">
                            - LKR {Number(item.totalAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </div>
                          <span className="text-[10px] font-medium text-muted-foreground uppercase">{item.paymentMethod || "CASH"}</span>
                        </div>
                      ) : item.totalAmount !== null && item.totalAmount !== undefined ? (
                        <div>
                          <div className="font-bold text-foreground">LKR {Number(item.totalAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                          {item.paymentMethod && (
                            <span className="text-[10px] font-medium text-muted-foreground uppercase">{item.paymentMethod}</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic text-[11px]">Unbilled</span>
                      )}
                    </td>
                    <td className="p-2.5 text-center whitespace-nowrap">
                      {(() => {
                        if (isCashout) {
                          return (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200">
                              DISBURSED
                            </span>
                          );
                        }

                        const isPaid = item.invoiceStatus === 'PAID';
                        const isDraft = item.invoiceStatus === 'DRAFT';
                        const isConsultedUnpaid = !isPaid && item.appointmentStatus === 'COMPLETED';

                        let badgeClass = 'bg-muted text-muted-foreground';
                        let label = item.invoiceStatus || item.appointmentStatus || "PENDING";

                        if (isPaid) {
                          badgeClass = 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 border border-green-200';
                          label = 'PAID';
                        } else if (isDraft) {
                          badgeClass = 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200';
                          label = 'DUE';
                        } else if (isConsultedUnpaid) {
                          badgeClass = 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200';
                          label = 'POST PAY (DUE)';
                        } else if (item.appointmentStatus === 'WAITING' || item.appointmentStatus === 'BOOKED') {
                          badgeClass = 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300';
                          label = item.appointmentStatus;
                        }

                        return (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${badgeClass}`}>
                            {label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="p-2.5 pr-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        {isCashout && (
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="h-7 px-2 text-[11px] gap-1 border-rose-200 hover:bg-rose-50 text-rose-700 dark:text-rose-300 dark:hover:bg-rose-900/20"
                            onClick={() => handlePrint(item, "ALL")}
                            title="Reprint Cashout Voucher"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Voucher
                          </Button>
                        )}
                        {isVisit && (
                          <>
                            <Button 
                              size="sm" 
                              variant="outline" 
                              className="h-7 px-2 text-[11px] gap-1 bg-primary/5 hover:bg-primary/10 border-primary/20 text-primary"
                              onClick={() => handlePrint(item, "ALL")}
                              title="Print Merged Token & Bill"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              All
                            </Button>
                            <Button 
                              id="btn-reprint-token"
                              size="sm" 
                              variant="ghost" 
                              className="h-7 px-1.5 text-[10px]"
                              onClick={() => handlePrint(item, "TOKEN")}
                              title="Print Token Only"
                            >
                              Token
                            </Button>
                            <Button 
                              id="btn-reprint-bill"
                              size="sm" 
                              variant="ghost" 
                              className="h-7 px-1.5 text-[10px]"
                              onClick={() => handlePrint(item, "INVOICE")}
                              title="Print Bill Only"
                            >
                              Bill
                            </Button>
                          </>
                        )}
                        {isInvoice && (
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => handlePrint(item, "INVOICE")}
                            title="Print Invoice"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Bill
                          </Button>
                        )}
                        {isToken && (
                          <Button 
                            size="sm" 
                            variant="outline" 
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => handlePrint(item, "TOKEN")}
                            title="Print Token"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Token
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {tokenData && (
          <TokenThermalReceipt 
            ref={tokenPrintRef} 
            tokens={tokenData} 
          />
        )}
        {receiptData && (
          <DotMatrixBillReceipt 
            ref={billPrintRef} 
            receiptData={receiptData} 
            cashierName={user?.fullName || "Staff"}
          />
        )}
        {selectedExpense && (
          <div className="hidden">
            <CashoutVoucherReceipt 
              ref={cashoutPrintRef} 
              data={selectedExpense} 
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
