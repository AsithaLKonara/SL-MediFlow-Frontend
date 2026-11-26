"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ShoppingCart, ScanLine, CreditCard, Trash2, Banknote, QrCode, Building, Wallet, Loader2, AlertTriangle, Monitor, SlidersHorizontal, User, Lock, FlaskConical, Activity, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCartSync, useRxToPOS, CartItem } from "../hooks/useCartSync";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { hardwareService, CustomerDisplayState } from "@/services/hardware.service";
import { HardwareSettingsModal } from "@/components/hardware/HardwareSettingsModal";
import { usePaymentTerminal } from "../../../hooks/usePaymentTerminal";
import { toast } from "sonner";
import { io } from "socket.io-client";
import { useRef } from "react";
import { useReactToPrint } from "react-to-print";
import { TokenThermalReceipt } from "../../../components/printing/TokenThermalReceipt";
import { DotMatrixBillReceipt } from "../../../components/printing/DotMatrixBillReceipt";
import { MergedReceiptTemplate } from "../../../components/printing/MergedReceiptTemplate";
import { CheckCircle2, Printer } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { POSHistoryModal } from "./POSHistoryModal";
import { CashoutModal } from "./CashoutModal";
import POSAddServicesModal from "./POSAddServicesModal";
import { calculateDispenseQuantity, calculateStockUnits, isSyrupMedication, getSyrupPerMlPrice, calculateSyrupLineItem, formatMedicationUnitPrice } from "@/lib/prescriptionUtils";
import { useCallback } from "react";
import { openCashDrawer } from "@/lib/cashDrawer";
import { triggerPrinterAutoCut } from "@/lib/printerAutoCut";

interface Medicine {
  id: string;
  name: string;
  barcode: string;
  unit?: string;
  form?: string;
  packSize?: number;
  retailPrice?: number;
  stockBatches?: { unitPrice: number; currentQuantity?: number }[];
}

