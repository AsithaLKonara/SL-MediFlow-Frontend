"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { useReactToPrint } from "react-to-print";
import {
  Building2,
  Printer,
  CheckCircle2,
  DollarSign,
  AlertCircle,
  Receipt,
  FileCheck2,
  Wallet
} from "lucide-react";
import { OutsideLabItem } from "./OutsideLabView";
import {
  OutsourceLabCashoutReceipt,
  OutsourceLabVoucherData,
  OutsourceLabVoucherItem
} from "./OutsourceLabCashoutReceipt";

interface OutsourceLabCashoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: OutsideLabItem[];
  defaultCenter?: string;
  onSuccess?: () => void;
  reprintVoucherData?: OutsourceLabVoucherData | null;
}

export default function OutsourceLabCashoutModal({
  isOpen,
  onClose,
  items,
  defaultCenter = "Asiri Laboratories",
  onSuccess,
  reprintVoucherData = null,
}: OutsourceLabCashoutModalProps) {
  const { token, user } = useAuth();
  const printRef = useRef<HTMLDivElement>(null);

  // Available partner centers from items or default list
  const availableCenters = useMemo(() => {
    const set = new Set<string>(["Asiri Laboratories", "Ruhunu Hospital Diagnostics", "Nawaloka Pathology", "Durdans Laboratory"]);
    items.forEach((i) => {
      if (i.outsourcedCenter) set.add(i.outsourcedCenter);
    });
    return Array.from(set);
  }, [items]);

  const [selectedCenter, setSelectedCenter] = useState<string>(defaultCenter);
  const [deselectedItemIds, setDeselectedItemIds] = useState<Set<string>>(new Set());
  const [paymentMethod, setPaymentMethod] = useState<string>("CASH");
  const [notes, setNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [activeVoucher, setActiveVoucher] = useState<OutsourceLabVoucherData | null>(reprintVoucherData);

  // Reset or set selected center when opened
  useEffect(() => {
    if (defaultCenter && defaultCenter !== "ALL") {
      setSelectedCenter(defaultCenter);
    }
    setDeselectedItemIds(new Set());
  }, [defaultCenter, isOpen]);

  useEffect(() => {
    if (reprintVoucherData) {
      setActiveVoucher(reprintVoucherData);
    }
  }, [reprintVoucherData]);

  // Filter items matching selected partner center that are unpaid
  const candidateItems = useMemo(() => {
    return items.filter((item) => {
      const matchCenter =
        selectedCenter === "ALL" ||
        item.outsourcedCenter.toLowerCase().includes(selectedCenter.toLowerCase()) ||
        selectedCenter.toLowerCase().includes(item.outsourcedCenter.toLowerCase());
      return matchCenter && !item.outsourcePaid;
    });
  }, [items, selectedCenter]);

  // Selected item objects (synchronous and instant!)
  const selectedItems = useMemo(() => {
    return candidateItems.filter((i) => !deselectedItemIds.has(i.id));
  }, [candidateItems, deselectedItemIds]);

  // Financial calculations
  const totals = useMemo(() => {
    let actualCost = 0;
    let commission = 0;
    let patientFee = 0;

    selectedItems.forEach((item) => {
      actualCost += item.basePrice || 0;
      commission += item.hospitalCommission || 0;
      patientFee += item.totalPrice || 0;
    });

    return {
      actualCost,
      commission,
      patientFee,
    };
  }, [selectedItems]);

  // react-to-print hook
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Outsource_Lab_Voucher_${activeVoucher?.receiptNumber || "SLMF"}`,
  });

  const toggleItemSelection = (id: string) => {
    setDeselectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedItems.length === candidateItems.length) {
      setDeselectedItemIds(new Set(candidateItems.map((i) => i.id)));
    } else {
      setDeselectedItemIds(new Set());
    }
  };

  const handleConfirmCashout = async () => {
    if (selectedItems.length === 0) {
      toast.error("Please select at least one outsourced test for cashout.");
      return;
    }

    if (totals.actualCost <= 0) {
      toast.error("Total cashout amount must be greater than zero.");
      return;
    }

    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("token") : null);
    if (!activeToken) {
      toast.error("Authentication expired. Please log in.");
      return;
    }

    setIsSubmitting(true);
    try {
      const requestIds = Array.from(new Set(selectedItems.map((i) => i.requestId || i.id)));
      const itemIds = selectedItems.map((i) => i.id);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/lab/outsource/cashout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          partnerCenter: selectedCenter,
          requestIds,
          itemIds,
          amount: totals.actualCost,
          paymentMethod,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to record outsource lab cashout");
      }

      toast.success(
        `Disbursed Rs. ${totals.actualCost.toLocaleString()} to ${selectedCenter}! Voucher #${data.receiptNumber}`
      );

      // Prepare voucher print data
      const voucherItems: OutsourceLabVoucherItem[] = selectedItems.map((i) => ({
        id: i.id,
        tokenNumber: i.tokenNumber,
        bookingReference: i.bookingReference,
        patientName: i.patient.fullName,
        testName: i.testName,
        basePrice: i.basePrice,
        commissionType: i.commissionType,
        commissionRate: i.commissionRate,
        hospitalCommission: i.hospitalCommission,
        totalPrice: i.totalPrice,
      }));

      const newVoucher: OutsourceLabVoucherData = {
        receiptNumber: data.receiptNumber || `EXP-OUT-${Date.now()}`,
        partnerCenter: selectedCenter,
        disbursedAmount: totals.actualCost,
        totalPatientBilled: totals.patientFee,
        totalHospitalCommission: totals.commission,
        items: voucherItems,
        paymentMethod: paymentMethod === "CASH" ? "CASH (Drawer Float)" : paymentMethod,
        notes: notes.trim(),
        cashierName: user?.fullName || "Front Desk Cashier",
        timestamp: new Date().toLocaleString(),
      };

      setActiveVoucher(newVoucher);

      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      console.error("Outsource cashout error:", err);
      toast.error(err.message || "Failed to process cashout");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-2xl max-h-[90vh] sm:max-h-[85vh] bg-card border-border/80 shadow-2xl p-0 flex flex-col overflow-hidden" data-testid="outsource-cashout-modal">
          {/* Header */}
          <div className="p-5 border-b bg-muted/20 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-600 border border-cyan-500/20">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black tracking-tight text-foreground">
                  Outsource Laboratory Cashout
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Disburse payments to external lab partner, update cash drawer float, and print courier disbursement voucher.
                </p>
              </div>
            </div>
            {activeVoucher && (
              <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 bg-emerald-500/10 font-bold text-xs">
                Voucher #{activeVoucher.receiptNumber}
              </Badge>
            )}
          </div>

          {/* Body Content */}
          <div className="p-5 space-y-5 overflow-y-auto flex-1 min-h-0 scrollbar-thin">
            {activeVoucher ? (
              /* Success / Voucher State */
              <div className="text-center py-6 space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-600 mx-auto flex items-center justify-center border-2 border-emerald-500/30 animate-in zoom-in-90 duration-200">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-foreground">
                    Cashout Disbursed Successfully!
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Receipt <span className="font-mono font-bold text-foreground">{activeVoucher.receiptNumber}</span> has been logged to drawer expenses and finance ledger.
                  </p>
                </div>

                {/* Voucher Summary Card */}
                <div className="bg-muted/40 rounded-xl p-4 border max-w-md mx-auto space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground font-medium">Partner Laboratory:</span>
                    <span className="font-bold text-foreground">{activeVoucher.partnerCenter}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground font-medium">Investigations Paid:</span>
                    <span className="font-bold text-foreground">{activeVoucher.items.length} Tests</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed pt-1.5 text-sm font-black">
                    <span className="text-foreground">Net Amount Disbursed:</span>
                    <span className="text-cyan-600">Rs. {activeVoucher.disbursedAmount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-emerald-600 font-bold">
                    <span>Hospital Retained Profit:</span>
                    <span>+Rs. {activeVoucher.totalHospitalCommission.toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex justify-center gap-3 pt-2">
                  <Button
                    type="button"
                    onClick={() => handlePrint()}
                    data-testid="print-voucher-btn"
                    className="gap-2 font-bold bg-cyan-600 hover:bg-cyan-700 text-white shadow-md"
                  >
                    <Printer className="w-4 h-4" />
                    Print 80mm Disbursement Receipt
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setActiveVoucher(null);
                      onClose();
                    }}
                  >
                    Close
                  </Button>
                </div>
              </div>
            ) : (
              /* Cashout Form State */
              <>
                {/* 1. Partner Selection & Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-foreground">Select Partner Laboratory</Label>
                    <Select value={selectedCenter} onValueChange={(val) => val && setSelectedCenter(val)}>
                      <SelectTrigger className="h-9 text-xs font-bold" data-testid="select-partner-center">
                        <SelectValue placeholder="Select Partner Lab" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableCenters.map((c) => (
                          <SelectItem key={c} value={c} className="text-xs font-medium">
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-foreground">Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={(val) => val && setPaymentMethod(val)}>
                      <SelectTrigger className="h-9 text-xs font-bold" data-testid="select-payment-method">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CASH" className="text-xs">CASH (Drawer Float)</SelectItem>
                        <SelectItem value="BANK_TRANSFER" className="text-xs">BANK TRANSFER</SelectItem>
                        <SelectItem value="CHEQUE" className="text-xs">CHEQUE</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* 2. Financial Breakdown Metrics Strip */}
                <div className="grid grid-cols-3 gap-3 p-3.5 bg-muted/40 rounded-xl border">
                  <div className="text-center border-r border-border/80 pr-2">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                      Gross Billed
                    </p>
                    <p className="text-base font-black text-foreground mt-0.5" data-testid="modal-gross-fee">
                      Rs. {totals.patientFee.toLocaleString()}
                    </p>
                    <span className="text-[10px] text-muted-foreground">Patient collected</span>
                  </div>

                  <div className="text-center border-r border-border/80 px-2">
                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">
                      Hospital Profit
                    </p>
                    <p className="text-base font-black text-emerald-600 mt-0.5" data-testid="modal-hospital-profit">
                      +Rs. {totals.commission.toLocaleString()}
                    </p>
                    <span className="text-[10px] text-emerald-700/70">Retained margin</span>
                  </div>

                  <div className="text-center pl-2">
                    <p className="text-[10px] font-bold text-cyan-600 uppercase tracking-wider">
                      Payable to Lab
                    </p>
                    <p className="text-base font-black text-cyan-600 mt-0.5" data-testid="modal-net-cost">
                      Rs. {totals.actualCost.toLocaleString()}
                    </p>
                    <span className="text-[10px] text-cyan-700/70">Actual lab cost</span>
                  </div>
                </div>

                {/* 3. Itemized Checklist of Pending Tests */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">
                      Pending Investigations ({selectedItems.length}/{candidateItems.length} selected)
                    </span>
                    {candidateItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        className="text-primary hover:underline font-bold text-[11px]"
                      >
                        {selectedItems.length === candidateItems.length ? "Deselect All" : "Select All"}
                      </button>
                    )}
                  </div>

                  <div className="border rounded-xl divide-y divide-border/60 max-h-48 overflow-y-auto bg-background/50">
                    {candidateItems.length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted-foreground">
                        <Building2 className="w-6 h-6 mx-auto mb-1 opacity-30 text-muted-foreground" />
                        No unpaid outsourced tests pending for <span className="font-bold text-foreground">{selectedCenter}</span>.
                      </div>
                    ) : (
                      candidateItems.map((item) => {
                        const isChecked = !deselectedItemIds.has(item.id);
                        return (
                          <div
                            key={item.id}
                            onClick={() => toggleItemSelection(item.id)}
                            className={`p-2.5 flex items-center justify-between text-xs cursor-pointer hover:bg-muted/40 transition-colors ${
                              isChecked ? "bg-muted/20" : "opacity-60"
                            }`}
                            data-testid={`cashout-row-${item.id}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleItemSelection(item.id)}
                                className="rounded text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                              />
                              <div>
                                <div className="flex items-center gap-1.5 font-bold text-foreground">
                                  <span>{item.testName}</span>
                                  <Badge variant="outline" className="text-[10px] py-0 px-1 font-mono">
                                    #{item.tokenNumber}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  {item.patient.fullName} {item.patient.phone ? `• ${item.patient.phone}` : ""}
                                </p>
                              </div>
                            </div>

                            <div className="text-right">
                              <p className="font-black text-cyan-600">
                                Rs. {item.basePrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </p>
                              <span className="text-[10px] text-emerald-600 font-medium" data-testid={`cashout-commission-${item.id}`}>
                                Profit: +Rs. {item.hospitalCommission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                {item.commissionType && (item.commissionType.toUpperCase() === "PERCENT" || item.commissionType.toUpperCase() === "PERCENTAGE") ? (
                                  <span className="text-muted-foreground ml-1">
                                    ({item.commissionRate !== undefined ? item.commissionRate : ((item.hospitalCommission / (item.basePrice || 1)) * 100).toFixed(0)}%)
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground ml-1">(Flat)</span>
                                )}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 4. Notes & Courier / Reference */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Notes / Courier Receipt / Invoice Ref</Label>
                  <Input
                    placeholder="e.g. Courier Receipt #AS-98124, Disbursed to Rider Kamal"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="h-9 text-xs"
                    data-testid="input-cashout-notes"
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer Actions */}
          {!activeVoucher && (
            <div className="p-4 border-t bg-muted/10 flex items-center justify-between shrink-0 mt-auto">
              <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmCashout}
                disabled={isSubmitting || selectedItems.length === 0 || totals.actualCost <= 0}
                data-testid="confirm-cashout-btn"
                className="gap-2 font-bold bg-cyan-600 hover:bg-cyan-700 text-white shadow-md"
              >
                <DollarSign className="w-4 h-4" />
                {isSubmitting
                  ? "Processing..."
                  : `Disburse Rs. ${totals.actualCost.toLocaleString()} & Print Voucher`}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Hidden 80mm Thermal Receipt for react-to-print */}
      <div className="hidden">
        {activeVoucher && <OutsourceLabCashoutReceipt ref={printRef} data={activeVoucher} />}
      </div>
    </>
  );
}
