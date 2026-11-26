"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  FileText,
  Search,
  Loader2,
  Trash2,
  Plus,
  Pill,
  Clock,
  User,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  Sparkles,
  Package,
  Calendar,
  Layers,
  Save,
  Check
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  PRESCRIPTION_FREQUENCIES,
  PRESCRIPTION_ROUTES,
  DOSE_UNITS,
  getFrequencyLabel,
  getRouteLabel,
  getFrequencyBadgeClass,
  getRouteBadgeClass
} from "@/lib/prescriptionConstants";
import { calculateDispenseQuantity } from "@/lib/prescriptionUtils";

interface PrescriptionItem {
  id?: string;
  prescriptionId?: string;
  medicineId?: string | null;
  drugName: string;
  strength?: string | null;
  dosageAmount?: string | null;
  doseUnit?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  route?: string | null;
  duration?: string | null;
  startDate?: string | null;
  instructions?: string | null;
  quantity?: number | null;
  dispenseQty: number;
  status?: string;
  medicine?: {
    id: string;
    name: string;
    stockBatches?: any[];
  } | null;
}

interface Prescription {
  id: string;
  patientId: string;
  patientName: string;
  patientAge?: number | string | null;
  patientPhone?: string | null;
  doctorId: string;
  doctorName: string;
  visitId?: string | null;
  bookingReference?: string | null;
  diagnosis?: string | null;
  clinicalNotes?: string | null;
  status: string;
  createdAt: string;
  items: PrescriptionItem[];
}