export function POSPane() {
  const { token, user } = useAuth();
  
  const apiFetch = useCallback(async (url: string, options: RequestInit = {}) => {
    return fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`
      }
    });
  }, [token]);

  const { updateState, state } = useCartSync(true);
  const { onPrescriptionReceived, notifyRxStatus } = useRxToPOS();

  const [cart, setCart] = useState<CartItem[]>([]);
  const [availableMedicines, setAvailableMedicines] = useState<Medicine[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [isSearchingBarcode, setIsSearchingBarcode] = useState(false);
  const [searchingBarcodeCode, setSearchingBarcodeCode] = useState<string | null>(null);
  const [activeDrugSearch, setActiveDrugSearch] = useState(false);
  const [activePrescriptionId, setActivePrescriptionId] = useState<string | null>(null);
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [activeVisitId, setActiveVisitId] = useState<string | null>(null);
  const [pendingTokenPayload, setPendingTokenPayload] = useState<any | null>(null);
  const [pendingAppointmentPayload, setPendingAppointmentPayload] = useState<any | null>(null);
  const [posPatientName, setPosPatientName] = useState<string>("");
  const [posPatientPhone, setPosPatientPhone] = useState<string>("");
  const [posPatientAge, setPosPatientAge] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCashoutOpen, setIsCashoutOpen] = useState(false);
  const [addServiceModalType, setAddServiceModalType] = useState<"LAB" | "EXTRA_SERVICE" | null>(null);

  const handleAddServiceToCart = (item: {
    id: string;
    name: string;
    price: number;
    department: "LAB" | "EXTRA_SERVICE";
    code?: string;
    category?: string;
  }) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === item.id);
      if (existing) {
        return prev.map((i) => (i.id === item.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          id: item.id,
          name: item.name,
          qty: 1,
          price: item.price,
          department: item.department,
          isNewAddition: true,
        },
      ];
    });
  };
  const [receiptData, setReceiptData] = useState<any>(null);
  const [tokenReceiptData, setTokenReceiptData] = useState<any>(null);
  const [receivedAmountInput, setReceivedAmountInput] = useState<string>("");
  const tokenPrintRef = useRef<HTMLDivElement>(null);
  const billPrintRef = useRef<HTMLDivElement>(null);
  const bothPrintRef = useRef<HTMLDivElement>(null);

  const handlePrintToken = useReactToPrint({
    contentRef: tokenPrintRef,
    documentTitle: "Token_Receipt_80mm",
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  const handlePrintBill = useReactToPrint({
    contentRef: billPrintRef,
    documentTitle: "Bill_Receipt_80mm",
  });

  const handlePrintBoth = useReactToPrint({
    contentRef: bothPrintRef,
    documentTitle: "Token_And_Bill_80mm",
    onAfterPrint: () => {
      triggerPrinterAutoCut().catch(e => console.warn("Auto cut error:", e));
    }
  });

  useEffect(() => {
    if (!token) return;
    apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines?limit=1000`)
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load medicines");
        return r.json();
      })
      .then((d) => setAvailableMedicines(d.data || d))
      .catch((e) => {
        console.error("Failed to load medicines", e);
      });
  }, [token]);

  // Listen for websocket pos_payment_success (e.g. for multi-terminal sync)
  useEffect(() => {
    const socketUrl = (process.env.NEXT_PUBLIC_API_URL || "").replace('/api', '');
    const socket = io(socketUrl);

    socket.on("connect", () => {
      console.log("POSPane connected to websocket");
    });

    socket.on("pos_payment_success", (data) => {
      // Optional: React to payments made on other terminals if needed
      console.log("Global payment success event:", data);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Listen for prescription items or tokens pushed from the Rx/Token tab
  useEffect(() => {
    return onPrescriptionReceived(
      async (rxItems, rxId, doctor, consultationPaid, visitId, patientId, meta) => {
        setCart((prev) => {
          const updated = [...prev];
          for (const rxItem of rxItems) {
            const idx = updated.findIndex((i) => i.id === rxItem.id);
            if (idx >= 0) {
              updated[idx] = {
                ...updated[idx],
                qty: (updated[idx].qty || 0) + rxItem.qty,
                dosage: rxItem.dosage || updated[idx].dosage,
                frequency: rxItem.frequency || updated[idx].frequency,
                duration: rxItem.duration || updated[idx].duration,
                instructions: rxItem.instructions || updated[idx].instructions,
              };
            } else {
              updated.push(rxItem);
            }
          }
          return updated;
        });
        setActivePrescriptionId(rxId);
        if (visitId) setActiveVisitId(visitId);
        if (patientId) setActivePatientId(patientId);

        let invoiceData: any = null;
        if (meta?.invoice) {
          invoiceData = meta.invoice;
        } else if (visitId || meta?.bookingReference) {
          const targetId = meta?.bookingReference || visitId;
          try {
            const invRes = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/billing/invoices?visitId=${targetId}`);
            if (invRes.ok) {
              const fetchedInv = await invRes.json();
              if (fetchedInv && fetchedInv.status === "DRAFT") {
                if (Array.isArray(fetchedInv.lineItems)) {
                  let seenConsult = false;
                  fetchedInv.lineItems = fetchedInv.lineItems.filter((li: any) => {
                    if (li.department === "CONSULTATION") {
                      if (seenConsult) return false;
                      seenConsult = true;
                    }
                    return true;
                  });
                  const sumItems = fetchedInv.lineItems.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
                  fetchedInv.subtotal = sumItems;
                  fetchedInv.totalAmount = Math.max(0, sumItems - (fetchedInv.discountAmount || 0));
                }
                invoiceData = fetchedInv;
              }
            }
          } catch (e) {
            console.error("Failed to fetch invoice for visit", e);
          }
        }

        const fee = meta?.consultationFee ?? doctor?.consultationFee ?? 2500;
        const doctorName = doctor?.fullName ?? meta?.doctorName ?? "Doctor";
        const patientName = meta?.patientName ?? "Walk-in";
        const bookingReference = meta?.bookingReference ?? null;
        const isUpfront = doctor?.feeType === "UPFRONT";
        const isPaid = !!consultationPaid;

        setPendingAppointmentPayload({
          appointmentId: visitId,
          tokenNumber: bookingReference || (visitId ? visitId.substring(0, 8) : "RX"),
          bookingReference,
          patientName,
          doctorName,
          doctorId: doctor?.id,
          fee,
          isUpfront,
          invoice: invoiceData,
          consultationPaid: isPaid,
          isAppointmentCheckout: false,
        });

        if (meta?.patientName) setPosPatientName(meta.patientName);
        if (meta?.patientPhone) setPosPatientPhone(meta.patientPhone);
        if (meta?.patientAge) setPosPatientAge(String(meta.patientAge));

        // Broadcast status to TokenPane so it can lock the UI
        notifyRxStatus(rxId, "IN_PROGRESS");
        toast.success(`${rxItems.length} medicine(s) and consultation details loaded into POS.`);
      },
      (tokenPayload: any) => {
        if (tokenPayload.patientName) setPosPatientName(tokenPayload.patientName);
        if (tokenPayload.patientPhone) setPosPatientPhone(tokenPayload.patientPhone);
        if (tokenPayload.age || tokenPayload.patientAge || tokenPayload.ageFallback) {
          setPosPatientAge(String(tokenPayload.age || tokenPayload.patientAge || tokenPayload.ageFallback));
        }

        if (tokenPayload.isAppointmentCheckout) {
          setPendingAppointmentPayload(tokenPayload);
          setPendingTokenPayload(null);
          toast.success("Appointment checkout loaded into POS.");
        } else {
          setPendingTokenPayload(tokenPayload);
          setPendingAppointmentPayload(null);
          toast.success("Token details loaded into POS checkout.");
        }
      }
    );
  }, [onPrescriptionReceived, notifyRxStatus]);

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "BANK" | "QR" | null>(null);

  // Discount State
  type DiscountType = "NONE" | "PRESET_5" | "PRESET_10" | "PRESET_15" | "PRESET_20" | "CUSTOM_PERCENT" | "CUSTOM_AMOUNT";
  const [discountType, setDiscountType] = useState<DiscountType>("NONE");
  const [customDiscountValue, setCustomDiscountValue] = useState<string>("");
  const [discountReason, setDiscountReason] = useState<string>("");
  
  const [isHardwareModalOpen, setIsHardwareModalOpen] = useState(false);
  const prevDisplayCartQtyRef = useRef<Map<string, number>>(new Map());
  const lastScannedItemRef = useRef<CustomerDisplayState["lastScannedItem"] | undefined>(undefined);
  const { initiateCardPayment, isProcessing: isCardProcessing } = usePaymentTerminal();

  // Apply hospital-wide display defaults when terminal hasn't customized locally
  useEffect(() => {
    if (!token) return;
    apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/settings`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.success && json.data) {
          hardwareService.applySystemDefaults(json.data);
        }
      })
      .catch(() => {});
  }, [token, apiFetch]);

  // For syrups: use syrupLineTotal (dispensedMl × pricePerMl); for solids: price × qty
  const cartSubtotal = cart.reduce((sum, item) => {
    if (item.isSyrup && item.syrupLineTotal != null) return sum + item.syrupLineTotal;
    return sum + (item.price * item.qty);
  }, 0);
  const tokenTotal = pendingTokenPayload ? pendingTokenPayload.expectedTotal : 0;
  
  const isAppointmentConsultUpfront = pendingAppointmentPayload?.isUpfront ?? (
    pendingAppointmentPayload?.allAppointments?.find((a: any) => a.department === "CONSULTATION")?.User?.feeType === "UPFRONT"
  );

  // Deduplicate invoice line items across references, certificates, and extra services
  const deduplicatedInvoiceItems = useMemo(() => {
    if (!pendingAppointmentPayload?.invoice?.lineItems) return [];
    let seenConsultation = false;
    const seenRefs = new Set<string>();
    const seenServiceKeys = new Set<string>();

    return pendingAppointmentPayload.invoice.lineItems.filter((li: any) => {
      if (li.referenceId) {
        if (seenRefs.has(li.referenceId)) return false;
        seenRefs.add(li.referenceId);
      }
      if (li.department === "CONSULTATION") {
        if (seenConsultation) return false;
        seenConsultation = true;
      }
      if (li.department === "EXTRA_SERVICE" || li.department === "SERVICE" || li.department === "OTHER") {
        const cleanDesc = (li.description || '').toLowerCase().replace(/^extra service:\s*/i, '').trim();
        if (cleanDesc) {
          const serviceKey = `EXS_${cleanDesc.replace(/[^a-z0-9]/g, '')}`;
          if (seenServiceKeys.has(serviceKey)) return false;
          seenServiceKeys.add(serviceKey);
        }
      }
      return true;
    });
  }, [pendingAppointmentPayload?.invoice?.lineItems]);

  const deduplicatedInvoiceTotal = useMemo(() => {
    if (!deduplicatedInvoiceItems || deduplicatedInvoiceItems.length === 0) return 0;
    const sum = deduplicatedInvoiceItems.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
    const discount = Number(pendingAppointmentPayload?.invoice?.discountAmount) || 0;
    return Math.max(0, sum - discount);
  }, [deduplicatedInvoiceItems, pendingAppointmentPayload?.invoice?.discountAmount]);

  const hasConsultInInvoice = deduplicatedInvoiceItems.some(
    (li: any) => li.department === "CONSULTATION"
  );
  const appointmentTotal = pendingAppointmentPayload 
    ? (
        deduplicatedInvoiceTotal +
        ((!hasConsultInInvoice && !pendingAppointmentPayload.consultationPaid) ? (pendingAppointmentPayload.fee || 0) : 0)
      )
    : 0;
    
  const subtotal = cartSubtotal + tokenTotal + appointmentTotal;

  let discountAmount = 0;
  let discountRateValue = 0;
  let discountDbMode: "PRESET_PERCENT" | "CUSTOM_PERCENT" | "CUSTOM_VALUE" | null = null;

  if (discountType === "PRESET_5") {
    discountDbMode = "PRESET_PERCENT";
    discountRateValue = 5;
    discountAmount = subtotal * 0.05;
  } else if (discountType === "PRESET_10") {
    discountDbMode = "PRESET_PERCENT";
    discountRateValue = 10;
    discountAmount = subtotal * 0.10;
  } else if (discountType === "PRESET_15") {
    discountDbMode = "PRESET_PERCENT";
    discountRateValue = 15;
    discountAmount = subtotal * 0.15;
  } else if (discountType === "PRESET_20") {
    discountDbMode = "PRESET_PERCENT";
    discountRateValue = 20;
    discountAmount = subtotal * 0.20;
  } else if (discountType === "CUSTOM_PERCENT") {
    discountDbMode = "CUSTOM_PERCENT";
    const pct = Math.min(100, Math.max(0, parseFloat(customDiscountValue) || 0));
    discountRateValue = pct;
    discountAmount = subtotal * (pct / 100);
  } else if (discountType === "CUSTOM_AMOUNT") {
    discountDbMode = "CUSTOM_VALUE";
    const val = Math.max(0, parseFloat(customDiscountValue) || 0);
    discountRateValue = val;
    discountAmount = Math.min(subtotal, val);
  }

  discountAmount = Math.round(discountAmount * 100) / 100;
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);

  const getCartItemStock = useCallback((item: CartItem) => {
    if (item.department === "LAB" || item.department === "EXTRA_SERVICE") {
      return { available: 9999, stockUnits: 9999, isInsufficient: false, isOutOfStock: false, unitLabel: "unit", isSyrup: false, packSize: 1 };
    }
    const med = availableMedicines.find(
      (m) => m.id === item.id || m.name.toLowerCase() === item.name.toLowerCase()
    );
    const stockUnits = med
      ? (med.stockBatches?.reduce((sum: number, b: any) => sum + (b.currentQuantity ?? b.quantity ?? 0), 0) ?? 0)
      : ((item as any).stock ?? 0);

    const packSize = (item.packSize && item.packSize > 0)
      ? item.packSize
      : (med?.packSize && med.packSize > 0 ? med.packSize : 1);

    const isSyrup = !!(item.isSyrup || isSyrupMedication({
      form: med?.form,
      unit: med?.unit || item.unit,
      packSize
    }));

    // For syrups: stockUnits (bottles) * packSize (ml/bottle) = total available ml
    // For solid boxes/strips with packSize > 1: stockUnits * packSize = total available tablets/capsules
    // For single discrete units (packSize = 1): stockUnits * 1 = total available units
    const availableDoseUnits = stockUnits * packSize;
    const isOutOfStock = stockUnits <= 0 || availableDoseUnits <= 0;
    const isInsufficient = availableDoseUnits < item.qty;

    const unitLabel = isSyrup
      ? "ml"
      : (item.unit ? (item.unit.toLowerCase().endsWith('s') ? item.unit : `${item.unit}s`) : "units");

    return {
      available: availableDoseUnits,
      stockUnits,
      packSize,
      isSyrup,
      unitLabel,
      isInsufficient,
      isOutOfStock
    };
  }, [availableMedicines]);

  const hasInsufficientStock = cart.some((item) => getCartItemStock(item).isInsufficient);

  // Sync to display whenever cart changes, but preserve checkout state
  useEffect(() => {
    let displayCart = [...cart];

    // Convert pendingTokenPayload into displayCart items
    if (pendingTokenPayload) {
      if (pendingTokenPayload.doctorId) {
        displayCart.push({
          id: 'token-consult',
          name: `Consultation${pendingTokenPayload.isUpfront ? ' (Upfront)' : ''} - Dr. ${pendingTokenPayload.doctorName || ''}`,
          qty: 1,
          price: pendingTokenPayload.doctorFee || 0
        });
      }
      pendingTokenPayload.tests?.forEach((t: any) => {
        const p = pendingTokenPayload.customLabPrices?.[t.id] ?? t.price;
        displayCart.push({ id: t.id, name: `Lab Test: ${t.name}`, qty: 1, price: p });
      });
      pendingTokenPayload.services?.forEach((s: any) => {
        const p = pendingTokenPayload.customServicePrices?.[s.id] ?? s.price;
        displayCart.push({ id: s.id, name: `Extra Service: ${s.name}`, qty: 1, price: p });
      });
    }

    // Convert pendingAppointmentPayload into displayCart items
    if (pendingAppointmentPayload) {
      if (pendingAppointmentPayload.invoice?.lineItems?.length > 0) {
        let seenConsult = false;
        pendingAppointmentPayload.invoice.lineItems.forEach((li: any) => {
          if (li.department === "CONSULTATION") {
            if (seenConsult) return;
            seenConsult = true;
          }
          displayCart.push({ id: li.id, name: li.description, qty: li.quantity, price: li.unitPrice });
        });
      }

      const isPaid = !!pendingAppointmentPayload.consultationPaid;
      const fee = pendingAppointmentPayload.fee || 2500;
      const consultDocName = pendingAppointmentPayload.doctorName || "Doctor";
      const alreadyInInvoice = pendingAppointmentPayload.invoice?.lineItems?.some(
        (li: any) => li.department === "CONSULTATION"
      );

      if (!alreadyInInvoice && (pendingAppointmentPayload.doctorName || pendingAppointmentPayload.fee)) {
        displayCart.push({
          id: 'appt-consult',
          name: `Consultation${isAppointmentConsultUpfront ? ' (Upfront)' : ' (Post Pay)'} - Dr. ${consultDocName}`,
          qty: 1,
          price: isPaid ? 0 : fee
        });
      }
    }
    const discountLabel = discountAmount > 0
      ? (discountType === "CUSTOM_PERCENT" || discountType.startsWith("PRESET_")
          ? `Discount (${discountRateValue}%)`
          : "Discount")
      : undefined;

    updateState({
      ...state,
      cart: displayCart,
      subtotal,
      discountAmount: discountAmount > 0 ? discountAmount : 0,
      discountLabel,
      total
    });

    // Track most recently added or incremented item for customer & pole displays
    const prevMap = prevDisplayCartQtyRef.current;
    let activeItem: CartItem | undefined;
    for (const item of displayCart) {
      const prevQty = prevMap.get(item.id) ?? 0;
      if (item.qty > prevQty) {
        activeItem = item;
      }
    }
    if (!activeItem && displayCart.length > 0) {
      activeItem = displayCart[displayCart.length - 1];
    }

    const nextMap = new Map<string, number>();
    displayCart.forEach((item) => nextMap.set(item.id, item.qty));
    prevDisplayCartQtyRef.current = nextMap;

    if (activeItem) {
      lastScannedItemRef.current = {
        name: activeItem.name,
        qty: activeItem.qty,
        priceLkr: activeItem.price,
      };
    } else {
      lastScannedItemRef.current = undefined;
    }

    // Guard against overwriting COMPLETED customer display state while success modal is visible
    if (receiptData) return;

    const poleCfg = hardwareService.getPoleDisplayConfig();
    const storeName = poleCfg.storeName || "SL MediFlow";
    const cashier = user?.fullName || "Frontdesk";
    const itemCount = displayCart.reduce((sum, item) => sum + (item.qty || 1), 0);

    if (isCheckoutOpen) {
      hardwareService.updateCustomerDisplay({
        storeName,
        cashier,
        lastScannedItem: lastScannedItemRef.current,
        items: displayCart.map((i) => ({ id: i.id, name: i.name, qty: i.qty, price: i.price })),
        cart: displayCart,
        itemCount,
        subtotalLkr: subtotal,
        discountLkr: discountAmount > 0 ? discountAmount : 0,
        discountLabel,
        totalLkr: total,
        paymentMethod,
        status: "PAYMENT",
      });
      return;
    }

    if (displayCart.length === 0) {
      hardwareService.updateCustomerDisplay({
        storeName,
        cashier,
        items: [],
        cart: [],
        itemCount: 0,
        subtotalLkr: 0,
        discountLkr: 0,
        totalLkr: 0,
        status: "IDLE",
      });
      return;
    }

    hardwareService.updateCustomerDisplay({
      storeName,
      cashier,
      lastScannedItem: lastScannedItemRef.current,
      items: displayCart.map((i) => ({ id: i.id, name: i.name, qty: i.qty, price: i.price })),
      cart: displayCart,
      itemCount,
      subtotalLkr: subtotal,
      discountLkr: discountAmount > 0 ? discountAmount : 0,
      discountLabel,
      totalLkr: total,
      status: "SCANNING",
    });
  }, [
    cart,
    subtotal,
    discountAmount,
    discountType,
    discountRateValue,
    total,
    pendingTokenPayload,
    pendingAppointmentPayload,
    isCheckoutOpen,
    paymentMethod,
    receiptData,
    user?.fullName,
  ]); // Removed updateState from dependency to prevent loop

  // Emit COMPLETED customer display & pole display state (with auto-revert timer) when receipt is finalized
  useEffect(() => {
    if (!receiptData) return;

    const storeName = hardwareService.getPoleDisplayConfig().storeName || "SL MediFlow";
    const cashier = user?.fullName || "Frontdesk";
    const completedItems = Array.isArray(receiptData.items)
      ? receiptData.items.map(
          (item: { name?: string; qty?: number; price?: number }, idx: number) => ({
            id: `completed-${idx}`,
            name: item.name || "Item",
            qty: Number(item.qty) || 1,
            price: Number(item.price) || 0,
          })
        )
      : [];

    hardwareService.updateCustomerDisplay({
      storeName,
      cashier,
      items: completedItems,
      cart: completedItems,
      itemCount: completedItems.reduce(
        (sum: number, item: { qty: number }) => sum + item.qty,
        0
      ),
      subtotalLkr: Number(receiptData.subtotal ?? receiptData.total ?? 0),
      discountLkr: Number(receiptData.discount ?? 0),
      totalLkr: Number(receiptData.total ?? 0),
      amountPaidLkr: Number(receiptData.receivedAmount ?? receiptData.total ?? 0),
      changeDueLkr: Number(receiptData.change ?? 0),
      paymentMethod: receiptData.paymentMethod || null,
      status: "COMPLETED",
    });
  }, [receiptData, user?.fullName]);

  const handleQtyChange = (id: string, qty: number) => {
    const clamped = Math.max(1, qty);
    setCart(prev => prev.map(item => {
      if (item.id !== id) return item;
      if (item.isSyrup) {
        const packSize = item.packSize && item.packSize > 0 ? item.packSize : 60;
        const bottlePrice = item.bottlePrice ?? (item.syrupPricePerMl && item.packSize
          ? Number((item.syrupPricePerMl * item.packSize).toFixed(2))
          : (item.price && item.packSize ? Number((item.price * item.packSize).toFixed(2)) : item.price));
        const syrupLine = calculateSyrupLineItem(clamped, bottlePrice, packSize);
        return {
          ...item,
          qty: clamped,
          bottlePrice,
          syrupVolumeMl: clamped,
          syrupPricePerMl: syrupLine.pricePerMl,
          syrupLineTotal: syrupLine.lineTotal
        };
      }
      return { ...item, qty: clamped };
    }));
  };

  const handleRemove = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const handleRemoveTokenTest = (testId: string) => {
    setPendingTokenPayload((prev: any) => {
      if (!prev) return null;
      const updatedTests = (prev.tests || []).filter((t: any) => t.id !== testId);
      const updatedTestIds = (prev.testIds || []).filter((id: string) => id !== testId);
      
      const consultFee = prev.isUpfront ? (prev.doctorFee || 0) : 0;
      const testsTotal = updatedTests.reduce((sum: number, t: any) => sum + (prev.customLabPrices?.[t.id] ?? t.price ?? 0), 0);
      const servicesTotal = (prev.services || []).reduce((sum: number, s: any) => sum + (prev.customServicePrices?.[s.id] ?? s.price ?? 0), 0);
      const newExpectedTotal = consultFee + testsTotal + servicesTotal;

      if (!prev.doctorId && updatedTests.length === 0 && (prev.services || []).length === 0) {
        return null;
      }

      return {
        ...prev,
        tests: updatedTests,
        testIds: updatedTestIds,
        expectedTotal: newExpectedTotal,
      };
    });
    toast.success("Lab test removed from checkout.");
  };

  const handleRemoveTokenService = (serviceId: string) => {
    setPendingTokenPayload((prev: any) => {
      if (!prev) return null;
      const updatedServices = (prev.services || []).filter((s: any) => s.id !== serviceId);
      const updatedServiceIds = (prev.serviceIds || []).filter((id: string) => id !== serviceId);

      const consultFee = prev.isUpfront ? (prev.doctorFee || 0) : 0;
      const testsTotal = (prev.tests || []).reduce((sum: number, t: any) => sum + (prev.customLabPrices?.[t.id] ?? t.price ?? 0), 0);
      const servicesTotal = updatedServices.reduce((sum: number, s: any) => sum + (prev.customServicePrices?.[s.id] ?? s.price ?? 0), 0);
      const newExpectedTotal = consultFee + testsTotal + servicesTotal;

      if (!prev.doctorId && (prev.tests || []).length === 0 && updatedServices.length === 0) {
        return null;
      }

      return {
        ...prev,
        services: updatedServices,
        serviceIds: updatedServiceIds,
        expectedTotal: newExpectedTotal,
      };
    });
    toast.success("Extra service removed from checkout.");
  };

  const handleRemoveAppointmentLineItem = async (lineItemId: string) => {
    if (!pendingAppointmentPayload) return;

    if (pendingAppointmentPayload.invoice?.id) {
      try {
        await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/billing/invoices/${pendingAppointmentPayload.invoice.id}/items/${lineItemId}`, {
          method: "DELETE"
        });
      } catch (e) {
        console.warn("Could not delete from backend draft invoice:", e);
      }
    }

    setPendingAppointmentPayload((prev: any) => {
      if (!prev) return null;
      const remainingItems = (prev.invoice?.lineItems || []).filter((li: any) => li.id !== lineItemId);
      const newSubtotal = remainingItems.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
      const newTotal = Math.max(0, newSubtotal - (prev.invoice?.discountAmount || 0));

      return {
        ...prev,
        invoice: prev.invoice ? {
          ...prev.invoice,
          lineItems: remainingItems,
          subtotal: newSubtotal,
          totalAmount: newTotal,
        } : prev.invoice
      };
    });
    toast.success("Item removed from checkout.");
  };

  const addToCart = (med: Medicine) => {
    const activeBatches = (med.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
    const bottlePrice = activeBatches.length > 0 
      ? activeBatches[0].unitPrice 
      : (med.stockBatches && med.stockBatches.length > 0 ? med.stockBatches[0].unitPrice : (med.retailPrice ?? (med as any).price ?? 0));
    const packSize = med.packSize ?? 1;
    const syrup = isSyrupMedication({ form: med.form, unit: med.unit, packSize });
    const syrupLine = syrup && packSize > 1 ? calculateSyrupLineItem(packSize, bottlePrice, packSize) : null;

    setCart(prev => {
      const exists = prev.find(i => i.id === med.id);
      if (exists) {
        return prev.map(i => {
          if (i.id !== med.id) return i;
          const step = i.isSyrup && i.packSize && i.packSize > 1 ? i.packSize : 1;
          const nextQty = i.qty + step;
          if (i.isSyrup) {
            const pricePerMl = i.syrupPricePerMl ?? (i.packSize && i.packSize > 1 ? Number((i.price / i.packSize).toFixed(2)) : i.price);
            return {
              ...i,
              qty: nextQty,
              syrupVolumeMl: nextQty,
              syrupPricePerMl: pricePerMl,
              syrupLineTotal: Number((nextQty * pricePerMl).toFixed(2))
            };
          }
          return { ...i, qty: nextQty };
        });
      }
      
      return [...prev, {
        id: med.id,
        name: med.name,
        qty: syrup && syrupLine ? packSize : 1,
        price: syrup && syrupLine ? syrupLine.pricePerMl : bottlePrice,
        unit: med.unit,
        packSize,
        isSyrup: syrup,
        syrupVolumeMl: syrup && syrupLine ? packSize : undefined,
        syrupPricePerMl: syrup && syrupLine ? syrupLine.pricePerMl : undefined,
        syrupLineTotal: syrup && syrupLine ? syrupLine.lineTotal : undefined,
      }];
    });
    setSearchInput("");
    setActiveDrugSearch(false);
    
    // Auto-focus the quantity input after it renders
    setTimeout(() => {
      document.getElementById(`qty-input-${med.id}`)?.focus();
    }, 100);
  };

  const processBarcode = async (code: string) => {
    if (!code) return;
    if (isSearchingBarcode) return; // Guard against concurrent/duplicate barcode scans

    setIsSearchingBarcode(true);
    setSearchingBarcodeCode(code);

    try {
      // Use the unified barcode API
      const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/barcode/${code}`);
      if (!res.ok) {
        toast.error(`No item found for barcode ${code}`);
        return;
      }
      
      const { type, data } = await res.json();

      if (type === "PRESCRIPTION") {
        const rx = data;

        if (rx && rx.status === "DISPENSED") {
          toast.error("This prescription has already been dispensed.");
          return;
        }

        if (rx && rx.items) {
          const cartItems: CartItem[] = rx.items
            .filter((item: any) => item.medicineId && item.medicine)
            .map((item: any) => {
              const doseQty = item.dispenseQty || calculateDispenseQuantity(item);
              const stockQty = calculateStockUnits(doseQty, item.medicine?.packSize ?? 1, item.medicine?.unit);
              const finalQty = item.dispenseQty != null && Number(item.dispenseQty) >= 1 ? Number(item.dispenseQty) : stockQty;
              const activeBatches = (item.medicine.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
              const bottlePrice = activeBatches.length > 0
                ? activeBatches[0].unitPrice
                : (item.medicine.stockBatches?.[0]?.unitPrice ?? item.medicine.retailPrice ?? 0);
              const packSize = item.medicine.packSize ?? 1;
              const syrup = isSyrupMedication({ form: item.medicine.form, doseUnit: item.doseUnit, unit: item.medicine.unit, packSize });
              // For syrups: finalQty is in ml (dose units), not bottles
              const volumeMl = syrup ? doseQty : 0;
              const syrupLine = syrup && packSize > 1
                ? calculateSyrupLineItem(volumeMl, bottlePrice, packSize)
                : null;
              return {
                id: item.medicine.id,
                name: item.medicine.name,
                qty: syrup ? volumeMl : finalQty,
                price: syrup && syrupLine ? syrupLine.pricePerMl : bottlePrice,
                unit: item.medicine.unit,
                packSize,
                isSyrup: syrup,
                syrupVolumeMl: syrup ? volumeMl : undefined,
                syrupPricePerMl: syrup && syrupLine ? syrupLine.pricePerMl : undefined,
                syrupLineTotal: syrup && syrupLine ? syrupLine.lineTotal : undefined,
              } satisfies CartItem;
            });
          
          if (cartItems.length > 0) {
            setCart(prev => {
              const updated = [...prev];
              for (const rxItem of cartItems) {
                const idx = updated.findIndex((i) => i.id === rxItem.id);
                if (idx >= 0) {
                  updated[idx] = { ...updated[idx], qty: updated[idx].qty + rxItem.qty };
                } else {
                  updated.push(rxItem);
                }
              }
              return updated;
            });
            setActivePrescriptionId(code);
            if (rx.patientId) setActivePatientId(rx.patientId);
            if (rx.visitId) setActiveVisitId(rx.visitId);
            apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${code}/status`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "IN_PROGRESS" }),
            }).catch(console.error);
            notifyRxStatus(code, "IN_PROGRESS");
            toast.success(`Prescription loaded via barcode scan.`);
          }
        }
      } else if (type === "MEDICINE") {
        addToCart(data);
        toast.success(`Added ${data.name}`);
      } else if (type === "EXTRA_SERVICE") {
        setCart(prev => {
          const exists = prev.find(i => i.id === data.id);
          if (exists) {
            return prev.map(i => i.id === data.id ? { ...i, qty: i.qty + 1 } : i);
          }
          return [...prev, { id: data.id, name: data.title, qty: 1, price: data.price }];
        });
        toast.success(`Added ${data.title}`);
      } else if (type === "APPOINTMENT") {
        const { appointment, allAppointments, invoice, prescriptions, consultationPaid } = data;
        if (appointment.status === "CANCELLED") {
          toast.error("This appointment has been CANCELLED.");
          return;
        }

        const fee = appointment.User?.consultationFee || 2500;
        const isUpfront = appointment.User?.feeType === "UPFRONT";
        const hasUnpaidInvoice = !!(invoice && invoice.lineItems?.length > 0);
        const hasUnpaidPrescriptions = !!(prescriptions && prescriptions.some((p: any) => p.status !== "DISPENSED" && p.items?.length > 0));

        if (consultationPaid && !hasUnpaidInvoice && !hasUnpaidPrescriptions) {
          setSearchInput("");
          toast.info(`Visit ${appointment.bookingReference || appointment.tokenNumber} is already fully paid.`);
          return;
        }

        setPendingAppointmentPayload({
          appointmentId: appointment.id,
          tokenNumber: appointment.tokenNumber,
          bookingReference: appointment.bookingReference,
          patientName: appointment.Patient?.fullName,
          doctorName: appointment.User?.fullName,
          doctorId: appointment.doctorId,
          isUpfront,
          fee,
          invoice,
          allAppointments,
          consultationPaid,
          isAppointmentCheckout: true
        });

        // Auto-load all active prescriptions into the RX cart if available
        if (prescriptions && prescriptions.length > 0) {
          const allCartItems: CartItem[] = [];
          for (const rx of prescriptions) {
            if (rx.status !== "DISPENSED" && rx.items) {
              const items: CartItem[] = rx.items
                .filter((item: any) => item.medicineId && item.medicine)
                .map((item: any) => {
                  const doseQty = item.dispenseQty || calculateDispenseQuantity(item);
                  const stockQty = calculateStockUnits(doseQty, item.medicine?.packSize ?? 1, item.medicine?.unit);
                  const finalQty = item.dispenseQty != null && Number(item.dispenseQty) >= 1 ? Number(item.dispenseQty) : stockQty;
                  const activeBatches = (item.medicine.stockBatches || []).filter((b: any) => (b.currentQuantity ?? 1) > 0);
              const bottlePrice = activeBatches.length > 0
                ? activeBatches[0].unitPrice
                : (item.medicine.stockBatches?.[0]?.unitPrice ?? item.medicine.retailPrice ?? 0);
                  const packSize = item.medicine.packSize ?? 1;
                  const syrup = isSyrupMedication({ form: item.medicine.form, doseUnit: item.doseUnit, unit: item.medicine.unit, packSize });
                  const volumeMl = syrup ? doseQty : 0;
                  const syrupLine = syrup && packSize > 1
                    ? calculateSyrupLineItem(volumeMl, bottlePrice, packSize)
                    : null;
                  return {
                    id: item.medicine.id,
                    name: item.medicine.name,
                    qty: syrup ? volumeMl : finalQty,
                    price: syrup && syrupLine ? syrupLine.pricePerMl : bottlePrice,
                    unit: item.medicine.unit,
                    packSize,
                    isSyrup: syrup,
                    syrupVolumeMl: syrup ? volumeMl : undefined,
                    syrupPricePerMl: syrup && syrupLine ? syrupLine.pricePerMl : undefined,
                    syrupLineTotal: syrup && syrupLine ? syrupLine.lineTotal : undefined,
                  } satisfies CartItem;
                });
              allCartItems.push(...items);

              apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${rx.id}/status`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "IN_PROGRESS" }),
              }).catch(console.error);
              notifyRxStatus(rx.id, "IN_PROGRESS");
            }
          }

          if (allCartItems.length > 0) {
            setCart(prev => {
              const updated = [...prev];
              for (const rxItem of allCartItems) {
                const idx = updated.findIndex((i) => i.id === rxItem.id);
                if (idx >= 0) {
                  updated[idx] = { ...updated[idx], qty: rxItem.qty };
                } else {
                  updated.push(rxItem);
                }
              }
              return updated;
            });
            setActivePrescriptionId(prescriptions[0]?.id);
            if (prescriptions[0]?.patientId) setActivePatientId(prescriptions[0].patientId);
            if (prescriptions[0]?.visitId) setActiveVisitId(prescriptions[0].visitId);
          }
        }

        setSearchInput("");
        toast.success(`Visit ${appointment.bookingReference || appointment.tokenNumber} loaded for checkout.`);
      }
    } catch (e) {
      console.error(e);
      toast.error(`Error processing barcode ${code}`);
    } finally {
      setIsSearchingBarcode(false);
      setSearchingBarcodeCode(null);
    }
  };

  useBarcodeScanner((barcode) => {
    if (!isSearchingBarcode) {
      processBarcode(barcode);
    }
  });

  const handleBarcodeScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isSearchingBarcode) return;
      const code = searchInput.trim();
      setSearchInput("");
      processBarcode(code);
    }
  };

  const handlePaymentMethodSelect = (method: "CASH" | "CARD" | "BANK" | "QR") => {
    setPaymentMethod(method);
    if (method === "QR") {
      updateState({
        ...state,
        checkout: { method, status: "PAYING" }
      });
    } else {
      updateState({
        ...state,
        checkout: { method: null, status: "IDLE" }
      });
    }
  };

  const handleCloseCheckout = (_cancelled = false) => {
    // Closing the checkout modal does NOT cancel the active prescription
    // Preserves activePrescriptionId and cart so cashier can adjust items and re-checkout
    setIsCheckoutOpen(false);
    setPaymentMethod(null);
    setReceiptData(null);
    setTokenReceiptData(null);
    setReceivedAmountInput("");
    setDiscountType("NONE");
    setCustomDiscountValue("");
    setDiscountReason("");
    if (!_cancelled) {
      setPosPatientName("");
      setPosPatientPhone("");
      setPosPatientAge("");
    }
    updateState({
      ...state,
      checkout: { method: null, status: "IDLE" }
    });
  };

  const handleCancelPrescription = () => {
    if (activePrescriptionId) {
      apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${activePrescriptionId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PENDING" }),
      }).catch((e) => console.error("Failed to revert Rx status:", e));
      notifyRxStatus(activePrescriptionId, "PENDING");
      setActivePrescriptionId(null);
    }
    setCart([]);
    setPendingAppointmentPayload(null);
    setPendingTokenPayload(null);
    setPosPatientName("");
    setPosPatientPhone("");
    setPosPatientAge("");
    toast.info("Prescription cancelled. Cart cleared.");
  };

  const handleOpenCheckout = () => {
    if (cart.length === 0 && !pendingTokenPayload && !pendingAppointmentPayload) {
      toast.error("Cart is empty.");
      return;
    }
    setReceivedAmountInput("");
    setIsCheckoutOpen(true);
  };

  return (
    <div className="flex-1 flex h-full flex-col p-4 gap-4">
      <div className="flex justify-between items-center bg-card p-3 border border-border rounded-lg shadow-sm shrink-0">
        <div className="flex items-center gap-3">
          <ShoppingCart className="w-5 h-5 text-primary" />
          <h2 className="font-semibold text-lg flex items-center gap-2">
            Point of Sale
            {activePrescriptionId && (
              <span className="text-xs font-bold bg-primary text-primary-foreground px-2 py-0.5 rounded-full animate-pulse">
                RX ACTIVE
              </span>
            )}
          </h2>
        </div>
        <div className="flex gap-2">
          {activePrescriptionId && (
            <Button variant="outline" size="sm" onClick={handleCancelPrescription} className="border-destructive text-destructive hover:bg-destructive/10">
              Cancel Rx
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsCashoutOpen(true)}
            className="border-amber-500 text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950 font-semibold"
          >
            <Banknote className="w-4 h-4 mr-1 text-amber-600" /> Cashout
          </Button>
          <POSHistoryModal />
          <Button
            variant="outline"
            size="sm"
            onClick={() => hardwareService.openCustomerDisplayWindow('/customer-display')}
            className="gap-1.5"
            title="Open Customer Checkout Monitor on Secondary Screen"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Customer Screen</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsHardwareModalOpen(true)}
            className="gap-1.5"
            title="Configure Customer Pole & Dual Display"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Displays</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsHardwareModalOpen(true)}
            className="gap-1.5"
            title="Configure Customer & Pole Display Hardware"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Display Setup
          </Button>
        </div>
      </div>

      {/* Barcode Searching Status Banner */}
      {isSearchingBarcode && (
        <div className="bg-primary/5 border border-primary/20 text-primary px-3 py-2 rounded-lg flex items-center justify-between text-xs font-medium animate-in fade-in slide-in-from-top-1 shrink-0">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
            <span>Resolving barcode <strong className="font-mono text-foreground font-semibold">{searchingBarcodeCode}</strong> across visits, prescriptions, and services...</span>
          </div>
          <span className="text-[11px] text-muted-foreground bg-background px-2 py-0.5 rounded border border-border">Searching Manifest</span>
        </div>
      )}

      {/* Barcode/Search Input */}
      <div className="relative shrink-0">
        {isSearchingBarcode ? (
          <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-primary animate-spin" />
        ) : (
          <ScanLine className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        )}
        <Input
          placeholder={isSearchingBarcode ? `Searching visit manifest for ${searchingBarcodeCode}...` : "Scan barcode or search medicine..."}
          className={cn(
            "pl-9 bg-background border-border transition-all",
            isSearchingBarcode && "border-primary/50 ring-2 ring-primary/20 bg-primary/[0.02]"
          )}
          value={searchInput}
          disabled={isSearchingBarcode}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setActiveDrugSearch(true);
          }}
          onFocus={() => setActiveDrugSearch(true)}
          onBlur={() => setTimeout(() => setActiveDrugSearch(false), 200)}
          onKeyDown={handleBarcodeScan}
          autoFocus
        />

        {isSearchingBarcode && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold animate-pulse shadow-sm">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Searching...</span>
          </div>
        )}
        
        {activeDrugSearch && searchInput.length > 0 && (
          <div className="absolute z-50 w-full mt-1 bg-card text-card-foreground border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
            {availableMedicines.filter((m) => m.name.toLowerCase().includes(searchInput.toLowerCase()) || m.barcode?.includes(searchInput)).length > 0 ? (
              availableMedicines.filter((m) => m.name.toLowerCase().includes(searchInput.toLowerCase()) || m.barcode?.includes(searchInput)).map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  className="w-full text-left px-4 py-3 text-sm hover:bg-muted/50 focus:bg-muted/50 focus:outline-none flex justify-between items-center border-b last:border-0"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addToCart(m);
                  }}
                >
                  <div>
                    <div className="font-medium text-foreground">{m.name}</div>
                    <div className="text-xs text-muted-foreground">{m.barcode ? `Barcode: ${m.barcode}` : 'No barcode'}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-primary">LKR {m.stockBatches?.find((b: any) => (b.currentQuantity ?? 0) > 0)?.unitPrice || m.stockBatches?.[0]?.unitPrice || m.retailPrice || 0}</div>
                    <div className="text-xs text-muted-foreground">
                      {(() => {
                        const stockCount = m.stockBatches?.reduce((sum: number, b: { currentQuantity?: number }) => sum + (b.currentQuantity || 0), 0) || 0;
                        const isLqd = ["Syrup", "Suspension", "Liquid"].includes(m.form || "") || m.unit === "Bottle";
                        const pSize = m.packSize && m.packSize > 1 ? m.packSize : 1;
                        if (isLqd && pSize > 1) {
                          return `Stock: ${stockCount} ${stockCount === 1 ? 'Bottle' : 'Bottles'} (${stockCount * pSize} ml)`;
                        }
                        if (pSize > 1) {
                          return `Stock: ${stockCount} ${m.unit || 'Packs'} (${stockCount * pSize} Tabs)`;
                        }
                        return `Stock: ${stockCount} ${m.unit ? (stockCount === 1 ? m.unit : `${m.unit}s`) : 'units'}`;
                      })()}
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <div className="px-4 py-3 text-sm text-muted-foreground">No medicines found.</div>
            )}
          </div>
        )}
      </div>

      {/* Quick Add Extra Services & Lab Tests Toolbar */}
      <div className="flex items-center justify-between gap-2 shrink-0 bg-muted/40 p-2 rounded-lg border border-border/60">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Quick Add:</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAddServiceModalType("LAB")}
            data-testid="pos-add-lab-test-btn"
            className="h-7 text-xs font-bold gap-1.5 border-blue-500/30 text-blue-600 hover:bg-blue-500/10 shadow-xs"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            + Add Lab Test
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAddServiceModalType("EXTRA_SERVICE")}
            data-testid="pos-add-extra-service-btn"
            className="h-7 text-xs font-bold gap-1.5 border-purple-500/30 text-purple-600 hover:bg-purple-500/10 shadow-xs"
          >
            <Activity className="w-3.5 h-3.5" />
            + Add Extra Service
          </Button>
        </div>
        {pendingAppointmentPayload && (
          <Badge variant="outline" className="text-xs font-mono font-bold bg-primary/10 text-primary border-primary/20">
            Visit #{pendingAppointmentPayload.bookingReference || pendingAppointmentPayload.tokenNumber}
          </Badge>
        )}
      </div>

      {/* Cart Table */}
      <div className="flex-1 min-h-0 bg-card border border-border rounded-lg overflow-auto">
        <Table>
          <TableHeader className="bg-muted sticky top-0 z-10">
            <TableRow className="border-border">
              <TableHead>Item</TableHead>
              <TableHead className="w-24 text-right">Qty</TableHead>
              <TableHead className="w-32 text-right">Price</TableHead>
              <TableHead className="w-32 text-right">Total</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cart.map((item) => {
              const stockInfo = getCartItemStock(item);
              const isInsufficient = stockInfo.isInsufficient;

              return (
                <TableRow
                  key={item.id}
                  className={cn(
                    "border-border transition-colors",
                    isInsufficient && "bg-red-500/10 border-red-500/30"
                  )}
                >
                  <TableCell className="font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <span className={cn(isInsufficient && "text-red-700 dark:text-red-400 font-bold")}>
                        {item.name}
                      </span>
                      {item.department === "LAB" && (
                        <Badge variant="outline" className="text-[10px] font-bold text-blue-600 bg-blue-500/10 border-blue-500/20" data-testid={`badge-lab-${item.id}`}>
                          Lab Test
                        </Badge>
                      )}
                      {item.department === "EXTRA_SERVICE" && (
                        <Badge variant="outline" className="text-[10px] font-bold text-purple-600 bg-purple-500/10 border-purple-500/20" data-testid={`badge-svc-${item.id}`}>
                          Extra Service
                        </Badge>
                      )}
                      {isInsufficient && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/30">
                          {stockInfo.isOutOfStock ? "Out of Stock" : "Insufficient Stock"}
                        </span>
                      )}
                    </div>
                    {(item.dosage || item.frequency || item.duration || item.instructions) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        {item.dosage && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold text-[11px]">
                            {item.dosage}
                          </span>
                        )}
                        {item.frequency && (
                          <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium text-[11px]">
                            {item.frequency}
                          </span>
                        )}
                        {item.duration && (
                          <span className="text-[11px] text-muted-foreground font-normal">
                            • {item.duration}
                          </span>
                        )}
                        {item.instructions && (
                          <div className="w-full text-[11px] italic text-muted-foreground bg-muted/40 px-2 py-0.5 rounded border border-border/50 mt-0.5">
                            {item.instructions}
                          </div>
                        )}
                      </div>
                    )}
                    {isInsufficient && (
                      <div className="text-[11px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1 mt-0.5">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>
                          {stockInfo.isOutOfStock
                            ? `0 ${stockInfo.unitLabel} available in pharmacy`
                            : stockInfo.isSyrup
                              ? `Only ${stockInfo.available} ml in stock (${stockInfo.stockUnits} ${stockInfo.stockUnits === 1 ? 'bottle' : 'bottles'}) (requested: ${item.qty} ml)`
                              : stockInfo.packSize > 1
                                ? `Only ${stockInfo.available} ${stockInfo.unitLabel} in stock (${stockInfo.stockUnits} packs) (requested: ${item.qty})`
                                : `Only ${stockInfo.available} ${stockInfo.unitLabel} in stock (requested: ${item.qty})`}
                        </span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Input
                        id={`qty-input-${item.id}`}
                        data-testid={`qty-input-${item.id}`}
                        type="number"
                        min={1}
                        value={item.qty}
                        className={cn(
                          "w-16 h-8 text-right bg-background border-border text-foreground",
                          isInsufficient && "border-red-500 focus-visible:ring-red-500 text-red-600 font-bold"
                        )}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          handleQtyChange(item.id, isNaN(val) ? 1 : Math.max(1, val));
                        }}
                        onFocus={(e) => e.target.select()}
                      />
                      {item.unit && (
                        <span className="text-[10px] text-muted-foreground font-medium shrink-0">
                          {item.isSyrup ? 'ml' : (item.unit.toLowerCase().endsWith('s') ? item.unit : `${item.unit}s`)}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {item.isSyrup && item.syrupPricePerMl != null
                      ? `LKR ${item.syrupPricePerMl.toFixed(2)}/ml`
                      : (item.unit && item.isMedicine !== false
                          ? formatMedicationUnitPrice(item.price, item.unit, false, true)
                          : `LKR ${item.price.toFixed(2)}`)}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {item.isSyrup && item.syrupLineTotal != null
                      ? `LKR ${item.syrupLineTotal.toFixed(2)}`
                      : `LKR ${(item.price * item.qty).toFixed(2)}`}
                  </TableCell>
                  <TableCell>
                    <Button
                      id={`btn-remove-cart-${item.id}`}
                      data-testid={`btn-remove-cart-${item.id}`}
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                      onClick={() => handleRemove(item.id)}
                      title="Remove Item from POS"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            

            {/* Render Token Payload Itemized */}
            {pendingTokenPayload && (
              <>
                {pendingTokenPayload.doctorId && (
                  <TableRow className="border-border bg-primary/5">
                    <TableCell className="font-medium text-primary">
                      Consultation - Dr. {pendingTokenPayload.doctorName}
                      <div className="text-xs text-muted-foreground font-normal">
                        Patient: {pendingTokenPayload.patientName || "Walk-in"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">1</TableCell>
                    <TableCell className="text-right">
                      {pendingTokenPayload.isUpfront ? `LKR ${(pendingTokenPayload.doctorFee || 0).toFixed(2)}` : "Post Pay"}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {pendingTokenPayload.isUpfront ? `LKR ${(pendingTokenPayload.doctorFee || 0).toFixed(2)}` : "LKR 0.00"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className="text-[10px] text-muted-foreground border-border inline-flex items-center gap-1 font-normal py-0.5">
                        <Lock className="w-2.5 h-2.5" /> Doctor Fee (Locked)
                      </Badge>
                    </TableCell>
                  </TableRow>
                )}

                {pendingTokenPayload.tests.map((test: any, idx: number) => (
                  <TableRow key={`test-${idx}`} className="border-border bg-blue-500/5">
                    <TableCell className="font-medium text-blue-600">
                      {test.name}
                      <div className="text-xs text-muted-foreground font-normal">Lab Test</div>
                    </TableCell>
                    <TableCell className="text-right">1</TableCell>
                    <TableCell className="text-right">LKR {test.price.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-medium">LKR {test.price.toFixed(2)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        id={`btn-remove-token-test-${test.id}`}
                        data-testid={`btn-remove-token-test-${test.id}`}
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                        onClick={() => handleRemoveTokenTest(test.id)}
                        title="Remove Lab Test"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}

                {pendingTokenPayload.services.map((svc: any, idx: number) => (
                  <TableRow key={`svc-${idx}`} className="border-border bg-orange-500/5">
                    <TableCell className="font-medium text-orange-600">
                      {svc.name}
                      <div className="text-xs text-muted-foreground font-normal">Extra Service</div>
                    </TableCell>
                    <TableCell className="text-right">1</TableCell>
                    <TableCell className="text-right">LKR {svc.price.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-medium">LKR {svc.price.toFixed(2)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        id={`btn-remove-token-service-${svc.id}`}
                        data-testid={`btn-remove-token-service-${svc.id}`}
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                        onClick={() => handleRemoveTokenService(svc.id)}
                        title="Remove Extra Service"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}

                <TableRow className="border-border">
                  <TableCell colSpan={4} className="text-right text-xs text-muted-foreground pt-4">
                    <span className="cursor-pointer text-red-500 hover:underline" onClick={() => setPendingTokenPayload(null)}>
                      Remove Token from POS
                    </span>
                  </TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </>
            )}

            {/* Render Phone Appointment Checkout Item */}
            {pendingAppointmentPayload && (
              <>
                {deduplicatedInvoiceItems.length > 0 && deduplicatedInvoiceItems.map((li: any, idx: number) => {
                    let bgClass = "bg-purple-500/5";
                    let textClass = "text-purple-600";
                    let subText = `Phone Booking - Token ${pendingAppointmentPayload.tokenNumber}`;

                    if (li.department === "CONSULTATION") {
                      bgClass = "bg-primary/5";
                      textClass = "text-primary";
                      subText = `Patient: ${pendingAppointmentPayload.patientName || "Walk-in"}`;
                    } else if (li.department === "LAB") {
                      bgClass = "bg-blue-500/5";
                      textClass = "text-blue-600";
                      subText = "Lab Test";
                    } else if (li.department === "SERVICE" || li.department === "EXTRA_SERVICE" || li.department === "OTHER") {
                      bgClass = "bg-orange-500/5";
                      textClass = "text-orange-600";
                      subText = "Extra Service";
                    }

                    return (
                      <TableRow key={`appt-item-${idx}`} className={`border-border ${bgClass}`}>
                        <TableCell className={`font-medium ${textClass}`}>
                          {li.description}
                          <div className="text-xs text-muted-foreground font-normal">
                            {subText}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">{li.quantity}</TableCell>
                        <TableCell className="text-right">LKR {li.unitPrice.toFixed(2)}</TableCell>
                        <TableCell className="text-right font-medium">LKR {li.total.toFixed(2)}</TableCell>
                        <TableCell className="text-right">
                          {li.department === "CONSULTATION" ? (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground border-border inline-flex items-center gap-1 font-normal py-0.5">
                              <Lock className="w-2.5 h-2.5" /> Doctor Fee (Locked)
                            </Badge>
                          ) : (
                            <Button
                              id={`btn-remove-invoice-item-${li.id}`}
                              data-testid={`btn-remove-invoice-item-${li.id}`}
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                              onClick={() => handleRemoveAppointmentLineItem(li.id)}
                              title="Remove Item from Checkout"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                
                {/* Render Consultations (Upfront or Post Pay) */}
                {pendingAppointmentPayload.allAppointments?.filter((appt: any) => appt.department === "CONSULTATION").map((appt: any, idx: number) => {
                  const isUpfront = appt.User?.feeType === "UPFRONT" || pendingAppointmentPayload.isUpfront;
                  const fee = appt.User?.consultationFee || pendingAppointmentPayload.fee || 2500;
                  const docName = appt.User?.fullName || appt.doctorName || pendingAppointmentPayload.doctorName || "Doctor";
                  const isPaid = !!pendingAppointmentPayload.consultationPaid;
                  
                  // If we have an invoice with a CONSULTATION line item, do not render a duplicate consultation row
                  if (pendingAppointmentPayload.invoice?.lineItems?.some((li: any) => li.department === "CONSULTATION")) {
                     return null;
                  }

                  return (
                    <TableRow key={`postpay-consult-${idx}`} className="border-border bg-primary/5">
                      <TableCell className="font-medium text-primary">
                        Consultation - Dr. {docName}
                        <div className="text-xs text-muted-foreground font-normal">
                          Patient: {pendingAppointmentPayload.patientName || "Walk-in"}
                          {isPaid ? " | Paid" : (!isUpfront ? " | Post Pay (Due)" : " | Upfront Pay")}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">1</TableCell>
                      <TableCell className="text-right">
                        {isPaid ? "Paid" : `LKR ${fee.toFixed(2)}`}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {isPaid ? "PAID" : `LKR ${fee.toFixed(2)}`}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="outline" className="text-[10px] text-muted-foreground border-border inline-flex items-center gap-1 font-normal py-0.5">
                          <Lock className="w-2.5 h-2.5" /> Doctor Fee (Locked)
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}

                {/* If allAppointments didn't have CONSULTATION but doctorName/fee is on pendingAppointmentPayload */}
                {!pendingAppointmentPayload.invoice?.lineItems?.some((li: any) => li.department === "CONSULTATION") && (!pendingAppointmentPayload.allAppointments || !pendingAppointmentPayload.allAppointments.some((a: any) => a.department === "CONSULTATION")) && (pendingAppointmentPayload.doctorName || pendingAppointmentPayload.fee) && (
                  <TableRow key="fallback-consult" className="border-border bg-primary/5">
                    <TableCell className="font-medium text-primary">
                      Consultation - Dr. {pendingAppointmentPayload.doctorName || "Doctor"}
                      <div className="text-xs text-muted-foreground font-normal">
                        Patient: {pendingAppointmentPayload.patientName || "Walk-in"}
                        {pendingAppointmentPayload.consultationPaid ? " | Paid" : (!isAppointmentConsultUpfront ? " | Post Pay (Due)" : " | Upfront Pay")}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">1</TableCell>
                    <TableCell className="text-right">
                      {pendingAppointmentPayload.consultationPaid ? "Paid" : `LKR ${(pendingAppointmentPayload.fee || 2500).toFixed(2)}`}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {pendingAppointmentPayload.consultationPaid ? "PAID" : `LKR ${(pendingAppointmentPayload.fee || 2500).toFixed(2)}`}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className="text-[10px] text-muted-foreground border-border inline-flex items-center gap-1 font-normal py-0.5">
                        <Lock className="w-2.5 h-2.5" /> Doctor Fee (Locked)
                      </Badge>
                    </TableCell>
                  </TableRow>
                )}
                <TableRow className="border-border">
                  <TableCell colSpan={4} className="text-right text-xs text-muted-foreground pt-4">
                    <span className="cursor-pointer text-red-500 hover:underline" onClick={() => setPendingAppointmentPayload(null)}>
                      Remove Appointment from POS
                    </span>
                  </TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </>
            )}

            {cart.length === 0 && !pendingTokenPayload && !pendingAppointmentPayload && (
              <TableRow>
                <TableCell colSpan={5} className="h-48 text-center text-muted-foreground">
                  Cart is empty. Scan an item to begin.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Totals & Checkout */}
      <div className="shrink-0 mt-auto bg-card border border-border rounded-lg p-4 space-y-3 shadow-lg">
        <div className="flex justify-between text-muted-foreground text-sm">
          <span>Subtotal</span>
          <span>LKR {subtotal.toFixed(2)}</span>
        </div>

        {/* Discount Selector */}
        <div className="space-y-1.5 pt-2 border-t border-border">
          <div className="flex justify-between items-center text-xs">
            <span className="font-medium text-muted-foreground">Discount</span>
            {discountAmount > 0 && (
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                - LKR {discountAmount.toFixed(2)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {(["NONE", "PRESET_5", "PRESET_10", "PRESET_15", "PRESET_20", "CUSTOM_PERCENT", "CUSTOM_AMOUNT"] as const).map((t) => {
              const label = t === "NONE" ? "0%" : t === "PRESET_5" ? "5%" : t === "PRESET_10" ? "10%" : t === "PRESET_15" ? "15%" : t === "PRESET_20" ? "20%" : t === "CUSTOM_PERCENT" ? "Custom %" : "Custom LKR";
              const isActive = discountType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setDiscountType(t);
                    if (t === "NONE") setCustomDiscountValue("");
                  }}
                  className={`px-2 py-1 text-xs rounded border transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground border-primary font-semibold shadow-xs"
                      : "bg-muted/50 hover:bg-muted text-muted-foreground border-border"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {(discountType === "CUSTOM_PERCENT" || discountType === "CUSTOM_AMOUNT") && (
            <div className="pt-1 flex gap-2">
              <Input
                type="number"
                value={customDiscountValue}
                onChange={(e) => setCustomDiscountValue(e.target.value)}
                placeholder={discountType === "CUSTOM_PERCENT" ? "Enter % (e.g. 8)" : "Enter LKR (e.g. 500)"}
                className="h-8 text-xs bg-background"
              />
            </div>
          )}
        </div>

        <div className="flex justify-between text-2xl font-bold text-primary pt-1 border-t border-border">
          <span>Total</span>
          <span>LKR {total.toFixed(2)}</span>
        </div>

        {hasInsufficientStock && (
          <div className="p-3 bg-red-500/15 border border-red-500/30 rounded-lg text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold uppercase tracking-wider">Cannot Checkout:</span>{" "}
              <span>One or more prescription items have insufficient stock in the pharmacy. Please remove the out-of-stock item(s) to proceed with checkout.</span>
            </div>
          </div>
        )}

        <Button
          id="btn-open-pos-checkout"
          data-testid="btn-open-pos-checkout"
          className={cn(
            "w-full h-12 text-lg",
            hasInsufficientStock && "opacity-60 cursor-not-allowed bg-muted text-muted-foreground hover:bg-muted"
          )}
          onClick={handleOpenCheckout}
          disabled={hasInsufficientStock || (cart.length === 0 && !pendingTokenPayload && !pendingAppointmentPayload)}
        >
          <CreditCard className="w-5 h-5 mr-2" />
          {hasInsufficientStock ? "Insufficient Stock — Remove Item" : "Checkout"}
        </Button>
      </div>

      {/* Checkout Overlay Modal */}
      {isCheckoutOpen && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 rounded-xl">
          <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {receiptData ? (
              <div className="p-6 flex flex-col items-center justify-center text-center space-y-6">
                <div className="w-16 h-16 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mb-2">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-foreground">Payment Successful!</h3>
                <div className="text-muted-foreground w-full p-4 bg-muted rounded-lg text-sm">
                  <div className="flex justify-between mb-1">
                    <span>Subtotal</span>
                    <span>LKR {(receiptData.subtotal || receiptData.total).toFixed(2)}</span>
                  </div>
                  {receiptData.discount !== undefined && receiptData.discount > 0 && (
                    <div className="flex justify-between mb-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <span>Discount</span>
                      <span>- LKR {receiptData.discount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between mb-1 text-base font-bold text-foreground pt-1 border-t border-border">
                    <span>Total Paid</span>
                    <span>LKR {receiptData.total.toFixed(2)}</span>
                  </div>
                  {receiptData.change > 0 && (
                    <div className="flex justify-between text-green-500 mt-1">
                      <span>Change Due</span>
                      <span className="font-bold">LKR {receiptData.change.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between mt-2 pt-1 border-t border-border text-xs">
                    <span>Method</span>
                    <span>{receiptData.paymentMethod}</span>
                  </div>
                </div>
                <div className="flex flex-col w-full gap-2 mt-4">
                  <div className="flex w-full gap-2 flex-wrap">
                    {tokenReceiptData && tokenReceiptData.length > 0 && (
                      <Button
                        id="btn-print-token"
                        variant="outline"
                        className="flex-1 h-11 text-xs font-semibold min-w-[120px]"
                        onClick={() => handlePrintToken()}
                      >
                        <Printer className="w-3.5 h-3.5 mr-1.5" /> Token (80mm)
                      </Button>
                    )}
                    {receiptData && receiptData.items && receiptData.items.length > 0 && (
                      <Button
                        id="btn-print-bill"
                        variant="outline"
                        className="flex-1 h-11 text-xs font-semibold min-w-[120px]"
                        onClick={() => handlePrintBill()}
                      >
                        <Printer className="w-3.5 h-3.5 mr-1.5" /> Bill (80mm)
                      </Button>
                    )}
                    {tokenReceiptData && tokenReceiptData.length > 0 && receiptData?.items?.length > 0 && (
                      <Button
                        id="btn-print-both"
                        variant="secondary"
                        className="flex-1 h-11 text-xs font-semibold min-w-[100px]"
                        onClick={() => handlePrintBoth()}
                      >
                        Print Both
                      </Button>
                    )}
                  </div>
                  <Button className="w-full h-11" onClick={() => handleCloseCheckout()}>
                    New Sale
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-border bg-muted flex justify-between items-center">
                  <h3 className="font-semibold text-lg">Checkout</h3>
                  <Button variant="ghost" size="sm" onClick={() => handleCloseCheckout(true)}>Cancel</Button>
                </div>
            <div className="p-4 space-y-5">
              <div className="text-center p-3 bg-muted/40 rounded-lg">
                <div className="text-xs text-muted-foreground mb-1">
                  Subtotal: LKR {subtotal.toFixed(2)}
                  {discountAmount > 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold ml-2">
                      (- LKR {discountAmount.toFixed(2)})
                    </span>
                  )}
                </div>
                <div className="text-3xl font-bold text-primary">LKR {total.toFixed(2)}</div>
              </div>

              <div className="space-y-3">
                <label className="text-sm font-medium">Payment Method</label>
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    id="btn-pay-cash"
                    data-testid="btn-pay-cash"
                    variant={paymentMethod === "CASH" ? "default" : "outline"}
                    className="h-14 flex flex-col gap-1"
                    onClick={() => handlePaymentMethodSelect("CASH")}
                  >
                    <Banknote className="w-5 h-5" /> Cash
                  </Button>
                  <Button
                    id="btn-pay-card"
                    data-testid="btn-pay-card"
                    variant={paymentMethod === "CARD" ? "default" : "outline"}
                    className="h-14 flex flex-col gap-1"
                    onClick={() => handlePaymentMethodSelect("CARD")}
                  >
                    <CreditCard className="w-5 h-5" /> Card
                  </Button>
                  <Button
                    id="btn-pay-bank"
                    data-testid="btn-pay-bank"
                    variant={paymentMethod === "BANK" ? "default" : "outline"}
                    className="h-14 flex flex-col gap-1"
                    onClick={() => handlePaymentMethodSelect("BANK")}
                  >
                    <Building className="w-5 h-5" /> Bank Transfer
                  </Button>

                </div>
              </div>

              {/* Dynamic Payment Details Input based on selection */}
              {(paymentMethod === "CASH" || paymentMethod === "BANK") && (
                <div className="space-y-2 animate-in slide-in-from-top-2">
                  <div className="flex justify-between items-end">
                    <label className="text-sm font-medium">
                      Received Amount (LKR) <span className="text-destructive">*</span>
                    </label>
                    {receivedAmountInput.trim() !== "" && !isNaN(parseFloat(receivedAmountInput)) && (parseFloat(receivedAmountInput) - total >= 0) ? (
                      <div className="text-sm font-bold text-green-600 dark:text-green-500">
                        Balance: LKR {(parseFloat(receivedAmountInput) - total).toFixed(2)}
                      </div>
                    ) : receivedAmountInput.trim() !== "" && !isNaN(parseFloat(receivedAmountInput)) && (parseFloat(receivedAmountInput) - total < 0) ? (
                      <div className="text-sm font-bold text-red-600 dark:text-red-400 animate-pulse">
                        Short by: LKR {(total - parseFloat(receivedAmountInput)).toFixed(2)}
                      </div>
                    ) : null}
                  </div>
                  <Input 
                    id="input-received-amount"
                    data-testid="input-received-amount"
                    type="number" 
                    step="any"
                    min="0"
                    value={receivedAmountInput} 
                    onChange={(e) => setReceivedAmountInput(e.target.value)}
                    placeholder="Enter received amount" 
                    required
                    className={cn(
                      "text-lg h-12",
                      receivedAmountInput.trim() !== "" && (parseFloat(receivedAmountInput) - total < 0) && "border-red-500 focus-visible:ring-red-500 bg-red-50/20 dark:bg-red-950/20 text-red-600 dark:text-red-400",
                      !receivedAmountInput.trim() && "border-amber-400/50"
                    )}
                  />
                  {!receivedAmountInput.trim() && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                      * Received amount is mandatory. Please enter the cash received from the patient.
                    </p>
                  )}
                  {receivedAmountInput.trim() !== "" && !isNaN(parseFloat(receivedAmountInput)) && (parseFloat(receivedAmountInput) - total < 0) && (
                    <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                      ⚠️ Insufficient amount. Total is LKR {total.toFixed(2)}, but received LKR {parseFloat(receivedAmountInput).toFixed(2)}. Payment cannot proceed until full payment is received.
                    </p>
                  )}
                </div>
              )}



              <Button 
                id="btn-complete-payment"
                data-testid="btn-complete-payment"
                className="w-full h-12 text-lg" 
                disabled={
                  (total > 0 && !paymentMethod) || 
                  ((paymentMethod === "CASH" || paymentMethod === "BANK") && total > 0 && (
                    !receivedAmountInput.trim() || 
                    isNaN(parseFloat(receivedAmountInput)) || 
                    parseFloat(receivedAmountInput) < total
                  ))
                }
                isLoading={isProcessing || isCardProcessing}
                loadingText="Processing..."
                onClick={async () => {
                  if (isProcessing) return;
                  setIsProcessing(true);

                  if (total > 0 && !paymentMethod) {
                     toast.error("Please select a payment method.");
                     setIsProcessing(false);
                     return;
                  }

                  const activePaymentMethod = paymentMethod || "CASH";

                  // Enforce strict check on received amount for cash / bank payments
                  if ((activePaymentMethod === "CASH" || activePaymentMethod === "BANK") && total > 0) {
                    if (!receivedAmountInput.trim() || isNaN(parseFloat(receivedAmountInput))) {
                      toast.error("Received amount is mandatory. Please enter the cash received from the patient.");
                      setIsProcessing(false);
                      return;
                    }
                    const parsedReceivedVal = parseFloat(receivedAmountInput);
                    if (parsedReceivedVal < total) {
                      const shortage = total - parsedReceivedVal;
                      toast.error(`Insufficient amount received! Total is LKR ${total.toFixed(2)}, but received LKR ${parsedReceivedVal.toFixed(2)}. Short by LKR ${shortage.toFixed(2)}.`);
                      setIsProcessing(false);
                      return;
                    }
                  }

                  if (activePaymentMethod === "CARD" && total > 0) {
                    const success = await initiateCardPayment(total);
                    if (!success) {
                      alert("Card payment failed or was cancelled.");
                      setIsProcessing(false);
                      return;
                    }
                  }

                  try {
                    const isLineItemDuplicate = (ci: any, li: any) => {
                      if (ci.name === li.description) return true;
                      if (li.department === "PHARMACY" || ci.department === "PHARMACY" || ci.isMedicine) {
                        const cleanCi = ci.name.split(" @ ")[0].trim().toLowerCase();
                        const cleanLi = (li.description || "").split(" @ ")[0].trim().toLowerCase();
                        if (cleanCi === cleanLi) return true;
                        const baseCi = cleanCi.split(" - ")[0].trim();
                        const baseLi = cleanLi.split(" - ")[0].trim();
                        if (baseCi && baseLi && baseCi === baseLi) return true;
                      }
                      return false;
                    };

                    let combinedItems = cart.map(item => ({
                      name: item.isSyrup && item.syrupVolumeMl
                        ? `${item.name} - ${item.syrupVolumeMl} ml`
                        : item.name,
                      qty: item.isSyrup && item.syrupVolumeMl ? item.syrupVolumeMl : item.qty,
                      price: item.isSyrup && item.syrupPricePerMl != null ? item.syrupPricePerMl : item.price,
                      total: item.isSyrup && item.syrupLineTotal != null ? item.syrupLineTotal : item.qty * item.price,
                      department: item.department || "PHARMACY",
                      isMedicine: !item.department || item.department === "PHARMACY"
                    }));

                    let tokenResultTokens: any[] = [];

                    let createdInvoiceId: string | null = null;
                    let receiptId: string | null = null;

                    const discountPayload = discountAmount > 0 ? {
                      type: discountDbMode,
                      value: discountRateValue,
                      amount: discountAmount,
                      reason: discountReason || undefined
                    } : undefined;

                    // 1. Generate Token if payload exists
                    if (pendingTokenPayload) {
                      const resToken = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/token`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ 
                          ...pendingTokenPayload, 
                          patientName: posPatientName.trim() || pendingTokenPayload.patientName,
                          patientPhone: posPatientPhone.trim() || pendingTokenPayload.patientPhone,
                          age: posPatientAge || pendingTokenPayload.age,
                          ageFallback: parseInt(posPatientAge, 10) || pendingTokenPayload.ageFallback,
                          paymentMethod: activePaymentMethod,
                          discount: discountPayload
                        })
                      });
                      if (resToken.ok) {
                        const tokenRes = await resToken.json();
                        tokenResultTokens = (tokenRes.data.tokens || []).map((t: any) => ({
                          ...t,
                          roomNumber: t.roomNumber || pendingTokenPayload?.roomNumber || null,
                          patientAge: t.patientAge || posPatientAge || pendingTokenPayload?.age || pendingTokenPayload?.patientAge || pendingTokenPayload?.ageFallback || null
                        }));
                        if (tokenRes.data.invoice) {
                           createdInvoiceId = tokenRes.data.invoice.id;
                           tokenRes.data.invoice.lineItems.forEach((li: any) => {
                             if (!combinedItems.some(ci => ci.name === li.description)) {
                               combinedItems.push({
                                 name: li.description,
                                 qty: li.quantity,
                                 price: li.unitPrice,
                                 total: li.total,
                                 department: li.department,
                                 isMedicine: li.department === "PHARMACY"
                               });
                             }
                           });
                        }

                        // Defensive guarantee: ensure all token consultation, lab, and extra services are included for bill printing
                        if (pendingTokenPayload.doctorId && pendingTokenPayload.isUpfront) {
                          const consultName = `Consultation - Dr. ${pendingTokenPayload.doctorName || 'Doctor'}`;
                          const fee = pendingTokenPayload.doctorFee || 2500;
                          if (!combinedItems.some(ci => ci.department === "CONSULTATION" || ci.name.includes("Consultation"))) {
                            combinedItems.push({
                              name: consultName,
                              qty: 1,
                              price: fee,
                              total: fee,
                              department: "CONSULTATION",
                              isMedicine: false
                            });
                          }
                        }

                        if (Array.isArray(pendingTokenPayload.tests)) {
                          pendingTokenPayload.tests.forEach((t: any) => {
                            const testPrice = pendingTokenPayload.customLabPrices?.[t.id] !== undefined
                              ? Number(pendingTokenPayload.customLabPrices[t.id])
                              : Number(t.price || 0);
                            if (!combinedItems.some(ci => ci.name === `Lab Test: ${t.name}` || ci.name === t.name)) {
                              combinedItems.push({
                                name: `Lab Test: ${t.name}`,
                                qty: 1,
                                price: testPrice,
                                total: testPrice,
                                department: "LAB",
                                isMedicine: false
                              });
                            }
                          });
                        }

                        if (Array.isArray(pendingTokenPayload.services)) {
                          pendingTokenPayload.services.forEach((s: any) => {
                            const svcPrice = pendingTokenPayload.customServicePrices?.[s.id] !== undefined
                              ? Number(pendingTokenPayload.customServicePrices[s.id])
                              : Number(s.price || 0);
                            if (!combinedItems.some(ci => ci.name === `Extra Service: ${s.name}` || ci.name === s.name)) {
                              combinedItems.push({
                                name: `Extra Service: ${s.name}`,
                                qty: 1,
                                price: svcPrice,
                                total: svcPrice,
                                department: "EXTRA_SERVICE",
                                isMedicine: false
                              });
                            }
                          });
                        }
                      } else {
                         const err = await resToken.json();
                         toast.error(err.error || "Token generation failed");
                         setIsProcessing(false);
                         return;
                      }
                    }

                    // 1.5 Checkout Appointment if payload exists
                    if (pendingAppointmentPayload && pendingAppointmentPayload.isAppointmentCheckout) {
                      const addedLabTestIds = cart.filter((i) => i.department === "LAB" && i.isNewAddition).map((i) => i.id);
                      const addedExtraServiceIds = cart.filter((i) => i.department === "EXTRA_SERVICE" && i.isNewAddition).map((i) => i.id);

                      const resAppt = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/checkout-appointment`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ 
                          appointmentId: pendingAppointmentPayload.appointmentId,
                          fee: pendingAppointmentPayload.consultationPaid ? 0 : (pendingAppointmentPayload.fee || 0),
                          isUpfront: isAppointmentConsultUpfront,
                          paymentMethod: activePaymentMethod,
                          discount: discountPayload,
                          addedLabTestIds,
                          addedExtraServiceIds
                        })
                      });
                      if (resAppt.ok) {
                        const apptRes = await resAppt.json();
                        // It returns { tokenNumber, department, doctorName, patientName, invoice, tokens }
                        if (apptRes.data.tokens && apptRes.data.tokens.length > 0) {
                          apptRes.data.tokens.forEach((t: any) => {
                            tokenResultTokens.push({
                              id: t.id,
                              refNo: t.bookingReference || t.refNo,
                              tokenNumber: t.tokenNumber,
                              department: t.department,
                              doctorName: t.User?.fullName || t.doctorName || apptRes.data.doctorName || "General",
                              patientName: t.Patient?.fullName || t.patientName || apptRes.data.patientName || "Walk-in",
                              patientAge: t.patientAge || t.Patient?.ageFallback || t.Patient?.age || pendingAppointmentPayload?.patientAge || null,
                              status: t.status,
                              appointmentDate: t.appointmentDate,
                              roomNumber: t.roomNumber || t.room?.roomNumber || t.User?.room?.roomNumber || t.User?.roomNumber || pendingAppointmentPayload?.roomNumber || null
                            });
                          });
                        } else {
                          tokenResultTokens.push({
                            id: apptRes.data.appointment?.id || pendingAppointmentPayload.appointmentId,
                            refNo: apptRes.data.appointment?.bookingReference || pendingAppointmentPayload.bookingReference,
                            tokenNumber: apptRes.data.tokenNumber || pendingAppointmentPayload.tokenNumber,
                            department: apptRes.data.department || "CONSULTATION",
                            doctorName: apptRes.data.doctorName || pendingAppointmentPayload.doctorName,
                            patientName: apptRes.data.patientName || pendingAppointmentPayload.patientName,
                            patientAge: apptRes.data.appointment?.Patient?.ageFallback || apptRes.data.appointment?.Patient?.age || pendingAppointmentPayload?.patientAge || null,
                            status: apptRes.data.appointment?.status || "WAITING",
                            appointmentDate: apptRes.data.appointment?.appointmentDate || new Date().toISOString(),
                            roomNumber: apptRes.data.appointment?.room?.roomNumber || apptRes.data.appointment?.roomNumber || apptRes.data.appointment?.User?.room?.roomNumber || pendingAppointmentPayload?.roomNumber || null
                          });
                        }

                        if (apptRes.data.invoice) {
                           apptRes.data.invoice.lineItems.forEach((li: any) => {
                             if (!combinedItems.some(ci => ci.name === li.description)) {
                               combinedItems.push({
                                 name: li.description,
                                 qty: li.quantity,
                                 price: li.unitPrice,
                                 total: li.total,
                                 department: li.department,
                                 isMedicine: li.department === "PHARMACY"
                               });
                             }
                           });
                        }
                      } else {
                         const err = await resAppt.json();
                         toast.error(err.error || "Appointment checkout failed");
                         setIsProcessing(false);
                         return;
                      }
                    }

                    // 1.6 If there's a pending invoice (e.g. from lab tests or consultation during Rx checkout)
                    const hasConsultInInv = pendingAppointmentPayload?.invoice?.lineItems?.some(
                      (li: any) => li.department === "CONSULTATION"
                    );

                    if (pendingAppointmentPayload && !pendingAppointmentPayload.isAppointmentCheckout && pendingAppointmentPayload.invoice) {
                       const invId = pendingAppointmentPayload.invoice.id;
                       const invAmount = pendingAppointmentPayload.invoice.totalAmount;
                       if (invId && invAmount > 0 && pendingAppointmentPayload.invoice.status === "DRAFT") {
                         const payRes = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/billing/invoices/${invId}/pay`, {
                           method: "POST",
                           headers: { "Content-Type": "application/json" },
                           body: JSON.stringify({
                             amount: Math.max(0, invAmount - (discountAmount || 0)),
                             method: activePaymentMethod,
                             discount: discountPayload
                           })
                         });
                         if (!payRes.ok) {
                           const err = await payRes.json().catch(() => ({}));
                           toast.error(err.error || "Failed to finalize consultation/lab invoice payment");
                           setIsProcessing(false);
                           return;
                         }
                         createdInvoiceId = invId;
                       }

                       pendingAppointmentPayload.invoice.lineItems.forEach((li: any) => {
                         if (!combinedItems.some(ci => ci.name === li.description)) {
                           combinedItems.push({
                             name: li.description,
                             qty: li.quantity,
                             price: li.unitPrice,
                             total: li.total,
                             department: li.department,
                             isMedicine: li.department === "PHARMACY"
                           });
                         }
                       });
                    }

                    const addedLabTestIds = cart.filter((i) => i.department === "LAB" && i.isNewAddition).map((i) => i.id);
                    const addedExtraServiceIds = cart.filter((i) => i.department === "EXTRA_SERVICE" && i.isNewAddition).map((i) => i.id);

                    // 1.7 If consultation was not in a draft invoice and not paid, or if services were added, checkout appointment
                    if (
                      pendingAppointmentPayload &&
                      !pendingAppointmentPayload.isAppointmentCheckout &&
                      ((!pendingAppointmentPayload.consultationPaid && !hasConsultInInv) || (addedLabTestIds.length > 0 || addedExtraServiceIds.length > 0)) &&
                      pendingAppointmentPayload.appointmentId
                    ) {
                      const resAppt = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/checkout-appointment`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ 
                          appointmentId: pendingAppointmentPayload.appointmentId,
                          fee: pendingAppointmentPayload.consultationPaid ? 0 : (pendingAppointmentPayload.fee || 2500),
                          isUpfront: isAppointmentConsultUpfront,
                          paymentMethod: activePaymentMethod,
                          discount: discountPayload,
                          addedLabTestIds,
                          addedExtraServiceIds
                        })
                      });
                      if (resAppt.ok) {
                        const apptRes = await resAppt.json();
                        if (apptRes.data?.invoice?.lineItems?.length > 0) {
                          createdInvoiceId = apptRes.data.invoice.id;
                          apptRes.data.invoice.lineItems.forEach((li: any) => {
                            if (!combinedItems.some(ci => ci.name === li.description)) {
                              combinedItems.push({
                                name: li.description,
                                qty: li.quantity,
                                price: li.unitPrice,
                                total: li.total,
                                department: li.department,
                                isMedicine: li.department === "PHARMACY"
                              });
                            }
                          });
                        } else if (!hasConsultInInv && !pendingAppointmentPayload.consultationPaid) {
                          combinedItems.push({
                            name: `Consultation - Dr. ${pendingAppointmentPayload.doctorName || 'Doctor'}`,
                            qty: 1,
                            price: pendingAppointmentPayload.fee || 2500,
                            total: pendingAppointmentPayload.fee || 2500,
                            department: "CONSULTATION",
                            isMedicine: false
                          });
                        }
                      }
                    }

                    // 1.8 Standalone POS Cart Sale (Direct walk-in without appointment or token booking)
                    if (!pendingTokenPayload && !pendingAppointmentPayload) {
                      const hasNonMedicineItems = cart.some(i => i.department === "LAB" || i.department === "EXTRA_SERVICE");
                      if (hasNonMedicineItems) {
                        const directSaleRes = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/pos-direct-sale`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            patientId: activePatientId,
                            patientName: posPatientName.trim() || undefined,
                            patientPhone: posPatientPhone.trim() || undefined,
                            patientAge: parseInt(posPatientAge, 10) || undefined,
                            paymentMethod: activePaymentMethod,
                            discount: discountPayload,
                            items: cart.map(i => ({
                              id: i.id,
                              name: i.name,
                              price: i.price,
                              qty: i.qty,
                              department: i.department || "PHARMACY",
                              isMedicine: !i.department || i.department === "PHARMACY",
                              isSyrup: i.isSyrup,
                              syrupVolumeMl: i.syrupVolumeMl,
                              packSize: i.packSize
                            }))
                          })
                        });

                        if (directSaleRes.ok) {
                          const saleData = await directSaleRes.json();
                          if (saleData.data?.invoice) {
                            createdInvoiceId = saleData.data.invoice.id;
                            receiptId = saleData.data.bookingReference || saleData.data.invoice.id;
                            saleData.data.invoice.lineItems?.forEach((li: any) => {
                              if (!combinedItems.some(ci => isLineItemDuplicate(ci, li))) {
                                combinedItems.push({
                                  name: li.description,
                                  qty: li.quantity,
                                  price: li.unitPrice,
                                  total: li.total,
                                  department: li.department,
                                  isMedicine: li.department === "PHARMACY"
                                });
                              }
                            });
                          }
                          if (saleData.data?.tokens && saleData.data.tokens.length > 0) {
                            saleData.data.tokens.forEach((t: any) => {
                              tokenResultTokens.push({
                                id: t.id,
                                refNo: t.refNo,
                                tokenNumber: t.tokenNumber,
                                department: t.department,
                                doctorName: t.department === "LAB" ? "Laboratory" : "Extra Service",
                                patientName: saleData.data.patient?.fullName || posPatientName || "Walk-in Patient",
                                status: t.status,
                                appointmentDate: t.appointmentDate,
                                roomNumber: t.roomNumber || null
                              });
                            });
                          }
                        } else {
                          const err = await directSaleRes.json().catch(() => ({}));
                          toast.error(err.error || "Direct sale processing failed");
                          setIsProcessing(false);
                          return;
                        }
                      } else {
                        // Pure medicine walk-in sale
                        const medicineCartItems = cart.filter(i => !i.department || i.department === "PHARMACY");
                        if (medicineCartItems.length > 0) {
                          const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/sell`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ 
                              items: medicineCartItems, 
                              paymentMethod: activePaymentMethod,
                              prescriptionId: activePrescriptionId,
                              patientId: activePatientId,
                              visitId: activeVisitId,
                              discount: discountPayload
                            })
                          });
                          
                          if (res.ok) {
                            const responseData = await res.json();
                            receiptId = responseData.invoiceId || responseData.invoice?.id || responseData.id || receiptId;
                            if (responseData.invoice?.id) {
                              createdInvoiceId = responseData.invoice.id;
                            }
                            if (responseData.invoice?.lineItems) {
                              responseData.invoice.lineItems.forEach((li: any) => {
                                if (!combinedItems.some(ci => isLineItemDuplicate(ci, li))) {
                                  combinedItems.push({
                                    name: li.description,
                                    qty: li.quantity,
                                    price: li.unitPrice,
                                    total: li.total,
                                    department: li.department,
                                    isMedicine: li.department === "PHARMACY"
                                  });
                                }
                              });
                            }
                          } else {
                            const err = await res.json();
                            toast.error(err.error || "Pharmacy payment failed");
                            setIsProcessing(false);
                            return;
                          }
                        }
                      }
                    } else {
                      // If appointment/token was checked out, process any prescription medicine items
                      const medicineCartItems = cart.filter(i => !i.department || i.department === "PHARMACY");
                      if (medicineCartItems.length > 0) {
                        const res = await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/sell`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ 
                            items: medicineCartItems, 
                            paymentMethod: activePaymentMethod,
                            prescriptionId: activePrescriptionId,
                            patientId: activePatientId,
                            visitId: activeVisitId,
                            discount: discountPayload
                          })
                        });
                        
                        if (res.ok) {
                          const responseData = await res.json();
                          receiptId = pendingAppointmentPayload?.bookingReference || pendingTokenPayload?.refNo || createdInvoiceId || responseData.invoiceId || responseData.invoice?.id || responseData.id || receiptId;
                          if (responseData.invoice?.lineItems) {
                            responseData.invoice.lineItems.forEach((li: any) => {
                              if (!combinedItems.some(ci => isLineItemDuplicate(ci, li))) {
                                combinedItems.push({
                                  name: li.description,
                                  qty: li.quantity,
                                  price: li.unitPrice,
                                  total: li.total,
                                  department: li.department,
                                  isMedicine: li.department === "PHARMACY"
                                });
                              }
                            });
                          }
                        } else {
                          const err = await res.json();
                          toast.error(err.error || "Pharmacy payment failed");
                          setIsProcessing(false);
                          return;
                        }
                      }
                    }

                    // Add any added extra services / lab tests from cart to combinedItems for printing fallback
                    const nonMedicineCartItems = cart.filter(i => i.department === "LAB" || i.department === "EXTRA_SERVICE");
                    nonMedicineCartItems.forEach(item => {
                      if (!combinedItems.some(ci => ci.name.includes(item.name))) {
                        combinedItems.push({
                          name: item.department === "LAB" ? `Lab Test: ${item.name}` : `Service: ${item.name}`,
                          qty: item.qty,
                          price: item.price,
                          total: item.price * item.qty,
                          department: item.department || "EXTRA_SERVICE",
                          isMedicine: false
                        });
                      }
                    });

                    receiptId = receiptId || tokenResultTokens?.[0]?.refNo || pendingAppointmentPayload?.bookingReference || createdInvoiceId || `TXN-${Date.now()}`;
                    
                    // 3. Finalize
                    const parsedReceived = parseFloat(receivedAmountInput) || total;
                    const amountPaid = (activePaymentMethod === "CASH" || activePaymentMethod === "BANK") ? parsedReceived : total;
                    const changeDue = (activePaymentMethod === "CASH" || activePaymentMethod === "BANK") ? Math.max(0, parsedReceived - total) : 0;
                    setReceiptData({
                      receiptId,
                      tokenNumber: tokenResultTokens?.[0]?.tokenNumber || pendingTokenPayload?.tokenNumber || pendingAppointmentPayload?.tokenNumber,
                      masterBarcode: pendingAppointmentPayload?.bookingReference || pendingTokenPayload?.refNo || receiptId,
                      bookingReference: pendingAppointmentPayload?.bookingReference || pendingTokenPayload?.refNo,
                      refNo: pendingAppointmentPayload?.bookingReference || pendingTokenPayload?.refNo,
                      date: new Date(),
                      patientName: posPatientName.trim() || pendingAppointmentPayload?.patientName || pendingTokenPayload?.patientName || "Walk-in Patient",
                      patientPhone: posPatientPhone.trim() || pendingAppointmentPayload?.patientPhone || pendingTokenPayload?.patientPhone,
                      patientAge: posPatientAge || pendingAppointmentPayload?.patientAge || pendingTokenPayload?.age || pendingTokenPayload?.patientAge || pendingTokenPayload?.ageFallback,
                      doctorName: pendingAppointmentPayload?.doctorName || pendingTokenPayload?.doctorName,
                      items: combinedItems,
                      subtotal: subtotal,
                      discount: discountAmount,
                      total: total,
                      paymentMethod: activePaymentMethod,
                      receivedAmount: amountPaid,
                      change: changeDue
                    });
                    setTokenReceiptData(tokenResultTokens);

                    // Sync COMPLETED status & change due to Customer Display + Physical Pole Display
                    hardwareService.updateCustomerDisplay({
                      storeName: hardwareService.getPoleDisplayConfig().storeName || "SL MediFlow",
                      cashier: user?.fullName || "Reception",
                      itemCount: combinedItems.reduce((sum, item) => sum + (Number(item.qty) || 1), 0),
                      subtotalLkr: subtotal,
                      discountLkr: discountAmount,
                      totalLkr: total,
                      amountPaidLkr: amountPaid,
                      changeDueLkr: changeDue,
                      paymentMethod: activePaymentMethod,
                      cart: [],
                      status: "COMPLETED",
                    });

                    // Mark prescription DISPENSED if one was active
                    if (activePrescriptionId) {
                      await apiFetch(`${process.env.NEXT_PUBLIC_API_URL}/prescriptions/${activePrescriptionId}/status`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "DISPENSED" }),
                      }).catch((e) => console.error("Failed to dispense Rx:", e));
                      notifyRxStatus(activePrescriptionId, "DISPENSED");
                      setActivePrescriptionId(null);
                    }
                    setCart([]);
                    setActivePatientId(null);
                    setActiveVisitId(null);
                    setPendingTokenPayload(null);
                    setPendingAppointmentPayload(null);
                    toast.success("Payment completed successfully!");

                    // Hardware Integration: Trigger cash drawer to open on payment completion
                    openCashDrawer().catch((err) => {
                      console.warn("[POS] Cash drawer trigger error:", err);
                    });

                    // Auto-print integration based on cashier hardware preferences
                    if (typeof window !== "undefined") {
                      const autoToken = localStorage.getItem("auto_print_token") === "true";
                      const autoBill = localStorage.getItem("auto_print_bill") === "true";

                      if (autoToken && tokenResultTokens && tokenResultTokens.length > 0) {
                        setTimeout(() => {
                          handlePrintToken();
                        }, 400);
                      }

                      if (autoBill && combinedItems && combinedItems.length > 0) {
                        setTimeout(() => {
                          handlePrintBill();
                        }, autoToken && tokenResultTokens && tokenResultTokens.length > 0 ? 1000 : 400);
                      }
                    }

                    // Notice we do NOT call handleCloseCheckout() here because we want to show the success screen

                  } catch (e) {
                    console.error(e);
                    toast.error("Failed to connect to server");
                  } finally {
                    setIsProcessing(false);
                  }
                }}
              >
                Complete Payment
              </Button>
            </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Hidden print templates for 80mm Thermal Token, 80mm Thermal Bill, and Combined 80mm Both */}
      <TokenThermalReceipt
        ref={tokenPrintRef}
        tokens={tokenReceiptData}
        masterBarcode={receiptData?.masterBarcode || receiptData?.bookingReference || receiptData?.refNo}
      />
      <DotMatrixBillReceipt
        ref={billPrintRef}
        receiptData={receiptData}
        cashierName={user?.fullName || "Unknown"}
      />
      <HardwareSettingsModal
        open={isHardwareModalOpen}
        onOpenChange={setIsHardwareModalOpen}
      />

      <MergedReceiptTemplate
        ref={bothPrintRef}
        tokens={tokenReceiptData}
        receiptData={receiptData}
        cashierName={user?.fullName || "Unknown"}
      />

      <CashoutModal
        isOpen={isCashoutOpen}
        onClose={() => setIsCashoutOpen(false)}
      />

      <POSAddServicesModal
        isOpen={addServiceModalType !== null}
        onClose={() => setAddServiceModalType(null)}
        type={addServiceModalType}
        onSelect={handleAddServiceToCart}
        alreadyAddedIds={new Set(cart.map((i) => i.id))}
      />
    </div>
  );
}
