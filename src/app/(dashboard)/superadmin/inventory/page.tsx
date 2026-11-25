"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Search, AlertTriangle, PlusCircle, PackageSearch, PackagePlus, MoreHorizontal, Edit, Trash2, FlaskConical } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/components/providers/AuthProvider";
import { AdvancedFilter } from "@/components/ui/advanced-filter";

interface InventoryItem {
  id: string;
  name: string;
  genericName?: string;
  barcode: string;
  category: string;
  itemType: string;
  form?: string;
  strength?: string;
  stock: number;
  reorderLevel: number;
  unit: string;
  packSize?: number;
  unitPrice: number;
  expiryDate: string;
  status: string;
}

const formatStockUnit = (count: number, unit?: string) => {
  const u = (unit || "unit").trim();
  if (count === 1) return u;
  if (u.toLowerCase().endsWith("s")) return u;
  return `${u}s`;
};

export default function SuperAdminInventoryPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 500);
    return () => clearTimeout(handler);
  }, [search]);
  const { token } = useAuth();
  
  // Restock form state
  const [isRestockOpen, setIsRestockOpen] = useState(false);
  const [selectedMed, setSelectedMed] = useState<InventoryItem | null>(null);
  const [batchNo, setBatchNo] = useState("");
  const [qty, setQty] = useState("100");
  const [price, setPrice] = useState("10.00");
  const [expiry, setExpiry] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit item form state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Global Error & Conflict state
  const [errorDialog, setErrorDialog] = useState<{ open: boolean; message: string; itemId?: string; isConflict?: boolean }>({ open: false, message: "" });

  // New item form state
  const [isAddDrugOpen, setIsAddDrugOpen] = useState(false);
  const [newDrug, setNewDrug] = useState({
    name: "",
    barcode: "",
    genericName: "",
    category: "",
    itemType: "MEDICINE",
    form: "Tablet",
    strength: "",
    unit: "Tablet",
    packSize: "1",
    reorderLevel: "100",
    baseStock: "",
    basePrice: "",
    expiryDate: ""
  });
  const [addingDrug, setAddingDrug] = useState(false);

  // New non-medical item form state
  const [isAddNonMedOpen, setIsAddNonMedOpen] = useState(false);
  const [newNonMedItem, setNewNonMedItem] = useState({
    name: "",
    barcode: "",
    category: "",
    itemType: "CONSUMABLE",
    unit: "pcs",
    reorderLevel: "50",
    baseStock: "",
    basePrice: "",
    expiryDate: ""
  });
  const [addingNonMed, setAddingNonMed] = useState(false);

  // Generate a random 10-digit barcode automatically when opening the modal
  const openAddDrugModal = () => {
    const randomBarcode = Math.floor(1000000000 + Math.random() * 9000000000).toString();
    setNewDrug(prev => ({ ...prev, barcode: randomBarcode, itemType: "MEDICINE" }));
    setIsAddDrugOpen(true);
  };

  const openAddNonMedModal = () => {
    // Exactly 10-digit numeric barcode
    const randomBarcode = Math.floor(1000000000 + Math.random() * 9000000000).toString();
    setNewNonMedItem(prev => ({ ...prev, barcode: randomBarcode }));
    setIsAddNonMedOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditingItem(item);
    setIsEditOpen(true);
  };

  const handleEditSave = async () => {
    if (!editingItem) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines/${editingItem.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: editingItem.name,
          category: editingItem.category,
          form: editingItem.form,
          strength: editingItem.strength || undefined,
          unit: editingItem.unit,
          packSize: editingItem.packSize ? Number(editingItem.packSize) : undefined,
          reorderLevel: editingItem.reorderLevel,
          barcode: editingItem.barcode,
          retailPrice: editingItem.unitPrice !== undefined ? Number(editingItem.unitPrice) : undefined
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Item updated successfully");
        fetchMedicines();
        setIsEditOpen(false);
      } else {
        setErrorDialog({ open: true, message: data?.error || data?.message || "Failed to update item", isConflict: data?.code === 'ALREADY_EXISTS', itemId: data?.itemId });
      }
    } catch (e: any) {
      console.error(e);
      setErrorDialog({ open: true, message: e?.message || "Network error during update" });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleArchive = async (id: string) => {
    if (!confirm("Are you sure you want to archive this item?")) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines/${id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Item archived successfully");
        fetchMedicines();
      } else {
        toast.error(data.error || "Failed to archive item");
      }
    } catch (e: any) {
      toast.error("Network error");
    }
  };

  const fetchMedicines = () => {
    if (!token) return;
    setLoading(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines?page=${page}&search=${encodeURIComponent(debouncedSearch)}`, {
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache",
        Authorization: `Bearer ${token}`
      }
    })
      .then(async r => {
        if (!r.ok) {
          const text = await r.text();
          throw new Error(text || r.statusText);
        }
        return r.json();
      })
      .then(data => {
        const meds = data.data || data;
        const mappedItems = (Array.isArray(meds) ? meds : []).map((med: any) => {
          const stock = med.stockBatches?.reduce((sum: number, b: any) => sum + b.currentQuantity, 0) || 0;
          const status = stock === 0 ? "OUT_OF_STOCK" : stock <= med.reorderLevel ? "LOW_STOCK" : "IN_STOCK";
          const earliestExpiry = med.stockBatches?.length > 0 ? med.stockBatches[0].expiryDate : new Date().toISOString();
          const activeBatch = med.stockBatches?.find((b: any) => (b.currentQuantity ?? 0) > 0);
          const latestPrice = activeBatch ? activeBatch.unitPrice : (med.stockBatches?.length > 0 ? med.stockBatches[med.stockBatches.length - 1].unitPrice : (med.retailPrice || 0));
          
          return {
            id: med.id,
            name: med.name,
            genericName: med.genericName,
            barcode: med.barcode || 'N/A',
            category: med.category,
            itemType: med.itemType || 'MEDICINE',
            form: med.form || 'Tablet',
            strength: med.strength || '',
            stock,
            reorderLevel: med.reorderLevel,
            unit: med.unit || 'Tablet',
            packSize: med.packSize ?? 1,
            unitPrice: latestPrice || med.retailPrice || 0,
            expiryDate: earliestExpiry,
            status
          };
        });
        setItems(mappedItems);
        if (data.pagination) {
          setTotalPages(data.pagination.totalPages || 1);
        }
        setLoading(false);
      })
      .catch(e => {
        console.error("Failed to load inventory", e);
        setLoading(false);
        toast.error("Failed to load live inventory data");
      });
  };

  useEffect(() => {
    fetchMedicines();
  }, [token, page, debouncedSearch]);

  const openRestock = (item: InventoryItem) => {
    setSelectedMed(item);
    setBatchNo(`BATCH-${Date.now().toString().slice(-6)}`);
    setQty("100");
    setPrice(item.unitPrice ? item.unitPrice.toString() : "10.00");
    
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setExpiry(nextYear.toISOString().split('T')[0]);
    
    setIsRestockOpen(true);
  };

  const handleRestock = async () => {
    if (!selectedMed) return;
    
    const parsedQty = parseInt(qty);
    const parsedPrice = parseFloat(price);
    
    if (isNaN(parsedQty) || parsedQty <= 0) {
      toast.error("Please enter a valid quantity.");
      return;
    }
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      toast.error("Please enter a valid unit price.");
      return;
    }
    if (!batchNo) {
      toast.error("Batch number is required.");
      return;
    }

    setSaving(true);
    
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/stock`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          medicineId: selectedMed.id,
          batchNumber: batchNo,
          expiryDate: expiry || undefined,
          initialQuantity: parsedQty,
          unitPrice: parsedPrice
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        toast.success(`Successfully restocked ${selectedMed.name}`);
        fetchMedicines();
        setIsRestockOpen(false);
      } else {
        console.error("Restock failed:", data);
        setErrorDialog({ open: true, message: data?.error || data?.message || "Failed to process restock" });
      }
    } catch (e: any) {
      console.error(e);
      setErrorDialog({ open: true, message: e?.message || "Network error during restock" });
    } finally {
      setSaving(false);
    }
  };

  const handleAddDrug = async () => {
    const isMedical = newDrug.itemType === "MEDICINE";
    if (!newDrug.name || !newDrug.category || !newDrug.unit || (isMedical && !newDrug.form)) {
      toast.error("Please fill all required fields.");
      return;
    }
    
    const parsedReorder = parseInt(newDrug.reorderLevel);
    if (isNaN(parsedReorder) || parsedReorder < 0) {
      toast.error("Please enter a valid reorder level.");
      return;
    }

    setAddingDrug(true);
    
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newDrug.name,
          barcode: newDrug.barcode || undefined,
          genericName: isMedical ? newDrug.genericName : undefined,
          category: newDrug.category,
          itemType: newDrug.itemType,
          form: isMedical ? newDrug.form : undefined,
          strength: isMedical ? (newDrug.strength || undefined) : undefined,
          unit: newDrug.unit,
          packSize: newDrug.packSize ? parseInt(newDrug.packSize) : 1,
          reorderLevel: parsedReorder,
          baseStock: newDrug.baseStock ? parseInt(newDrug.baseStock) : undefined,
          basePrice: newDrug.basePrice ? parseFloat(newDrug.basePrice) : undefined,
          expiryDate: newDrug.expiryDate || undefined
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        toast.success(`Successfully added item master: ${newDrug.name}`);
        fetchMedicines();
        setIsAddDrugOpen(false);
        setNewDrug({ name: "", barcode: "", genericName: "", category: "", itemType: "MEDICINE", form: "", strength: "", unit: "", packSize: "1", reorderLevel: "100", baseStock: "", basePrice: "", expiryDate: "" });
      } else {
        console.error("Add item failed:", data);
        setErrorDialog({ open: true, message: data?.error || data?.message || "Failed to add new item master", isConflict: data?.code === 'ALREADY_EXISTS', itemId: data?.itemId });
      }
    } catch (e: any) {
      console.error(e);
      setErrorDialog({ open: true, message: e?.message || "Network error during add item" });
    } finally {
      setAddingDrug(false);
    }
  };

  const handleAddNonMed = async () => {
    if (!newNonMedItem.name || !newNonMedItem.category || !newNonMedItem.unit) {
      toast.error("Please fill all required fields.");
      return;
    }
    
    const parsedReorder = parseInt(newNonMedItem.reorderLevel);
    if (isNaN(parsedReorder) || parsedReorder < 0) {
      toast.error("Please enter a valid reorder level.");
      return;
    }

    setAddingNonMed(true);
    
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newNonMedItem.name,
          barcode: newNonMedItem.barcode || undefined,
          category: newNonMedItem.category,
          itemType: newNonMedItem.itemType,
          unit: newNonMedItem.unit,
          reorderLevel: parsedReorder,
          baseStock: newNonMedItem.baseStock ? parseInt(newNonMedItem.baseStock) : undefined,
          basePrice: newNonMedItem.basePrice ? parseFloat(newNonMedItem.basePrice) : undefined,
          expiryDate: newNonMedItem.expiryDate || undefined
        })
      });
      
      const data = await res.json();
      if (res.ok) {
        toast.success(`Successfully added item: ${newNonMedItem.name}`);
        fetchMedicines();
        setIsAddNonMedOpen(false);
        setNewNonMedItem({ name: "", barcode: "", category: "", itemType: "CONSUMABLE", unit: "pcs", reorderLevel: "50", baseStock: "", basePrice: "", expiryDate: "" });
      } else {
        console.error("Add item failed:", data);
        setErrorDialog({ open: true, message: data?.error || data?.message || "Failed to add non-medical item", isConflict: data?.code === 'ALREADY_EXISTS', itemId: data?.itemId });
      }
    } catch (e: any) {
      console.error(e);
      setErrorDialog({ open: true, message: e?.message || "Network error during add item" });
    } finally {
      setAddingNonMed(false);
    }
  };

  const lowStockItems = items.filter(i => i.status === "LOW_STOCK" || i.status === "OUT_OF_STOCK");
  
  const uniqueCategories = Array.from(new Set(items.map(i => i.category))).filter(Boolean);

  const filteredItems = items.filter(item => {
    const matchesCategory = filterCategory === "ALL" || item.category === filterCategory;
    const matchesStatus = filterStatus === "ALL" || item.status === filterStatus;
    // Server-side handles text search, but we can double filter just in case
    return matchesCategory && matchesStatus;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <datalist id="category-list">
        {uniqueCategories.map((cat, idx) => (
          <option key={idx} value={cat} />
        ))}
      </datalist>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-[#3A3435] dark:text-gray-100 flex items-center gap-2">
            <PackageSearch className="w-8 h-8 text-primary" />
            Central Inventory Engine
          </h2>
          <p className="text-muted-foreground mt-1">Super Admin oversight for all hospital medical stock levels and analytics.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={openAddNonMedModal} variant="outline" className="shadow-sm">
            <PlusCircle className="w-4 h-4 mr-2" /> Add Non-Medical Item
          </Button>
          <Button onClick={openAddDrugModal} className="bg-primary hover:bg-primary/90 text-white shadow-md">
            <PlusCircle className="w-4 h-4 mr-2" /> Add Medical Drug
          </Button>
        </div>
      </div>

      {lowStockItems.length > 0 && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 flex items-start gap-4 shadow-sm">
          <div className="p-2 bg-red-100 rounded-lg shrink-0">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <p className="font-bold text-red-900">Critical Stock Alert</p>
            <p className="text-sm text-red-700 mt-1">
              {lowStockItems.length} medications have fallen below their required reorder thresholds. Immediate restocking is advised to prevent fulfillment delays.
            </p>
          </div>
        </div>
      )}

      <Card className="shadow-sm border-t-4 border-t-primary">
        <CardHeader className="pb-4 bg-muted/20 border-b">
          <CardTitle>Global Drug Inventory</CardTitle>
          <CardDescription>Live sync from Pharmacy and Front Desk operations.</CardDescription>
        </CardHeader>
        
        <div className="px-6 py-4 border-b">
          <AdvancedFilter
            searchQuery={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by name, category, or barcode..."
            onClearFilters={() => {
              setSearch("");
              setFilterCategory("ALL");
              setFilterStatus("ALL");
            }}
            onFilterChange={(key, val) => {
              if (key === "category") setFilterCategory(val);
              if (key === "status") setFilterStatus(val);
            }}
            filters={[
              {
                key: "category",
                label: "Category",
                value: filterCategory,
                options: uniqueCategories.map(c => ({ value: c, label: c }))
              },
              {
                key: "status",
                label: "Status",
                value: filterStatus,
                options: [
                  { value: "IN_STOCK", label: "In Stock" },
                  { value: "LOW_STOCK", label: "Low Stock" },
                  { value: "OUT_OF_STOCK", label: "Out of Stock" }
                ]
              }
            ]}
          />
        </div>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-24 flex justify-center flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
              <p className="text-muted-foreground animate-pulse">Syncing Global Inventory Engine...</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="pl-6">Barcode</TableHead>
                    <TableHead>Item Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Live Stock</TableHead>
                    <TableHead className="text-right">Reorder Level</TableHead>
                    <TableHead className="text-right">Current Price</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right pr-6">Management</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.id} className={item.status !== "IN_STOCK" ? "bg-red-500/5 hover:bg-red-500/10" : "hover:bg-muted/30"}>
                      <TableCell className="pl-6 font-mono text-xs text-muted-foreground">{item.barcode}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <p className="font-medium text-foreground">{item.name}</p>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.strength && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-mono bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20">
                                {item.strength}
                              </Badge>
                            )}
                            {item.form && (
                              <span className="text-[11px] text-muted-foreground font-medium">
                                {item.form}
                              </span>
                            )}
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 tracking-wide text-muted-foreground">
                              {item.itemType === 'MEDICINE' ? 'Drug' : item.itemType === 'CONSUMABLE' ? 'Consumable' : 'Equipment'}
                            </Badge>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{item.category}</TableCell>
                      <TableCell className={`text-right font-bold ${item.status !== "IN_STOCK" ? "text-red-600" : "text-green-600"}`}>
                        <div>{item.stock} {formatStockUnit(item.stock, item.unit)}</div>
                        {item.packSize && item.packSize > 1 ? (
                          <span className="text-[10px] font-normal text-muted-foreground block">
                            ({item.packSize}{item.unit === "Bottle" ? "ml" : item.unit === "Tube" ? "g" : " doses"}/unit)
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">{item.reorderLevel}</TableCell>
                      <TableCell className="text-right font-medium">
                        <div>LKR {item.unitPrice.toFixed(2)}{(["Syrup", "Suspension", "Liquid"].includes(item.form || "") || item.unit === "Bottle") && item.packSize && item.packSize > 1 ? " / btl" : ""}</div>
                        {(["Syrup", "Suspension", "Liquid"].includes(item.form || "") || item.unit === "Bottle") && item.packSize && item.packSize > 1 ? (
                          <span className="text-[10px] text-primary font-mono font-semibold block">
                            (LKR {(item.unitPrice / item.packSize).toFixed(2)} / ml)
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge 
                          variant={item.status === "IN_STOCK" ? "default" : item.status === "OUT_OF_STOCK" ? "destructive" : "secondary"}
                          className={item.status === "LOW_STOCK" ? "bg-amber-500/20 text-amber-700 hover:bg-amber-500/30" : ""}
                        >
                          {item.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-6 flex justify-end gap-2 items-center">
                        <Button size="sm" variant="outline" onClick={() => openRestock(item)} className="gap-2">
                          <PackagePlus className="w-4 h-4" /> Receive Batch
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground h-8 w-8 p-0">
                            <MoreHorizontal className="h-4 w-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEdit(item)}>
                              <Edit className="w-4 h-4 mr-2" /> Edit Details
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleArchive(item.id)} className="text-red-600 focus:bg-red-50 focus:text-red-700">
                              <Trash2 className="w-4 h-4 mr-2" /> Archive Item
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                  {items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="h-48 text-center text-muted-foreground">
                        No medications found matching your search.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
        {!loading && totalPages > 1 && (
          <div className="p-4 border-t flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Previous
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog open={isRestockOpen} onOpenChange={setIsRestockOpen}>
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="w-5 h-5 text-primary" />
              Receive New Batch
            </DialogTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Add new stock for <span className="font-semibold text-foreground">{selectedMed?.name}</span>. This will immediately reflect across all departments.
            </p>
          </DialogHeader>
          <div className="grid gap-5 py-4">
            <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 p-3 rounded-lg text-xs flex items-start gap-2">
              <span className="font-bold shrink-0">Forward-Only Stock:</span>
              <span>Stock price revisions spawn a new batch from remaining stock. Historical sales and dispenses remain tied to their original batch price.</span>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="batch">Supplier Batch ID</Label>
              <Input id="batch" value={batchNo} onChange={e => setBatchNo(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="qty">Quantity Received</Label>
                <Input id="qty" type="number" value={qty} onChange={e => setQty(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="price">Unit Price (LKR)</Label>
                <Input id="price" type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="expiry">Batch Expiry Date (Optional)</Label>
              <Input id="expiry" type="date" value={expiry} onChange={e => setExpiry(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsRestockOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleRestock} isLoading={saving} className="bg-primary hover:bg-primary/90">
              Confirm Stock Arrival
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddDrugOpen} onOpenChange={setIsAddDrugOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-primary" />
              Add Medical Drug
            </DialogTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Create a new medical drug master record.
            </p>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="drugName">Drug Name (Brand)*</Label>
                <Input id="drugName" placeholder="e.g. Panadol 500mg" value={newDrug.name} onChange={e => setNewDrug({...newDrug, name: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="genericName">Generic Name</Label>
                <Input id="genericName" placeholder="e.g. Paracetamol" value={newDrug.genericName} onChange={e => setNewDrug({...newDrug, genericName: e.target.value})} />
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="category">Category*</Label>
                <Input list="category-list" id="category" placeholder="e.g. Analgesic" value={newDrug.category} onChange={e => setNewDrug({...newDrug, category: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="barcode">Barcode (Optional)</Label>
                <Input id="barcode" placeholder="Scan or type..." value={newDrug.barcode} onChange={e => setNewDrug({...newDrug, barcode: e.target.value})} />
              </div>
            </div>
            
            <div className="grid grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="form">Dosage Form*</Label>
                <select
                  id="form"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={newDrug.form}
                  onChange={e => {
                    const sel = e.target.value;
                    let defUnit = "Tablet";
                    let defPackSize = "1";
                    if (sel === "Tablet") { defUnit = "Tablet"; defPackSize = "1"; }
                    else if (sel === "Capsule") { defUnit = "Capsule"; defPackSize = "1"; }
                    else if (["Syrup", "Suspension", "Liquid"].includes(sel)) { defUnit = "Bottle"; defPackSize = "60"; }
                    else if (["Eye Drop", "Nasal Drop"].includes(sel)) { defUnit = "Bottle"; defPackSize = "10"; }
                    else if (["Cream", "Gel", "Ointment", "Topical"].includes(sel)) { defUnit = "Tube"; defPackSize = "30"; }
                    else if (sel === "Strip") { defUnit = "Strip"; defPackSize = "10"; }
                    else if (sel === "Injection") { defUnit = "Vial"; defPackSize = "1"; }
                    else { defUnit = "Piece"; defPackSize = "1"; }
                    setNewDrug(prev => ({ ...prev, form: sel, unit: defUnit, packSize: defPackSize }));
                  }}
                >
                  <option value="Tablet">Tablet</option>
                  <option value="Capsule">Capsule</option>
                  <option value="Syrup">Syrup</option>
                  <option value="Suspension">Suspension</option>
                  <option value="Cream">Cream</option>
                  <option value="Ointment">Ointment</option>
                  <option value="Gel">Gel</option>
                  <option value="Eye Drop">Eye Drop</option>
                  <option value="Nasal Drop">Nasal Drop</option>
                  <option value="Injection">Injection</option>
                  <option value="Inhaler">Inhaler</option>
                  <option value="Strip">Strip</option>
                  <option value="Topical">Topical</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="strength">Dosage Strength</Label>
                <Input id="strength" placeholder="e.g. 500 mg, 20 mg, 15g" value={newDrug.strength} onChange={e => setNewDrug({...newDrug, strength: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="unit">Packaging / Stock Unit*</Label>
                <select
                  id="unit"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={newDrug.unit}
                  onChange={e => setNewDrug({...newDrug, unit: e.target.value})}
                >
                  <option value="Tablet">Tablet</option>
                  <option value="Capsule">Capsule</option>
                  <option value="Bottle">Bottle</option>
                  <option value="Tube">Tube</option>
                  <option value="Strip">Strip</option>
                  <option value="Vial">Vial</option>
                  <option value="Ampoule">Ampoule</option>
                  <option value="Piece">Piece</option>
                  <option value="Box">Box</option>
                </select>
              </div>
            </div>
            
            {(() => {
              const isSyrup = ["Syrup", "Suspension", "Liquid"].includes(newDrug.form) || newDrug.unit === "Bottle";
              const parsedPack = parseFloat(newDrug.packSize) || 0;
              const parsedPrice = parseFloat(newDrug.basePrice) || 0;
              const perMlPrice = parsedPack > 0 && parsedPrice > 0 ? (parsedPrice / parsedPack).toFixed(2) : null;

              return (
                <>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="reorderLevel">Reorder Level*</Label>
                      <Input id="reorderLevel" type="number" value={newDrug.reorderLevel} onChange={e => setNewDrug({...newDrug, reorderLevel: e.target.value})} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="packSize">
                        {isSyrup ? "Bottle Volume (ml)*" : "Pack Size*"}
                        <span className="ml-1 text-xs text-muted-foreground">
                          {isSyrup ? "(ml per bottle)" : newDrug.unit === "Tablet" || newDrug.unit === "Capsule" ? "(tabs/pack)" : newDrug.unit === "Bottle" ? "(ml/bottle)" : newDrug.unit === "Tube" ? "(g/tube)" : newDrug.unit === "Strip" ? "(tabs/strip)" : "(units)"}
                        </span>
                      </Label>
                      <Input id="packSize" type="number" min="1" placeholder={isSyrup ? "e.g. 100" : "1"} value={newDrug.packSize} onChange={e => setNewDrug({...newDrug, packSize: e.target.value})} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="baseStock" className="text-muted-foreground">
                        {isSyrup ? "Opening Stock (Bottles)" : "Opening Stock"}
                      </Label>
                      <Input id="baseStock" type="number" placeholder="Optional" value={newDrug.baseStock} onChange={e => setNewDrug({...newDrug, baseStock: e.target.value})} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="basePrice" className="text-muted-foreground">
                        {isSyrup ? "Bottle Retail Price (Rs)*" : "Unit Price (Rs)"}
                      </Label>
                      <Input id="basePrice" type="number" placeholder={isSyrup ? "e.g. 200" : "Optional"} value={newDrug.basePrice} onChange={e => setNewDrug({...newDrug, basePrice: e.target.value})} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="baseExpiry" className="text-muted-foreground">Opening Stock Expiry</Label>
                      <Input id="baseExpiry" type="date" value={newDrug.expiryDate} onChange={e => setNewDrug({...newDrug, expiryDate: e.target.value})} />
                    </div>
                  </div>
                  {isSyrup && (
                    <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-xs space-y-1">
                      <div className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                        <FlaskConical className="w-4 h-4" />
                        Syrup / Liquid Proportional Per-ml Pricing
                      </div>
                      <p className="text-muted-foreground">
                        Bottle Price: <strong>Rs. {parsedPrice > 0 ? parsedPrice.toFixed(2) : "200.00"}</strong> ÷ Volume: <strong>{parsedPack > 0 ? parsedPack : 100} ml</strong> = 
                        <span className="text-primary font-bold font-mono ml-1.5 text-sm">
                          Rs. {perMlPrice || (parsedPrice > 0 ? (parsedPrice / 100).toFixed(2) : "2.00")} / ml
                        </span>
                      </p>
                      <p className="text-[11px] text-muted-foreground/90 italic">
                        Patients are billed strictly per milliliter prescribed (e.g. 60 ml × Rs. {perMlPrice || "2.00"}/ml = <strong>Rs. {((parsedPrice > 0 && parsedPack > 0 ? parsedPrice / parsedPack : 2) * 60).toFixed(2)}</strong>, not a whole bottle).
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsAddDrugOpen(false)} disabled={addingDrug}>Cancel</Button>
            <Button onClick={handleAddDrug} isLoading={addingDrug} className="bg-primary hover:bg-primary/90">
              Create Medical Drug
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddNonMedOpen} onOpenChange={setIsAddNonMedOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="w-5 h-5 text-primary" />
              Add Non-Medical Item
            </DialogTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Create a new consumable or equipment record (10-digit barcode auto-generated).
            </p>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>Item Type</Label>
              <div className="flex gap-2">
                <Button 
                  variant={newNonMedItem.itemType === "CONSUMABLE" ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setNewNonMedItem({...newNonMedItem, itemType: "CONSUMABLE"})}
                >📦 Consumable</Button>
                <Button 
                  variant={newNonMedItem.itemType === "EQUIPMENT" ? "default" : "outline"} 
                  size="sm" 
                  onClick={() => setNewNonMedItem({...newNonMedItem, itemType: "EQUIPMENT"})}
                >🔧 Equipment</Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nonMedName">Item Name*</Label>
                <Input id="nonMedName" placeholder="e.g. Surgical Gloves Box" value={newNonMedItem.name} onChange={e => setNewNonMedItem({...newNonMedItem, name: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="nonMedBarcode">Barcode (10-Digit)</Label>
                <Input id="nonMedBarcode" value={newNonMedItem.barcode} onChange={e => setNewNonMedItem({...newNonMedItem, barcode: e.target.value})} />
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nonMedCategory">Category*</Label>
                <Input list="category-list" id="nonMedCategory" placeholder="e.g. PPE" value={newNonMedItem.category} onChange={e => setNewNonMedItem({...newNonMedItem, category: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="nonMedUnit">Unit*</Label>
                <Input id="nonMedUnit" placeholder="e.g. pcs, boxes" value={newNonMedItem.unit} onChange={e => setNewNonMedItem({...newNonMedItem, unit: e.target.value})} />
              </div>
            </div>
            
            <div className="grid grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nonMedReorder">Reorder Level*</Label>
                <Input id="nonMedReorder" type="number" value={newNonMedItem.reorderLevel} onChange={e => setNewNonMedItem({...newNonMedItem, reorderLevel: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="nonMedBaseStock" className="text-muted-foreground">Opening Stock</Label>
                <Input id="nonMedBaseStock" type="number" placeholder="Optional" value={newNonMedItem.baseStock} onChange={e => setNewNonMedItem({...newNonMedItem, baseStock: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="nonMedBasePrice" className="text-muted-foreground">Unit Price (Rs)</Label>
                <Input id="nonMedBasePrice" type="number" placeholder="Optional" value={newNonMedItem.basePrice} onChange={e => setNewNonMedItem({...newNonMedItem, basePrice: e.target.value})} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="nonMedBaseExpiry" className="text-muted-foreground">Opening Stock Expiry</Label>
                <Input id="nonMedBaseExpiry" type="date" value={newNonMedItem.expiryDate} onChange={e => setNewNonMedItem({...newNonMedItem, expiryDate: e.target.value})} />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsAddNonMedOpen(false)} disabled={addingNonMed}>Cancel</Button>
            <Button onClick={handleAddNonMed} isLoading={addingNonMed} className="bg-primary hover:bg-primary/90">
              Create Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit className="w-5 h-5 text-primary" />
              Edit Item Details
            </DialogTitle>
          </DialogHeader>
          {editingItem && (
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label>Item Name</Label>
                <Input value={editingItem.name} onChange={e => setEditingItem({...editingItem, name: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label>Barcode</Label>
                <Input value={editingItem.barcode} onChange={e => setEditingItem({...editingItem, barcode: e.target.value})} />
              </div>
              <div className="grid gap-2">
                <Label>Category</Label>
                <Input list="category-list" value={editingItem.category} onChange={e => setEditingItem({...editingItem, category: e.target.value})} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-2">
                  <Label>Form</Label>
                  <Input value={editingItem.form || ""} onChange={e => setEditingItem({...editingItem, form: e.target.value})} />
                </div>
                <div className="grid gap-2">
                  <Label>Strength</Label>
                  <Input placeholder="e.g. 500 mg" value={editingItem.strength || ""} onChange={e => setEditingItem({...editingItem, strength: e.target.value})} />
                </div>
                <div className="grid gap-2">
                  <Label>Stock Unit</Label>
                  <Input placeholder="e.g. Tablet, Bottle" value={editingItem.unit} onChange={e => setEditingItem({...editingItem, unit: e.target.value})} />
                </div>
              </div>
              {(() => {
                const isSyrup = ["Syrup", "Suspension", "Liquid"].includes(editingItem.form || "") || editingItem.unit === "Bottle";
                return (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="grid gap-2">
                        <Label>
                          {isSyrup ? "Bottle Volume (ml)" : "Pack Size"}
                          <span className="ml-1 text-xs text-muted-foreground">
                            {isSyrup ? "(ml per bottle)" : "(dose units per stock unit)"}
                          </span>
                        </Label>
                        <Input 
                          type="number" 
                          min="1" 
                          placeholder={isSyrup ? "e.g. 100 for 100ml bottle" : "e.g. 60"} 
                          value={editingItem.packSize ?? 1} 
                          onChange={e => setEditingItem({...editingItem, packSize: parseInt(e.target.value) || 1})} 
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Reorder Level</Label>
                        <Input type="number" value={editingItem.reorderLevel} onChange={e => setEditingItem({...editingItem, reorderLevel: e.target.value})} />
                      </div>
                    </div>

                    <div className="grid gap-2">
                      <div className="flex items-center justify-between">
                        <Label>
                          {isSyrup ? "Bottle Retail Price (Rs.)" : "Retail Price (Rs.)"}
                          <span className="ml-1 text-xs text-muted-foreground">
                            {isSyrup ? "(Full bottle price)" : `(Per single ${editingItem.unit || 'unit'})`}
                          </span>
                        </Label>
                        {isSyrup && Number(editingItem.unitPrice || 0) > 0 && (
                          <Badge variant="outline" className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300">
                            Rs. {(Number(editingItem.unitPrice || 0) / (editingItem.packSize || 1)).toFixed(2)} / ml
                          </Badge>
                        )}
                      </div>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={editingItem.unitPrice ?? ""}
                        onChange={e => setEditingItem({...editingItem, unitPrice: parseFloat(e.target.value) || 0})}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Updating this price applies forward-only to active stock batches and preserves historical audit records.
                      </p>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)} disabled={savingEdit}>Cancel</Button>
            <Button onClick={handleEditSave} isLoading={savingEdit} className="bg-primary hover:bg-primary/90">
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Error & Conflict Custom Dialog */}
      <Dialog open={errorDialog.open} onOpenChange={(open) => setErrorDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              {errorDialog.isConflict ? "Item Already Exists" : "Action Failed"}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm text-foreground">
              {errorDialog.isConflict ? "This item is already registered in the inventory system. Would you like to restock it instead of creating a new duplicate?" : errorDialog.message}
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setErrorDialog(prev => ({ ...prev, open: false }))}>
              {errorDialog.isConflict ? "Cancel" : "Close"}
            </Button>
            {errorDialog.isConflict && errorDialog.itemId && (
              <Button 
                onClick={() => {
                  setErrorDialog(prev => ({ ...prev, open: false }));
                  setIsAddDrugOpen(false);
                  setIsAddNonMedOpen(false);
                  setIsEditOpen(false);
                  const matchedItem = items.find(i => i.id === errorDialog.itemId);
                  if (matchedItem) {
                    openRestock(matchedItem);
                  } else {
                    toast.error("Could not locate item data for restock. Please refresh.");
                  }
                }} 
                className="bg-primary hover:bg-primary/90"
              >
                Restock Item
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
