"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Printer,
  CheckCircle,
  AlertTriangle,
  FileText,
  Clock,
  User,
  Stethoscope,
  ShoppingBag,
  Info,
  FlaskConical,
  Activity,
  Check,
  X,
  Plus,
  Search,
  Loader2,
  Pencil,
  Trash2
} from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/AuthProvider";
import { CartItem, RxMetaPayload } from "../hooks/useCartSync";
import { ExternalPrescriptionReceipt, ExternalPrescriptionMed } from "./PrintTemplates/ExternalPrescriptionReceipt";
import { PrescriptionReceipt } from "./PrintTemplates/PrescriptionReceipt";
import {
  calculateDispenseQuantity,
  calculateStockUnits,
  formatDispenseLabel,
  isSyrupMedication,
  getSyrupPerMlPrice,
  calculateSyrupLineItem,
  formatMedicationUnitPrice,
} from "@/lib/prescriptionUtils";
import {
  PRESCRIPTION_ROUTES,
  PRESCRIPTION_FREQUENCIES,
  DOSE_UNITS,
  getRouteLabel,
  getFrequencyLabel
} from "@/lib/prescriptionConstants";
import { triggerPrinterAutoCut } from "@/lib/printerAutoCut";

export interface PrescriptionItem {
  id: string;
  medicineId: string | null;
  drugName: string;
  strength?: string;
  route?: string;
  dosageAmount?: string;
  doseUnit?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  quantity?: number;
  instructions?: string;
  dispenseQty: number | null;
  totalStock?: number;
  unitPrice?: number;
  medicine?: {
    id: string;
    name: string;
    unit?: string;
    form?: string;
    packSize?: number;
    stockBatches?: { unitPrice: number; currentQuantity?: number }[];
  } | null;
}

export interface Prescription {
  id: string;
  patientName: string;
  patientAge?: string | number;
  patientPhone?: string;
  doctorName: string;
  diagnosis?: string;
  createdAt: string;
  status: string;
  items: PrescriptionItem[];
  labRequests?: { id: string; tests: string[] }[];
  visitId?: string;
  patientId?: string;
  bookingReference?: string | null;
  doctor?: any;
  consultationPaid?: boolean;
  consultationFee?: number;
}

interface FrontdeskRxEditModalProps {
  prescription: Prescription | null;
  isOpen: boolean;
  onClose: () => void;
  onSendToPOS: (
    items: CartItem[],
    rxId: string,
    doctor?: any,
    consultationPaid?: boolean,
    visitId?: string,
    patientId?: string,
    meta?: RxMetaPayload
  ) => void;
  isInPos: boolean;
}