export default function PharmacistPrescriptionPage() {
  const router = useRouter();
  const { user, token } = useAuth();

  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [selectedRx, setSelectedRx] = useState<Prescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "DISPENSED">("PENDING");

  // Catalog medicines for inventory search
  const [catalogMedicines, setCatalogMedicines] = useState<any[]>([]);
  const [drugSearchQuery, setDrugSearchQuery] = useState("");
  const [isDrugDropdownOpen, setIsDrugDropdownOpen] = useState(false);

  // Medication Adder Form State
  const [medName, setMedName] = useState("");
  const [selectedMedId, setSelectedMedId] = useState<string | null>(null);
  const [strength, setStrength] = useState("");
  const [route, setRoute] = useState("ORAL");
  const [frequency, setFrequency] = useState("OD");
  const [doseAmount, setDoseAmount] = useState("1");
  const [doseUnit, setDoseUnit] = useState("tablet(s)");
  const [duration, setDuration] = useState("3 days");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [overrideQty, setOverrideQty] = useState("");
  const [instructions, setInstructions] = useState("");

  const apiFetch = async (url: string, options: RequestInit = {}) => {
    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("token") : "");
    return fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${activeToken}`,
        "Content-Type": "application/json"
      }
    });
  };

  const fetchPrescriptions = async () => {
    try {
      setLoading(true);
      const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions?limit=100`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.data || [];
        setPrescriptions(list);
        if (list.length > 0) {
          // Keep current selection if valid, else pick first pending
          setSelectedRx((prev) => {
            if (prev) {
              const fresh = list.find((p: any) => p.id === prev.id);
              if (fresh) return fresh;
            }
            const firstPending = list.find((p: any) => p.status === "PENDING") || list[0];
            return firstPending;
          });
        }
      }
    } catch (e) {
      console.error("Failed to load prescriptions", e);
      toast.error("Failed to load prescriptions.");
    } finally {
      setLoading(false);
    }
  };

  const fetchCatalog = async () => {
    try {
      const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines?limit=1000`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.data || [];
        setCatalogMedicines(list);
      }
    } catch (e) {
      console.error("Failed to load catalog", e);
    }
  };

  useEffect(() => {
    fetchPrescriptions();
    fetchCatalog();
  }, []);

  // Filtered prescription list on the left
  const filteredPrescriptions = useMemo(() => {
    return prescriptions.filter((rx) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        rx.patientName?.toLowerCase().includes(q) ||
        rx.patientPhone?.includes(q) ||
        rx.doctorName?.toLowerCase().includes(q) ||
        rx.bookingReference?.toLowerCase().includes(q) ||
        rx.id.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "PENDING" && rx.status === "PENDING") ||
        (statusFilter === "DISPENSED" && rx.status === "DISPENSED");

      return matchesSearch && matchesStatus;
    });
  }, [prescriptions, searchQuery, statusFilter]);

  // Inventory matches for medication name input
  const inventoryMatches = useMemo(() => {
    if (!drugSearchQuery.trim()) return [];
    const q = drugSearchQuery.toLowerCase().trim();
    return catalogMedicines
      .filter((m) => m.name.toLowerCase().includes(q) || (m.genericName && m.genericName.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [catalogMedicines, drugSearchQuery]);

  // Calculate dispense quantity dynamically based on adder inputs
  const calculatedDispenseQty = useMemo(() => {
    return calculateDispenseQuantity({
      dosageAmount: doseAmount,
      frequency,
      duration,
      quantity: overrideQty ? parseInt(overrideQty, 10) : undefined
    });
  }, [doseAmount, frequency, duration, overrideQty]);

  // Handle selecting a medicine from the inventory dropdown
  const handleSelectInventoryMed = (med: any) => {
    setMedName(med.name);
    setSelectedMedId(med.id);
    setDrugSearchQuery(med.name);
    setIsDrugDropdownOpen(false);
    if (med.strength) setStrength(med.strength);
    if (med.unit) {
      if (med.unit.toLowerCase().includes("tab")) setDoseUnit("tablet(s)");
      else if (med.unit.toLowerCase().includes("cap")) setDoseUnit("capsule(s)");
      else if (med.unit.toLowerCase().includes("ml")) setDoseUnit("ml");
    }
  };

  // Add medicine to active prescription's medication list
  const handleAddMedicineToList = () => {
    if (!selectedRx) {
      toast.error("Please select a prescription from the left queue first.");
      return;
    }
    const finalDrugName = medName.trim() || drugSearchQuery.trim();
    if (!finalDrugName) {
      toast.error("Medication Name is required.");
      return;
    }

    const finalDispense = overrideQty ? parseInt(overrideQty, 10) : calculatedDispenseQty;
    if (isNaN(finalDispense) || finalDispense <= 0) {
      toast.error("Valid dispense quantity is required.");
      return;
    }

    const newItem: PrescriptionItem = {
      medicineId: selectedMedId,
      drugName: finalDrugName,
      strength: strength.trim() || null,
      dosageAmount: doseAmount.trim() || "1",
      doseUnit: doseUnit || "tablet(s)",
      dosage: `${doseAmount} ${doseUnit}`,
      frequency,
      route,
      duration,
      startDate,
      instructions: instructions.trim() || null,
      dispenseQty: finalDispense,
      quantity: finalDispense,
      status: "ACTIVE"
    };

    setSelectedRx((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: [...prev.items, newItem]
      };
    });

    toast.success(`Added ${finalDrugName} to list.`);

    // Reset adder form for next drug
    setMedName("");
    setSelectedMedId(null);
    setDrugSearchQuery("");
    setStrength("");
    setOverrideQty("");
    setInstructions("");
  };

  // Remove a medication from the active prescription's list
  const handleRemoveItem = (index: number) => {
    if (!selectedRx) return;
    setSelectedRx((prev) => {
      if (!prev) return prev;
      const updated = [...prev.items];
      updated.splice(index, 1);
      return { ...prev, items: updated };
    });
  };

  // Save the modified prescription to Backend
  const handleSavePrescription = async () => {
    if (!selectedRx) return;

    if (selectedRx.status === "DISPENSED") {
      toast.error("Cannot edit a prescription that has already been dispensed.");
      return;
    }

    try {
      setIsSaving(true);
      const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${selectedRx.id}`, {
        method: "PUT",
        body: JSON.stringify({
          diagnosis: selectedRx.diagnosis,
          clinicalNotes: selectedRx.clinicalNotes,
          items: selectedRx.items
        })
      });

      if (res.ok) {
        const updated = await res.json();
        toast.success("Prescription updated successfully. Ready for Front Desk Checkout.");
        // Update local list
        setPrescriptions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setSelectedRx(updated);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save prescription.");
      }
    } catch (e) {
      console.error("Save Rx error", e);
      toast.error("Failed to connect to server.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-56px)] bg-background text-foreground overflow-hidden">
      {/* Top Command Bar */}
      <div className="h-14 border-b border-border bg-card px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push("/frontdesk")}
            className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Dashboard
          </Button>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Pill className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-foreground leading-none">
                Pharmacy Command · Prescription Management
              </h1>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Review, configure clinical dosages & update prescriptions for Front Desk checkout
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs bg-muted/40 gap-1.5 py-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {prescriptions.filter((p) => p.status === "PENDING").length} Pending Checkout
          </Badge>
          <Button variant="outline" size="sm" onClick={fetchPrescriptions} disabled={loading} className="h-8 gap-1.5 text-xs">
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT COLUMN: PRESCRIPTIONS QUEUE (30% - 350px min) */}
        <div className="w-80 md:w-96 border-r border-border bg-card/40 flex flex-col shrink-0 overflow-hidden">
          {/* Search & Status Filters */}
          <div className="p-3 border-b border-border space-y-2 bg-card">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search patient, phone, doctor, token..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-background"
                data-testid="pharmacist-rx-search"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(["PENDING", "DISPENSED", "ALL"] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "flex-1 py-1 text-[11px] font-semibold rounded-md transition-colors",
                    statusFilter === st
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/50 text-muted-foreground hover:bg-muted"
                  )}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Prescriptions List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-2" data-testid="pharmacist-rx-list">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading prescriptions...</span>
              </div>
            ) : filteredPrescriptions.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-muted-foreground text-center p-4">
                <FileText className="w-8 h-8 stroke-1 text-muted-foreground/40 mb-1" />
                <p className="text-xs font-semibold">No prescriptions found</p>
                <p className="text-[11px] text-muted-foreground/70">Try adjusting your search query or filter</p>
              </div>
            ) : (
              filteredPrescriptions.map((rx) => {
                const isSelected = selectedRx?.id === rx.id;
                return (
                  <div
                    key={rx.id}
                    onClick={() => setSelectedRx(rx)}
                    data-testid={`rx-card-${rx.id}`}
                    className={cn(
                      "p-3 rounded-xl border text-left cursor-pointer transition-all space-y-1.5",
                      isSelected
                        ? "bg-primary/10 border-primary ring-1 ring-primary shadow-xs"
                        : "bg-card hover:bg-muted/50 border-border"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-xs text-foreground truncate" title={rx.patientName}>
                        {rx.patientName}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] px-1.5 py-0 font-semibold uppercase tracking-wider shrink-0",
                          rx.status === "DISPENSED"
                            ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                        )}
                      >
                        {rx.status}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Dr. {rx.doctorName || "General"}</span>
                      {rx.patientAge && <span>• {rx.patientAge}y</span>}
                      {rx.patientPhone && <span>• {rx.patientPhone}</span>}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-muted-foreground/80 pt-1 border-t border-border/40">
                      <span>Token / Ref: {rx.bookingReference || rx.id.slice(0, 8)}</span>
                      <span>{rx.items?.length || 0} meds</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: WORKSPACE (70%) */}
        {selectedRx ? (
          <div className="flex-1 flex flex-col overflow-hidden bg-background">
            {/* Selected Prescription Header Info */}
            <div className="p-3.5 border-b border-border bg-card/60 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-foreground">{selectedRx.patientName}</h2>
                    {selectedRx.patientAge && (
                      <span className="text-xs text-muted-foreground">({selectedRx.patientAge} yrs)</span>
                    )}
                    {selectedRx.patientPhone && (
                      <span className="text-xs text-muted-foreground font-mono">• {selectedRx.patientPhone}</span>
                    )}
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {selectedRx.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                    <span>Prescribed by: <strong className="text-foreground">Dr. {selectedRx.doctorName}</strong></span>
                    <span>• Visit Ref: <strong className="font-mono text-foreground">{selectedRx.bookingReference || selectedRx.id.slice(0, 8)}</strong></span>
                    {selectedRx.diagnosis && (
                      <span className="text-blue-600 dark:text-blue-400 font-medium">• Diagnosis: {selectedRx.diagnosis}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  id="btn-save-pharmacist-rx"
                  data-testid="btn-save-pharmacist-rx"
                  onClick={handleSavePrescription}
                  disabled={isSaving || selectedRx.status === "DISPENSED"}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 gap-1.5 shadow-sm"
                >
                  {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Prescription
                </Button>
              </div>
            </div>

            {/* Scrollable Center: Top Row Table + 2nd Row Adder Form */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* TOP ROW: CURRENT MEDICINES IN PRESCRIPTION */}
              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs">
                <div className="p-3 border-b border-border bg-muted/30 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Pill className="w-4 h-4 text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Prescribed Medications ({selectedRx.items.length})
                    </h3>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Items will be billed at Front Desk POS upon checkout
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Medication Name</th>
                        <th className="py-2.5 px-3 font-semibold">Strength & Route</th>
                        <th className="py-2.5 px-3 font-semibold">Frequency & Duration</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Dose / Admin</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Dispense Qty</th>
                        <th className="py-2.5 px-3 font-semibold">Instructions</th>
                        <th className="py-2.5 px-3 font-semibold text-right w-12">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {selectedRx.items.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-muted-foreground">
                            <p className="font-medium text-xs">No medications in this prescription yet.</p>
                            <p className="text-[11px] mt-0.5">Use the clinical form below to add medicines.</p>
                          </td>
                        </tr>
                      ) : (
                        selectedRx.items.map((item, idx) => (
                          <tr key={idx} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-foreground">{item.drugName}</div>
                              {item.medicineId && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                  <Package className="w-3 h-3" /> Linked to Pharmacy Stock
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div>{item.strength || "Standard"}</div>
                              <span className={cn("text-[10px] px-1.5 py-0.2 rounded font-medium", getRouteBadgeClass(item.route))}>
                                {getRouteLabel(item.route)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={cn("text-[10px] px-1.5 py-0.2 rounded font-semibold", getFrequencyBadgeClass(item.frequency))}>
                                {getFrequencyLabel(item.frequency)}
                              </span>
                              <div className="text-[11px] text-muted-foreground mt-0.5">{item.duration || "N/A"}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-medium">
                              {item.dosageAmount || item.dosage || "1"} {item.doseUnit || "tablet(s)"}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <Badge variant="secondary" className="font-bold text-xs px-2 py-0.5">
                                {item.dispenseQty || item.quantity || 1} units
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3 text-muted-foreground max-w-xs truncate" title={item.instructions || ""}>
                              {item.instructions || "—"}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleRemoveItem(idx)}
                                disabled={selectedRx.status === "DISPENSED"}
                                className="h-7 w-7 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2ND ROW: CLINICAL MEDICATION ADDER FORM */}
              <div className="bg-card border border-border rounded-xl p-4 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Add Medication to Prescription (Handwritten & Clinical Entry)
                    </h3>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-medium">
                    Configure clinical schedule & dosage
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Medication Name * with inventory search */}
                  <div className="space-y-1 relative">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      Medication Name <span className="text-red-500">*</span>
                    </label>
                    <Input
                      id="pharmacist-med-name"
                      placeholder="Type drug name or search pharmacy inventory (e.g. Paracetamol)..."
                      value={drugSearchQuery}
                      onChange={(e) => {
                        setDrugSearchQuery(e.target.value);
                        setMedName(e.target.value);
                        setIsDrugDropdownOpen(true);
                      }}
                      onFocus={() => setIsDrugDropdownOpen(true)}
                      className="h-9 text-xs bg-background"
                      data-testid="input-pharmacist-med-name"
                    />

                    {isDrugDropdownOpen && inventoryMatches.length > 0 && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-popover border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto py-1">
                        {inventoryMatches.map((med) => {
                          const totalStock = med.stockBatches?.reduce((s: number, b: any) => s + (b.currentQuantity || 0), 0) || 0;
                          return (
                            <div
                              key={med.id}
                              onMouseDown={() => handleSelectInventoryMed(med)}
                              className="px-3 py-2 text-xs hover:bg-muted cursor-pointer flex items-center justify-between border-b last:border-0"
                            >
                              <div>
                                <div className="font-semibold text-foreground">{med.name}</div>
                                <div className="text-[10px] text-muted-foreground">{med.genericName || "Standard Formulation"}</div>
                              </div>
                              <div className="text-right">
                                <span className="font-bold text-primary">LKR {med.stockBatches?.find((b: any) => (b.currentQuantity ?? 0) > 0)?.unitPrice || med.stockBatches?.[0]?.unitPrice || med.retailPrice || med.price || 0}</span>
                                <div className="text-[10px] text-muted-foreground">In Stock: {totalStock}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Strength */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Strength
                    </label>
                    <Input
                      id="pharmacist-med-strength"
                      placeholder="e.g. 500mg, 10mg, 2.5ml"
                      value={strength}
                      onChange={(e) => setStrength(e.target.value)}
                      className="h-9 text-xs bg-background"
                      data-testid="input-pharmacist-med-strength"
                    />
                  </div>

                  {/* Route of Administration * */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      Route of Administration <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="pharmacist-med-route"
                      value={route}
                      onChange={(e) => setRoute(e.target.value)}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                      data-testid="select-pharmacist-med-route"
                    >
                      {PRESCRIPTION_ROUTES.map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  {/* Prescription Frequency * */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      Prescription Frequency <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="pharmacist-med-frequency"
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value)}
                      className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                      data-testid="select-pharmacist-med-frequency"
                    >
                      {PRESCRIPTION_FREQUENCIES.map((f) => (
                        <option key={f.code} value={f.code}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Dose Per Administration * */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                      Dose Per Administration <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-1.5">
                      <Input
                        id="pharmacist-med-dose-amount"
                        type="number"
                        placeholder="1"
                        value={doseAmount}
                        onChange={(e) => setDoseAmount(e.target.value)}
                        className="h-9 text-xs bg-background w-20"
                        data-testid="input-pharmacist-med-dose"
                      />
                      <select
                        id="pharmacist-med-dose-unit"
                        value={doseUnit}
                        onChange={(e) => setDoseUnit(e.target.value)}
                        className="flex-1 h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {DOSE_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Duration
                    </label>
                    <Input
                      id="pharmacist-med-duration"
                      placeholder="e.g. 3 days"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className="h-9 text-xs bg-background"
                      data-testid="input-pharmacist-med-duration"
                    />
                  </div>

                  {/* Start Date */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Start Date
                    </label>
                    <Input
                      id="pharmacist-med-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-9 text-xs bg-background"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                  {/* Calculated Dispense Quantity Indicator */}
                  <div className="p-2.5 rounded-lg border border-primary/30 bg-primary/5 space-y-0.5">
                    <div className="text-xs font-bold text-foreground">
                      Calculated Dispense Quantity:{" "}
                      <span className="text-primary font-extrabold">{calculatedDispenseQty} units</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">Standard clinical duration schedule.</div>
                  </div>

                  {/* Override Qty */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Override Qty
                    </label>
                    <Input
                      id="pharmacist-med-override-qty"
                      type="number"
                      placeholder="Auto"
                      value={overrideQty}
                      onChange={(e) => setOverrideQty(e.target.value)}
                      className="h-9 text-xs bg-background"
                      data-testid="input-pharmacist-override-qty"
                    />
                  </div>

                  {/* Add to List Button */}
                  <div className="pt-4">
                    <Button
                      id="btn-add-medicine-to-list"
                      data-testid="btn-add-medicine-to-list"
                      type="button"
                      onClick={handleAddMedicineToList}
                      className="w-full h-9 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs gap-1.5 shadow-sm"
                    >
                      <Plus className="w-4 h-4" /> Add to List
                    </Button>
                  </div>
                </div>

                {/* Clinical / Patient Instructions */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Clinical / Patient Instructions
                  </label>
                  <Input
                    id="pharmacist-med-instructions"
                    placeholder="e.g. Take after food with warm water, avoid dairy"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="h-9 text-xs bg-background"
                    data-testid="input-pharmacist-med-instructions"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-8">
            <Pill className="w-12 h-12 stroke-1 text-muted-foreground/30 mb-3" />
            <h3 className="text-base font-bold text-foreground">No Prescription Selected</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm text-center">
              Please select a prescription from the queue on the left to review its medications and add new clinical items.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

