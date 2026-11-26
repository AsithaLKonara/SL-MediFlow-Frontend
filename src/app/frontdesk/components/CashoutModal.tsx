"use client";

import { useState, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { useShift } from "../hooks/useShift";
import { Banknote, Printer, CheckCircle2, AlertTriangle, ArrowDownCircle } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { CashoutVoucherReceipt, CashoutVoucherData } from "./PrintTemplates/CashoutVoucherReceipt";

interface CashoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const CATEGORIES = [
  "Cashout / Safe Drop",
  "Petty Cash",
  "Medical Supplies",
  "Office / Stationery Supplies",
  "Maintenance & Repairs",
  "Refreshments & Water",
  "Courier & Transport",
  "Other Cash Drawer Expense"
];

export function CashoutModal({ isOpen, onClose, onSuccess }: CashoutModalProps) {
  const { token, user } = useAuth();
  const { shift } = useShift();

  const [category, setCategory] = useState("Cashout / Safe Drop");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [voucherData, setVoucherData] = useState<CashoutVoucherData | null>(null);

  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Cashout_Voucher_${voucherData?.receiptNumber || "SLMF"}`,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!shift || !shift.isOpen) {
      toast.error("You must have an OPEN shift to record a cashout or drawer expense.");
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error("Please enter a valid amount greater than 0.");
      return;
    }

    if (!description.trim()) {
      toast.error("Please provide a reason or description for this cashout.");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/cashout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          category,
          amount: numAmount,
          description: description.trim(),
          paymentMethod
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to record cashout");
      }

      toast.success("Cashout recorded successfully.");
      
      const vData: CashoutVoucherData = {
        receiptNumber: json.data?.receiptNumber || `EXP-${Date.now()}`,
        category,
        amount: numAmount,
        description: description.trim(),
        paymentMethod: paymentMethod === "CASH" ? "CASH (Drawer)" : paymentMethod,
        cashierName: user?.fullName || "Cashier",
        shiftRef: shift.id ? `SH-${shift.id.slice(0, 8).toUpperCase()}` : undefined,
        timestamp: new Date().toLocaleString("en-GB")
      };

      setVoucherData(vData);

      // Reset form
      setAmount("");
      setDescription("");
      setCategory("Cashout / Safe Drop");

      if (onSuccess) onSuccess();

      // Trigger auto-print preview after short delay
      setTimeout(() => {
        handlePrint();
      }, 350);

    } catch (err: any) {
      console.error("Cashout error:", err);
      toast.error(err.message || "Failed to record cashout");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setVoucherData(null);
    onClose();
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-bold">
              <ArrowDownCircle className="w-5 h-5 text-amber-500" />
              {voucherData ? "Cashout Voucher Ready" : "Record Cashout / Expense"}
            </DialogTitle>
          </DialogHeader>

          {voucherData ? (
            <div className="space-y-4 py-2">
              <div className="flex flex-col items-center justify-center p-6 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mb-2" />
                <h3 className="text-lg font-bold text-foreground">Cashout Recorded</h3>
                <p className="text-sm font-mono text-muted-foreground mt-0.5">{voucherData.receiptNumber}</p>
                <div className="mt-3 text-2xl font-black text-foreground">
                  Rs. {voucherData.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Deducted from drawer expected cash balance.</p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button variant="outline" onClick={handleClose} className="flex-1">
                  Done
                </Button>
                <Button onClick={() => handlePrint()} className="flex-1 gap-2 bg-primary text-primary-foreground">
                  <Printer className="w-4 h-4" /> Print Voucher
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 py-2">
              {/* Active Shift Info */}
              <div className="p-3 bg-muted/60 rounded-lg flex items-center justify-between text-xs">
                <div>
                  <span className="text-muted-foreground">Active Cashier: </span>
                  <span className="font-semibold text-foreground">{user?.fullName || "Staff"}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="font-mono text-muted-foreground">
                    {shift?.id ? `SH-${shift.id.slice(0, 8).toUpperCase()}` : "Active Shift"}
                  </span>
                </div>
              </div>

              {!shift?.isOpen && (
                <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950 dark:text-rose-300 rounded-lg text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>No active drawer shift open. Please start a shift before performing cashouts.</span>
                </div>
              )}

              {/* Category */}
              <div className="space-y-1.5">
                <Label htmlFor="category" className="text-xs font-semibold">Expense Category *</Label>
                <Select value={category} onValueChange={(val) => setCategory(val || CATEGORIES[0])}>
                  <SelectTrigger id="category">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Amount */}
              <div className="space-y-1.5">
                <Label htmlFor="amount" className="text-xs font-semibold">Amount (LKR) *</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-muted-foreground font-semibold">Rs.</span>
                  <Input
                    id="amount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="pl-10 text-base font-semibold"
                    required
                    autoFocus
                  />
                </div>
              </div>

              {/* Reason / Description */}
              <div className="space-y-1.5">
                <Label htmlFor="description" className="text-xs font-semibold">Reason / Description *</Label>
                <Textarea
                  id="description"
                  placeholder="e.g. Cash drop to hospital safe, Bought cleaning supplies, Water bottle refill..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  required
                />
              </div>

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || !shift?.isOpen}
                  className="bg-amber-600 hover:bg-amber-700 text-white gap-2"
                >
                  <Banknote className="w-4 h-4" />
                  {isSubmitting ? "Recording..." : "Record Cashout"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Hidden printable voucher */}
      <div className="hidden">
        {voucherData && (
          <CashoutVoucherReceipt ref={printRef} data={voucherData} />
        )}
      </div>
    </>
  );
}