export function FrontdeskRxEditModal({
  prescription,
  isOpen,
  onClose,
  onSendToPOS,
  isInPos
}: FrontdeskRxEditModalProps) {
  const [selectedHospitalIds, setSelectedHospitalIds] = useState<Set<string>>(new Set());
  const [draftInvoice, setDraftInvoice] = useState<any>(null);
  const [isLoadingInvoice, setIsLoadingInvoice] = useState(false);
  const { token } = useAuth();
  const [currentItems, setCurrentItems] = useState<PrescriptionItem[]>([]);
  const [catalogMedicines, setCatalogMedicines] = useState<any[]>([]);

  // Add Medicine Form State
  const [isAddMedOpen, setIsAddMedOpen] = useState(false);
  const [isSubmittingItem, setIsSubmittingItem] = useState(false);
  const [itemForm, setItemForm] = useState({
    medicineId: "" as string | null,
    drugName: "",
    strength: "",
    route: "ORAL",
    frequency: "OD",
    dosageAmount: "1",
    doseUnit: "tablet(s)",
    duration: "3 days",
    startDate: new Date().toISOString().split("T")[0],
    quantity: "", // Override Qty
    instructions: ""
  });
  const [isDrugDropdownOpen, setIsDrugDropdownOpen] = useState(false);

  // Edit Medicine Form State
  const [editingItem, setEditingItem] = useState<PrescriptionItem | null>(null);
  const [isEditMedOpen, setIsEditMedOpen] = useState(false);
  const [isUpdatingItem, setIsUpdatingItem] = useState(false);
  const [editForm, setEditForm] = useState({
    drugName: "",
    strength: "",
    route: "ORAL",
    frequency: "OD",
    dosageAmount: "1",
    doseUnit: "tablet(s)",
    duration: "3 days",
    quantity: "",
    instructions: ""
  });

  // Sync current items whenever modal opens or prescription changes
  useEffect(() => {
    if (prescription?.items) {
      setCurrentItems(prescription.items);
    } else {
      setCurrentItems([]);
    }
  }, [prescription, isOpen]);

  // Load pharmacy catalog medicines for autocomplete search
  useEffect(() => {
    if (!isOpen) return;
    const activeToken = token;
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines?limit=1000`, {
      headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {}
    })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        const meds = data?.data || data || [];
        setCatalogMedicines(meds);
      })
      .catch(e => console.error("Error loading pharmacy catalog in Rx modal:", e));
  }, [isOpen]);

  // Print refs
  const externalPrintRef = useRef<HTMLDivElement>(null);
  const hospitalPrintRef = useRef<HTMLDivElement>(null);
  const fullPrintRef = useRef<HTMLDivElement>(null);

  const printExternal = useReactToPrint({
    contentRef: externalPrintRef,
    documentTitle: `External_Rx_${prescription?.patientName || "Patient"}`,
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  const printHospital = useReactToPrint({
    contentRef: hospitalPrintRef,
    documentTitle: `Hospital_Rx_${prescription?.patientName || "Patient"}`,
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  const printFull = useReactToPrint({
    contentRef: fullPrintRef,
    documentTitle: `Full_Rx_${prescription?.patientName || "Patient"}`,
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  // Fetch visit draft invoice (for lab tests and extra services under the master barcode)
  const fetchDraftInvoice = useCallback(async () => {
    if (!prescription?.visitId) {
      setDraftInvoice(null);
      return;
    }

    setIsLoadingInvoice(true);
    try {
      const activeToken = token;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/billing/invoices?visitId=${prescription.visitId}`, {
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.status === "DRAFT") {
          setDraftInvoice(data);
        }
      }
    } catch (err) {
      console.error("Failed to fetch visit invoice in Rx modal:", err);
    } finally {
      setIsLoadingInvoice(false);
    }
  }, [prescription?.visitId, token]);

  useEffect(() => {
    if (!isOpen) return;
    fetchDraftInvoice();
  }, [isOpen, fetchDraftInvoice]);

  // Segregate items into Hospital In-Stock vs External / Non-Inventory
  const { hospitalItems, externalItems } = useMemo(() => {
    if (!currentItems || currentItems.length === 0) return { hospitalItems: [], externalItems: [] };

    const hospital: PrescriptionItem[] = [];
    const external: PrescriptionItem[] = [];

    for (const item of currentItems) {
      const stock = item.totalStock ?? (
        item.medicine?.stockBatches?.reduce(
          (sum: number, b: any) => sum + (b.currentQuantity || 0),
          0
        ) ?? 0
      );

      const hasMedicine = Boolean(item.medicineId && item.medicine);
      const isAvailableInHospital = hasMedicine && stock > 0;

      if (isAvailableInHospital) {
        hospital.push({ ...item, totalStock: stock });
      } else {
        external.push({ ...item, totalStock: stock });
      }
    }

    return { hospitalItems: hospital, externalItems: external };
  }, [currentItems]);

  // Reset selected hospital items when modal opens or items change
  useEffect(() => {
    if (hospitalItems.length > 0 && isOpen) {
      setSelectedHospitalIds(prev => {
        const next = new Set(prev);
        hospitalItems.forEach(i => next.add(i.id));
        return next;
      });
    }
  }, [isOpen, hospitalItems]);

  const toggleHospitalItem = (id: string) => {
    setSelectedHospitalIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAllHospital = () => {
    setSelectedHospitalIds(new Set(hospitalItems.map(i => i.id)));
  };

  const deselectAllHospital = () => {
    setSelectedHospitalIds(new Set());
  };

  // Consultation and service totals
  const doctorFee = prescription?.consultationFee ?? prescription?.doctor?.consultationFee ?? 2500;
  const hasDraftConsultation = draftInvoice?.lineItems?.some(
    (li: any) => li.department === "CONSULTATION"
  );
  const isConsultationPaid = !hasDraftConsultation && Boolean(prescription?.consultationPaid);
  const consultFeeAmount = isConsultationPaid ? 0 : doctorFee;

  // Lab tests and services from draft invoice or prescription
  const invoiceLabItems = (draftInvoice?.lineItems || []).filter((li: any) => li.department === "LAB");
  const invoiceServiceItems = (draftInvoice?.lineItems || []).filter((li: any) => li.department === "SERVICE" || li.department === "EXTRA_SERVICE");
  
  const selectedPharmacyItems = hospitalItems.filter(i => selectedHospitalIds.has(i.id));
  const pharmacySubtotal = selectedPharmacyItems.reduce((sum, item) => {
    const activeBatches = (item.medicine?.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
    const bottlePrice = (item.unitPrice && item.unitPrice > 0)
      ? item.unitPrice
      : (activeBatches.length > 0 ? activeBatches[0].unitPrice : (item.medicine?.stockBatches?.[0]?.unitPrice ?? (item.medicine as any)?.retailPrice ?? 0));
    const doseQty = item.dispenseQty || calculateDispenseQuantity(item) || 1;
    const packSize = item.medicine?.packSize ?? 1;
    const isSyrup = isSyrupMedication({
      form: item.medicine?.form,
      unit: item.medicine?.unit,
      doseUnit: item.doseUnit,
      packSize,
    });
    if (isSyrup) {
      const lineItem = calculateSyrupLineItem(doseQty, bottlePrice, packSize);
      return sum + lineItem.lineTotal;
    }
    const stockQty = calculateStockUnits(doseQty, packSize);
    return sum + (bottlePrice * stockQty);
  }, 0);

  const labSubtotal = invoiceLabItems.reduce((sum: number, li: any) => sum + (Number(li.total) || 0), 0);
  const servicesSubtotal = invoiceServiceItems.reduce((sum: number, li: any) => sum + (Number(li.total) || 0), 0);
  const totalHospitalEstimate = pharmacySubtotal + consultFeeAmount + labSubtotal + servicesSubtotal;

  const handleSendSelectedToPOS = () => {
    if (!prescription) return;
    const selectedItems = hospitalItems.filter(i => selectedHospitalIds.has(i.id));

    const cartItems: CartItem[] = selectedItems.map(item => {
      const activeBatches = (item.medicine?.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
    const bottlePrice = (item.unitPrice && item.unitPrice > 0)
      ? item.unitPrice
      : (activeBatches.length > 0 ? activeBatches[0].unitPrice : (item.medicine?.stockBatches?.[0]?.unitPrice ?? (item.medicine as any)?.retailPrice ?? 0));
      const doseQty = item.dispenseQty || calculateDispenseQuantity(item) || 1;
      const packSize = item.medicine?.packSize ?? 1;
      const isSyrup = isSyrupMedication({
        form: item.medicine?.form,
        unit: item.medicine?.unit,
        doseUnit: item.doseUnit,
        packSize,
      });

      if (isSyrup) {
        const lineItem = calculateSyrupLineItem(doseQty, bottlePrice, packSize);
        return {
          id: item.medicine!.id,
          name: item.medicine!.name,
          qty: lineItem.volumeMl,
          price: lineItem.pricePerMl,
          dosage: item.dosage,
          frequency: item.frequency,
          duration: item.duration,
          instructions: item.instructions,
          unit: item.medicine?.unit,
          packSize,
          isSyrup: true,
          bottlePrice,
          syrupVolumeMl: lineItem.volumeMl,
          syrupPricePerMl: lineItem.pricePerMl,
          syrupLineTotal: lineItem.lineTotal,
        };
      }

      const stockQty = calculateStockUnits(doseQty, packSize, item.medicine?.unit, item.medicine?.form, item.doseUnit);
      return {
        id: item.medicine!.id,
        name: item.medicine!.name,
        qty: stockQty,
        price: bottlePrice,
        dosage: item.dosage,
        frequency: item.frequency,
        duration: item.duration,
        instructions: item.instructions,
        unit: item.medicine?.unit,
        packSize,
      };
    });

    onSendToPOS(
      cartItems,
      prescription.id,
      prescription.doctor,
      isConsultationPaid,
      prescription.visitId,
      prescription.patientId,
      {
        doctorName: prescription.doctor?.fullName || prescription.doctorName || "Doctor",
        patientName: prescription.patientName || "Walk-in",
        bookingReference: prescription.bookingReference || undefined,
        consultationFee: doctorFee,
        invoice: draftInvoice,
      }
    );

    if (cartItems.length > 0) {
      toast.success(`${cartItems.length} hospital medicine(s) and consultation fee sent to POS.`);
    } else {
      toast.success(`Consultation fee and visit services sent to POS.`);
    }

    if (externalItems.length > 0) {
      toast.info(
        `Prescription contains ${externalItems.length} external item(s). Click "Print External Prescription" to give the slip to the patient.`
      );
    }

    onClose();
  };

  // Convert external items to format expected by ExternalPrescriptionReceipt
  const externalPrintMedicines: ExternalPrescriptionMed[] = externalItems.map(i => ({
    name: i.drugName || i.medicine?.name || "Medication",
    dosage: i.dosage,
    frequency: i.frequency,
    duration: i.duration,
    instructions: i.instructions,
    qty: calculateStockUnits(i.dispenseQty || calculateDispenseQuantity(i), i.medicine?.packSize ?? 1)
  }));

  // Convert hospital items to format expected by PrescriptionReceipt
  const hospitalPrintMedicines = hospitalItems
    .filter(i => selectedHospitalIds.has(i.id))
    .map(i => ({
      name: i.drugName || i.medicine?.name || "Medication",
      dosage: i.dosage,
      frequency: i.frequency,
      duration: i.duration,
      instructions: i.instructions,
      dispenseQty: calculateStockUnits(i.dispenseQty || calculateDispenseQuantity(i) || 1, i.medicine?.packSize ?? 1),
    }));

  // All items for full print
  const fullPrintMedicines = (currentItems || []).map(i => ({
    name: i.drugName || i.medicine?.name || "Medication",
    dosage: i.dosage,
    frequency: i.frequency,
    duration: i.duration,
    instructions: i.instructions,
    dispenseQty: calculateStockUnits(i.dispenseQty || calculateDispenseQuantity(i) || 1, i.medicine?.packSize ?? 1),
  }));

  const formattedDate = prescription ? new Date(prescription.createdAt).toLocaleDateString("en-LK", {
    year: "numeric",
    month: "short",
    day: "numeric"
  }) : "";

  const formatClinicalSummary = (item: { dosage?: string; frequency?: string; duration?: string }) => {
    const parts: string[] = [];
    if (item.frequency) parts.push(item.frequency);
    if (item.dosage) parts.push(`(${item.dosage})`);
    if (item.duration) parts.push(`for ${item.duration}`);
    return parts.join(" ");
  };

  // Real-time clinical quantity calculations for the Add Medicine form
  const calculatedDoseQty = useMemo(() => {
    return calculateDispenseQuantity({
      dosageAmount: itemForm.dosageAmount,
      frequency: itemForm.frequency,
      duration: itemForm.duration,
      quantity: itemForm.quantity ? Number(itemForm.quantity) : null
    });
  }, [itemForm.dosageAmount, itemForm.frequency, itemForm.duration, itemForm.quantity]);

  const selectedCatalogMed = useMemo(() => {
    if (itemForm.medicineId) {
      return catalogMedicines.find(m => m.id === itemForm.medicineId);
    }
    if (!itemForm.drugName) return null;
    return catalogMedicines.find(m => m.name.toLowerCase() === itemForm.drugName.trim().toLowerCase());
  }, [itemForm.medicineId, itemForm.drugName, catalogMedicines]);

  const calculatedStockUnits = useMemo(() => {
    return calculateStockUnits(calculatedDoseQty, selectedCatalogMed?.packSize ?? 1, selectedCatalogMed?.unit);
  }, [calculatedDoseQty, selectedCatalogMed]);

  const handleSelectCatalogMed = (med: any) => {
    setItemForm(prev => ({
      ...prev,
      medicineId: med.id,
      drugName: med.name,
      strength: med.strength || prev.strength || "",
      doseUnit: med.unit ? `${med.unit.toLowerCase()}(s)` : prev.doseUnit
    }));
    setIsDrugDropdownOpen(false);
  };

  const handleAddItemToPrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prescription?.id) return;
    if (!itemForm.drugName.trim()) {
      toast.error("Please enter a medication name.");
      return;
    }

    try {
      setIsSubmittingItem(true);
      const activeToken = token;

      const payload = {
        drugName: itemForm.drugName.trim(),
        medicineId: itemForm.medicineId || undefined,
        strength: itemForm.strength.trim() || undefined,
        route: itemForm.route,
        frequency: itemForm.frequency,
        dosageAmount: itemForm.dosageAmount.trim() || "1",
        doseUnit: itemForm.doseUnit || "tablet(s)",
        duration: itemForm.duration.trim() || undefined,
        startDate: itemForm.startDate || undefined,
        quantity: itemForm.quantity ? parseInt(itemForm.quantity, 10) : calculatedDoseQty,
        dispenseQty: calculatedDoseQty,
        instructions: itemForm.instructions.trim() || undefined
      };

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${prescription.id}/items`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to add medication item");
      }

      const createdItem: PrescriptionItem = await res.json();
      
      // Update local state
      setCurrentItems(prev => [...prev, createdItem]);

      toast.success(`Added ${createdItem.drugName} to prescription.`);

      // Reset form
      setItemForm({
        medicineId: null,
        drugName: "",
        strength: "",
        route: "ORAL",
        frequency: "OD",
        dosageAmount: "1",
        doseUnit: "tablet(s)",
        duration: "3 days",
        startDate: new Date().toISOString().split("T")[0],
        quantity: "",
        instructions: ""
      });
      setIsAddMedOpen(false);

      // Trigger invoice recalculation
      fetchDraftInvoice();
    } catch (err: any) {
      console.error("Failed to add prescription item:", err);
      toast.error(err.message || "Failed to add medication item");
    } finally {
      setIsSubmittingItem(false);
    }
  };

  // Real-time calculations for Edit Medicine form
  const editCalculatedDoseQty = useMemo(() => {
    return calculateDispenseQuantity({
      dosageAmount: editForm.dosageAmount,
      frequency: editForm.frequency,
      duration: editForm.duration,
      quantity: editForm.quantity ? Number(editForm.quantity) : null
    });
  }, [editForm.dosageAmount, editForm.frequency, editForm.duration, editForm.quantity]);

  const editSelectedCatalogMed = useMemo(() => {
    if (editingItem?.medicineId) {
      return catalogMedicines.find(m => m.id === editingItem.medicineId);
    }
    if (!editForm.drugName) return null;
    return catalogMedicines.find(m => m.name.toLowerCase() === editForm.drugName.trim().toLowerCase());
  }, [editingItem?.medicineId, editForm.drugName, catalogMedicines]);

  const editCalculatedStockUnits = useMemo(() => {
    return calculateStockUnits(editCalculatedDoseQty, editSelectedCatalogMed?.packSize ?? 1, editSelectedCatalogMed?.unit);
  }, [editCalculatedDoseQty, editSelectedCatalogMed]);

  const handleOpenEdit = (item: PrescriptionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingItem(item);

    let defaultDosageAmount = item.dosageAmount || "1";
    let defaultDoseUnit = item.doseUnit || "tablet(s)";
    if (!item.dosageAmount && item.dosage) {
      const parts = item.dosage.trim().split(" ");
      if (parts.length > 0 && !isNaN(Number(parts[0]))) {
        defaultDosageAmount = parts[0];
        if (parts.length > 1) {
          defaultDoseUnit = parts.slice(1).join(" ");
        }
      }
    }

    setEditForm({
      drugName: item.drugName || item.medicine?.name || "",
      strength: item.strength || "",
      route: item.route || "ORAL",
      frequency: item.frequency || "OD",
      dosageAmount: defaultDosageAmount,
      doseUnit: defaultDoseUnit,
      duration: item.duration || "3 days",
      quantity: item.quantity != null ? String(item.quantity) : (item.dispenseQty != null ? String(item.dispenseQty) : ""),
      instructions: item.instructions || ""
    });
    setIsEditMedOpen(true);
  };

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !prescription?.id) return;
    if (!editForm.drugName.trim()) {
      toast.error("Please enter a medication name.");
      return;
    }

    try {
      setIsUpdatingItem(true);
      const activeToken = token;

      const payload = {
        drugName: editForm.drugName.trim(),
        strength: editForm.strength.trim() || undefined,
        route: editForm.route,
        frequency: editForm.frequency,
        dosageAmount: editForm.dosageAmount.trim() || "1",
        doseUnit: editForm.doseUnit || "tablet(s)",
        dosage: `${editForm.dosageAmount.trim() || "1"} ${editForm.doseUnit || "tablet(s)"}`,
        duration: editForm.duration.trim() || undefined,
        quantity: editForm.quantity ? parseInt(editForm.quantity, 10) : editCalculatedDoseQty,
        dispenseQty: editCalculatedDoseQty,
        instructions: editForm.instructions.trim() || undefined
      };

      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${prescription.id}/items/${editingItem.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {})
          },
          body: JSON.stringify(payload)
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to update medication item");
      }

      const updatedRaw = await res.json();
      const updatedItem: PrescriptionItem = updatedRaw?.data || updatedRaw;

      // Update local currentItems
      setCurrentItems(prev =>
        prev.map(it => (it.id === editingItem.id ? { ...it, ...updatedItem } : it))
      );

      toast.success(`Updated ${updatedItem.drugName || editForm.drugName}.`);
      setIsEditMedOpen(false);
      setEditingItem(null);

      // Trigger invoice recalculation
      fetchDraftInvoice();
    } catch (err: any) {
      console.error("Failed to update prescription item:", err);
      toast.error(err.message || "Failed to update medication item");
    } finally {
      setIsUpdatingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string, drugName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!prescription?.id) return;
    if (!confirm(`Are you sure you want to remove "${drugName}" from this prescription?`)) {
      return;
    }

    try {
      const activeToken = token;
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${prescription.id}/items/${itemId}`,
        {
          method: "DELETE",
          headers: {
            ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {})
          }
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to delete medication item");
      }

      // Remove from currentItems and selectedHospitalIds
      setCurrentItems(prev => prev.filter(it => it.id !== itemId));
      setSelectedHospitalIds(prev => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });

      toast.success(`Removed "${drugName}" from prescription.`);

      // Trigger invoice recalculation
      fetchDraftInvoice();
    } catch (err: any) {
      console.error("Failed to delete prescription item:", err);
      toast.error(err.message || "Failed to delete medication item");
    }
  };

  if (!prescription) return null;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-w-6xl w-[96vw] h-[86vh] max-h-[820px] flex flex-col p-0 overflow-hidden bg-card text-card-foreground border-border shadow-2xl">
          {/* Patient Details Header */}
          <DialogHeader className="p-4 px-6 border-b border-border bg-muted/20 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="text-lg font-bold tracking-tight text-foreground">
                    Prescription & Visit Details
                  </DialogTitle>
                  <Badge variant="outline" className="font-mono text-xs px-2 py-0.5 border-primary/30 text-primary bg-primary/5">
                    RX-{prescription.id.slice(-6).toUpperCase()}
                  </Badge>
                  {prescription.bookingReference && (
                    <Badge variant="secondary" className="font-mono text-xs px-2 py-0.5 bg-secondary text-secondary-foreground">
                      #{prescription.bookingReference}
                    </Badge>
                  )}
                  {isInPos && (
                    <Badge className="bg-emerald-600 text-white text-[11px] font-bold px-2 py-0.5">
                      ✓ Active in POS
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <User className="w-3.5 h-3.5 text-primary" /> {prescription.patientName}
                    {prescription.patientAge ? ` (${prescription.patientAge} yrs)` : ""}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-muted-foreground" /> Dr. {prescription.doctorName}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground" /> {formattedDate}
                  </span>
                  {prescription.diagnosis && (
                    <span className="flex items-center gap-1 bg-muted px-2 py-0.5 rounded text-[11px] font-medium text-foreground">
                      <FileText className="w-3 h-3 text-muted-foreground" />
                      {prescription.diagnosis}
                    </span>
                  )}
                </div>
              </div>

              {/* Header Right Action: Add Medicine & Print Full Rx Button */}
              <div className="flex items-center gap-2 shrink-0 pr-6">
                <Button
                  type="button"
                  variant="default"
                  size="default"
                  onClick={() => setIsAddMedOpen(true)}
                  className="h-9 px-3.5 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-sm transition-all"
                >
                  <Plus className="w-4 h-4" />
                  Add Medicine
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  onClick={() => printFull()}
                  className="h-9 px-3.5 text-xs font-bold border-2 border-primary/40 text-primary hover:bg-primary/10 gap-2 shadow-sm transition-all"
                  title="Print complete official medical prescription slip"
                >
                  <Printer className="w-4 h-4" />
                  Print Full Rx Slip
                </Button>
              </div>
            </div>
          </DialogHeader>

          {/* 2-Column Clean Layout with Vertical Divider */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border min-h-0 overflow-hidden bg-background">
            
            {/* COLUMN 1: External / Non-Inventory Items */}
            <div className="flex flex-col min-h-0 h-full bg-card">
              {/* Header */}
              <div className="p-3.5 px-5 border-b border-border flex items-center justify-between bg-muted/20 shrink-0">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  External / Non-Inventory Items
                </h3>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  {externalItems.length}
                </span>
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-0">
                {externalItems.length === 0 ? (
                  <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 text-muted-foreground">
                    <p className="font-semibold text-sm text-foreground">No External Medicines</p>
                    <p className="text-xs mt-1">All medications are available in hospital pharmacy inventory.</p>
                  </div>
                ) : (
                  externalItems.map((item) => {
                    const doseQty = item.dispenseQty || calculateDispenseQuantity(item) || 1;
                    const stockQty = calculateStockUnits(doseQty, item.medicine?.packSize ?? 1);
                    const qtyLabel = formatDispenseLabel(stockQty, item.medicine?.unit);
                    const clinical = formatClinicalSummary(item);

                    return (
                      <div
                        key={item.id}
                        className="py-2.5 px-3 rounded-lg border border-border/70 bg-card hover:bg-muted/10 transition-colors group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                            <span className="font-bold text-sm text-foreground truncate">
                              {item.drugName}
                            </span>
                            {clinical && (
                              <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                                | {clinical}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-muted text-foreground border border-border shrink-0">
                              QTY {qtyLabel}
                            </span>
                            <div className="flex items-center gap-1 shrink-0 ml-1">
                              <button
                                type="button"
                                data-testid={`btn-edit-item-${item.id}`}
                                onClick={(e) => handleOpenEdit(item, e)}
                                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                title="Edit medicine"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                data-testid={`btn-delete-item-${item.id}`}
                                onClick={(e) => handleDeleteItem(item.id, item.drugName, e)}
                                className="p-1 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 transition-colors"
                                title="Remove medicine"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                        {clinical && (
                          <div className="text-xs text-muted-foreground mt-0.5 sm:hidden pl-3.5">
                            {clinical}
                          </div>
                        )}
                        {item.instructions && (
                          <div className="text-[11px] text-muted-foreground italic pl-3.5 mt-0.5">
                            {item.instructions}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Column 1 Footer: Print External Prescription */}
              <div className="p-3.5 px-5 border-t border-border bg-card shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => printExternal()}
                  disabled={externalItems.length === 0}
                  className="w-full h-11 text-xs sm:text-sm font-bold border-2 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 gap-2 shadow-sm transition-all"
                >
                  <Printer className="w-4 h-4" />
                  Print External Prescription {externalItems.length > 0 ? `(${externalItems.length})` : ""}
                </Button>
              </div>
            </div>

            {/* COLUMN 2: Hospital Pharmacy & Services */}
            <div className="flex flex-col min-h-0 h-full bg-card">
              {/* Header */}
              <div className="p-3.5 px-5 border-b border-border flex items-center justify-between bg-muted/20 shrink-0">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-primary" />
                  Hospital Pharmacy & Services
                </h3>
                {hospitalItems.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={selectAllHospital}
                      className="text-primary hover:underline font-bold"
                    >
                      Select All
                    </button>
                    <span className="text-muted-foreground">•</span>
                    <button
                      type="button"
                      onClick={deselectAllHospital}
                      className="text-muted-foreground hover:underline"
                    >
                      Deselect All
                    </button>
                  </div>
                )}
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-0">
                {/* Medicines */}
                {hospitalItems.map((item) => {
                  const isChecked = selectedHospitalIds.has(item.id);
                  const doseQty = item.dispenseQty || calculateDispenseQuantity(item) || 1;
                  const packSize = item.medicine?.packSize ?? 1;
                  const activeBatches = (item.medicine?.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
    const bottlePrice = (item.unitPrice && item.unitPrice > 0)
      ? item.unitPrice
      : (activeBatches.length > 0 ? activeBatches[0].unitPrice : (item.medicine?.stockBatches?.[0]?.unitPrice ?? (item.medicine as any)?.retailPrice ?? 0));
                  const isSyrup = isSyrupMedication({
                    form: item.medicine?.form,
                    unit: item.medicine?.unit,
                    doseUnit: item.doseUnit,
                    packSize,
                  });
                  let qtyLabel: string;
                  let lineTotal: number;
                  let unitPriceDisplay: string | undefined;
                  const hasPrice = bottlePrice > 0;
                  if (isSyrup) {
                    const syrupLine = calculateSyrupLineItem(doseQty, bottlePrice, packSize);
                    qtyLabel = syrupLine.qtyLabel;
                    lineTotal = syrupLine.lineTotal;
                    unitPriceDisplay = hasPrice ? syrupLine.unitPriceLabel : "Price Not Set";
                  } else {
                    const stockQty = calculateStockUnits(doseQty, packSize);
                    qtyLabel = formatDispenseLabel(stockQty, item.medicine?.unit);
                    lineTotal = bottlePrice * stockQty;
                    unitPriceDisplay = formatMedicationUnitPrice(bottlePrice, item.medicine?.unit, false);
                  }
                  const clinical = formatClinicalSummary(item);

                  return (
                    <div
                      key={item.id}
                      onClick={() => toggleHospitalItem(item.id)}
                      className={`py-2.5 px-3 rounded-lg border transition-colors cursor-pointer ${
                        isChecked
                          ? "border-primary/40 bg-primary/5 hover:bg-primary/10"
                          : "border-border/60 bg-muted/10 opacity-60 hover:opacity-80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={() => toggleHospitalItem(item.id)}
                            className="shrink-0"
                          />
                          <span className="font-bold text-sm text-foreground truncate">
                            {item.drugName}
                          </span>
                          {!hasPrice && (
                            <span className="text-[10px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0">
                              Price Not Configured
                            </span>
                          )}
                          {clinical && (
                            <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                              | {clinical}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                            QTY {qtyLabel}
                          </span>
                          {unitPriceDisplay && (
                            <span
                              className={`text-[10px] font-mono ${
                                !hasPrice
                                  ? "text-amber-500 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {unitPriceDisplay}
                            </span>
                          )}
                          <span className="font-mono font-bold text-xs text-foreground min-w-[70px] text-right">
                            LKR {lineTotal.toFixed(2)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0 ml-1">
                            <button
                              type="button"
                              data-testid={`btn-edit-item-${item.id}`}
                              onClick={(e) => handleOpenEdit(item, e)}
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                              title="Edit medicine"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`btn-delete-item-${item.id}`}
                              onClick={(e) => handleDeleteItem(item.id, item.drugName, e)}
                              className="p-1 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 transition-colors"
                              title="Remove medicine"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                      {clinical && (
                        <div className="text-xs text-muted-foreground mt-0.5 sm:hidden pl-6">
                          {clinical}
                        </div>
                      )}
                      {item.instructions && (
                        <div className="text-[11px] text-muted-foreground italic pl-6 mt-0.5">
                          {item.instructions}
                        </div>
                      )}
                    </div>
                  );
                })}

                {hospitalItems.length === 0 && (
                  <div className="py-2 px-3 rounded-lg border border-dashed border-border text-xs text-muted-foreground bg-muted/10">
                    No hospital pharmacy medicines prescribed.
                  </div>
                )}

                {/* Doctor Fee */}
                <div className="py-2.5 px-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                    <span className="font-semibold text-sm text-foreground">
                      Doctor Consultation Fee
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded uppercase ${
                      isConsultationPaid ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20" : "bg-amber-500/10 text-amber-600 border border-amber-500/20"
                    }`}>
                      {isConsultationPaid ? "PAID" : "DUE"}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-xs text-foreground">
                    LKR {doctorFee.toFixed(2)}
                  </span>
                </div>

                {/* Lab Tests Fee */}
                {invoiceLabItems.map((li: any, idx: number) => (
                  <div key={`inv-lab-${idx}`} className="py-2.5 px-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                      <span className="font-semibold text-sm text-foreground truncate">
                        Lab Test: {li.description}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-xs text-foreground shrink-0">
                      LKR {Number(li.total).toFixed(2)}
                    </span>
                  </div>
                ))}
                {invoiceLabItems.length === 0 && (prescription.labRequests || []).flatMap((lr, lrIdx) => 
                  (lr.tests || []).map((t, tIdx) => (
                    <div key={`rx-lab-${lrIdx}-${tIdx}`} className="py-2.5 px-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                        <span className="font-semibold text-sm text-foreground truncate">
                          Lab Test: {t}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground font-medium shrink-0">Billed at Checkout</span>
                    </div>
                  ))
                )}

                {/* Extra Services Fee */}
                {invoiceServiceItems.map((li: any, idx: number) => (
                  <div key={`inv-svc-${idx}`} className="py-2.5 px-3 rounded-lg border border-border/70 bg-card flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
                      <span className="font-semibold text-sm text-foreground truncate">
                        Service: {li.description}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-xs text-foreground shrink-0">
                      LKR {Number(li.total).toFixed(2)}
                    </span>
                  </div>
                ))}

                {/* Total Line */}
                <div className="pt-3 mt-2 border-t-2 border-dashed border-border flex items-center justify-between px-1">
                  <span className="font-bold text-base text-foreground">Total</span>
                  <span className="font-mono font-bold text-lg text-primary">
                    LKR {totalHospitalEstimate.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Column 2 Footer: Print Hospital RX & Send To POS */}
              <div className="p-3.5 px-5 border-t border-border bg-card flex items-center gap-3 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => printHospital()}
                  disabled={selectedHospitalIds.size === 0}
                  className="flex-1 h-11 text-xs sm:text-sm font-bold border-2 border-primary/40 text-primary hover:bg-primary/10 gap-2 shadow-sm transition-all"
                >
                  <Printer className="w-4 h-4" />
                  Print Hospital RX {selectedHospitalIds.size > 0 ? `(${selectedHospitalIds.size})` : ""}
                </Button>

                <Button
                  type="button"
                  size="lg"
                  onClick={handleSendSelectedToPOS}
                  disabled={isInPos}
                  className="flex-1 h-11 text-sm font-bold bg-primary hover:bg-primary/90 text-white gap-2 shadow-md transition-all"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {isInPos ? "Active in POS" : "Send To POS"}
                </Button>
              </div>
            </div>

          </div>
        </DialogContent>
      </Dialog>

      {/* Add Medication Dialog (Handwritten Doctor Prescription Entry) */}
      <Dialog open={isAddMedOpen} onOpenChange={setIsAddMedOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Plus className="w-5 h-5 text-primary" />
              Add Medicine (Doctor Handwritten Prescription)
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleAddItemToPrescription} className="space-y-4 py-2">
            {/* Medication Name with Catalog Autocomplete */}
            <div className="space-y-1.5 relative">
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Medication Name *
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Type drug name or search pharmacy inventory (e.g. Paracetamol)..."
                  value={itemForm.drugName}
                  onChange={(e) => {
                    setItemForm(prev => ({ ...prev, drugName: e.target.value, medicineId: null }));
                    setIsDrugDropdownOpen(true);
                  }}
                  onFocus={() => setIsDrugDropdownOpen(true)}
                  className="pl-9 bg-background"
                  required
                />
              </div>

              {/* Autocomplete dropdown */}
              {isDrugDropdownOpen && itemForm.drugName.trim().length > 0 && (
                <div className="absolute z-50 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-popover border border-border rounded-lg shadow-lg">
                  {(() => {
                    const filtered = catalogMedicines.filter(m =>
                      m.name?.toLowerCase().includes(itemForm.drugName.toLowerCase()) ||
                      m.genericName?.toLowerCase().includes(itemForm.drugName.toLowerCase())
                    ).slice(0, 8);

                    if (filtered.length === 0) {
                      return (
                        <div className="p-3 text-xs text-muted-foreground text-center">
                          Not found in pharmacy inventory. Will be recorded as custom/external drug.
                        </div>
                      );
                    }

                    return filtered.map(m => {
                      const stock = m.stockBatches?.reduce((sum: number, b: any) => sum + (b.currentQuantity || 0), 0) ?? 0;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectCatalogMed(m)}
                          className="w-full text-left px-3.5 py-2 text-xs hover:bg-muted/60 border-b border-border/40 last:border-b-0 flex items-center justify-between"
                        >
                          <div>
                            <span className="font-semibold text-foreground">{m.name}</span>
                            {m.genericName && (
                              <span className="text-[11px] text-muted-foreground ml-1.5">({m.genericName})</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-muted-foreground">{m.category}</span>
                            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${stock > 0 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"}`}>
                              {stock > 0 ? `Stock: ${stock}` : "Out of stock"}
                            </span>
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>
              )}
            </div>

            {/* Strength and Route of Administration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Strength
                </label>
                <Input
                  placeholder="e.g. 500mg, 10mg, 2.5ml"
                  value={itemForm.strength}
                  onChange={e => setItemForm(prev => ({ ...prev, strength: e.target.value }))}
                  className="bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Route of Administration *
                </label>
                <select
                  value={itemForm.route}
                  onChange={e => setItemForm(prev => ({ ...prev, route: e.target.value }))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  {PRESCRIPTION_ROUTES.map(r => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Prescription Frequency & Dose Per Administration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Prescription Frequency *
                </label>
                <select
                  value={itemForm.frequency}
                  onChange={e => setItemForm(prev => ({ ...prev, frequency: e.target.value }))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  {PRESCRIPTION_FREQUENCIES.map(f => (
                    <option key={f.code} value={f.code}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Dose Per Administration *
                </label>
                <div className="flex gap-2">
                  <Input
                    placeholder="1"
                    value={itemForm.dosageAmount}
                    onChange={e => setItemForm(prev => ({ ...prev, dosageAmount: e.target.value }))}
                    className="bg-background w-20 text-center font-semibold"
                    required
                  />
                  <select
                    value={itemForm.doseUnit}
                    onChange={e => setItemForm(prev => ({ ...prev, doseUnit: e.target.value }))}
                    className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                  >
                    {DOSE_UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Duration and Start Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Duration
                </label>
                <Input
                  placeholder="3 days"
                  value={itemForm.duration}
                  onChange={e => setItemForm(prev => ({ ...prev, duration: e.target.value }))}
                  className="bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Start Date
                </label>
                <Input
                  type="date"
                  value={itemForm.startDate}
                  onChange={e => setItemForm(prev => ({ ...prev, startDate: e.target.value }))}
                  className="bg-background"
                />
              </div>
            </div>

            {/* Quantity Calculation & Override */}
            <div className="p-3 bg-muted/40 border border-border rounded-lg flex items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-foreground block">
                  Calculated Dispense Quantity:{" "}
                  <span className="font-mono text-primary font-black text-sm">
                    {calculatedStockUnits} units
                  </span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {itemForm.frequency === "STAT"
                    ? "STAT is a one-time immediate dose (not multiplied by days)."
                    : itemForm.frequency === "EOD"
                    ? "EOD calculates alternate days schedule."
                    : "Standard clinical duration schedule."}
                </span>
              </div>

              <div className="w-28 shrink-0">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Override Qty
                </label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Auto"
                  value={itemForm.quantity}
                  onChange={e => setItemForm(prev => ({ ...prev, quantity: e.target.value }))}
                  className="bg-background h-8 text-xs font-mono"
                />
              </div>
            </div>

            {/* Clinical / Patient Instructions */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Clinical / Patient Instructions
              </label>
              <Input
                placeholder="e.g. Take after food with warm water, avoid dairy"
                value={itemForm.instructions}
                onChange={e => setItemForm(prev => ({ ...prev, instructions: e.target.value }))}
                className="bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddMedOpen(false)}
                disabled={isSubmittingItem}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingItem} className="gap-2 bg-primary text-primary-foreground font-semibold">
                {isSubmittingItem && <Loader2 className="w-4 h-4 animate-spin" />}
                Add to Prescription
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Medication Dialog */}
      <Dialog open={isEditMedOpen} onOpenChange={(open) => {
        setIsEditMedOpen(open);
        if (!open) setEditingItem(null);
      }}>
        <DialogContent className="sm:max-w-[560px] max-h-[92vh] overflow-y-auto" data-testid="dialog-edit-medicine">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Pencil className="w-5 h-5 text-primary" />
              Edit Prescribed Medicine
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveEditItem} className="space-y-4 py-2">
            {/* Medication Name */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Medication Name *
              </label>
              <Input
                data-testid="input-edit-drug-name"
                placeholder="Medication name..."
                value={editForm.drugName}
                onChange={(e) => setEditForm(prev => ({ ...prev, drugName: e.target.value }))}
                className="bg-background"
                required
              />
            </div>

            {/* Strength and Route of Administration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Strength
                </label>
                <Input
                  data-testid="input-edit-strength"
                  placeholder="e.g. 500mg, 10mg, 2.5ml"
                  value={editForm.strength}
                  onChange={e => setEditForm(prev => ({ ...prev, strength: e.target.value }))}
                  className="bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Route of Administration *
                </label>
                <select
                  data-testid="select-edit-route"
                  value={editForm.route}
                  onChange={e => setEditForm(prev => ({ ...prev, route: e.target.value }))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  {PRESCRIPTION_ROUTES.map(r => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Prescription Frequency & Dose Per Administration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Prescription Frequency *
                </label>
                <select
                  data-testid="select-edit-frequency"
                  value={editForm.frequency}
                  onChange={e => setEditForm(prev => ({ ...prev, frequency: e.target.value }))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                >
                  {PRESCRIPTION_FREQUENCIES.map(f => (
                    <option key={f.code} value={f.code}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Dose Per Administration *
                </label>
                <div className="flex gap-2">
                  <Input
                    data-testid="input-edit-dosage-amount"
                    placeholder="1"
                    value={editForm.dosageAmount}
                    onChange={e => setEditForm(prev => ({ ...prev, dosageAmount: e.target.value }))}
                    className="bg-background w-20 text-center font-semibold"
                    required
                  />
                  <select
                    data-testid="select-edit-dose-unit"
                    value={editForm.doseUnit}
                    onChange={e => setEditForm(prev => ({ ...prev, doseUnit: e.target.value }))}
                    className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring font-medium"
                  >
                    {DOSE_UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Duration and Quantity Override */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Duration
                </label>
                <Input
                  data-testid="input-edit-duration"
                  placeholder="3 days"
                  value={editForm.duration}
                  onChange={e => setEditForm(prev => ({ ...prev, duration: e.target.value }))}
                  className="bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Quantity Override
                </label>
                <Input
                  data-testid="input-edit-quantity"
                  type="number"
                  min="1"
                  placeholder="Auto"
                  value={editForm.quantity}
                  onChange={e => setEditForm(prev => ({ ...prev, quantity: e.target.value }))}
                  className="bg-background font-mono"
                />
              </div>
            </div>

            {/* Calculated Dispense Summary */}
            <div className="p-3 bg-muted/40 border border-border rounded-lg flex items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-foreground block">
                  Calculated Dispense Quantity:{" "}
                  <span className="font-mono text-primary font-black text-sm" data-testid="edit-calculated-units">
                    {editCalculatedStockUnits} units
                  </span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {editForm.frequency === "STAT"
                    ? "STAT is a one-time immediate dose."
                    : editForm.frequency === "EOD"
                    ? "EOD calculates alternate days schedule."
                    : "Standard clinical duration schedule."}
                </span>
              </div>
            </div>

            {/* Clinical / Patient Instructions */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Clinical / Patient Instructions
              </label>
              <Input
                data-testid="input-edit-instructions"
                placeholder="e.g. Take after food with warm water"
                value={editForm.instructions}
                onChange={e => setEditForm(prev => ({ ...prev, instructions: e.target.value }))}
                className="bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                data-testid="btn-cancel-edit-item"
                onClick={() => {
                  setIsEditMedOpen(false);
                  setEditingItem(null);
                }}
                disabled={isUpdatingItem}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                data-testid="btn-save-edit-item"
                disabled={isUpdatingItem}
                className="gap-2 bg-primary text-primary-foreground font-semibold"
              >
                {isUpdatingItem && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Hidden React-To-Print Templates */}
      <div className="hidden">
        <ExternalPrescriptionReceipt
          ref={externalPrintRef}
          prescriptionId={prescription.id}
          patientName={prescription.patientName}
          patientAge={prescription.patientAge}
          patientPhone={prescription.patientPhone}
          doctorName={prescription.doctorName}
          diagnosis={prescription.diagnosis}
          medicines={externalPrintMedicines}
          date={formattedDate}
          bookingReference={prescription.bookingReference}
        />
        <PrescriptionReceipt
          ref={hospitalPrintRef}
          prescriptionId={prescription.id}
          patientName={prescription.patientName}
          patientAge={prescription.patientAge?.toString() || ""}
          patientPhone={prescription.patientPhone || ""}
          doctorName={prescription.doctorName}
          medicines={hospitalPrintMedicines}
          date={formattedDate}
        />
        <PrescriptionReceipt
          ref={fullPrintRef}
          prescriptionId={prescription.id}
          patientName={prescription.patientName}
          patientAge={prescription.patientAge?.toString() || ""}
          patientPhone={prescription.patientPhone || ""}
          doctorName={prescription.doctorName}
          medicines={fullPrintMedicines}
          date={formattedDate}
        />
      </div>
    </>
  );
}
