"use client";

import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  FlaskConical,
  Activity,
  Check,
  Plus,
  Stethoscope,
  Building2,
  DollarSign
} from "lucide-react";
import { useLabCatalog, useExtraServices } from "@/hooks/useMasterData";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface SelectedServiceItem {
  id: string;
  name: string;
  price: number;
  department: "LAB" | "EXTRA_SERVICE";
  code?: string;
  category?: string;
  roomNumber?: string;
}

interface POSAddServicesModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: "LAB" | "EXTRA_SERVICE" | null;
  onSelect: (item: SelectedServiceItem) => void;
  alreadyAddedIds: Set<string>;
}

export default function POSAddServicesModal({
  isOpen,
  onClose,
  type,
  onSelect,
  alreadyAddedIds
}: POSAddServicesModalProps) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const { data: rawLabCatalog = [], isLoading: isLabLoading } = useLabCatalog();
  const { data: rawExtraServices = [], isLoading: isServicesLoading } = useExtraServices();

  const isLab = type === "LAB";

  // Filtered catalog list
  const catalogList = useMemo(() => {
    if (isLab) {
      return (rawLabCatalog || []).map((t: any) => ({
        id: t.id,
        name: t.name,
        code: t.code,
        price: Number(t.price) || 0,
        category: t.category || "General Lab",
        department: "LAB" as const,
        roomNumber: t.room?.roomNumber || "LAB-A",
        isOutsideTest: t.isOutsideTest,
        outsourcedCenter: t.outsourcedCenter
      }));
    } else {
      return (rawExtraServices || []).map((s: any) => ({
        id: s.id,
        name: s.title || s.name,
        code: s.code || "SVC",
        price: Number(s.price) || 0,
        category: s.category || "General Service",
        department: "EXTRA_SERVICE" as const,
        roomNumber: s.room?.roomNumber || "EXT-01",
        isOutsideTest: false,
        outsourcedCenter: null
      }));
    }
  }, [isLab, rawLabCatalog, rawExtraServices]);

  // Extract categories for filter pills
  const categories = useMemo(() => {
    const set = new Set<string>();
    catalogList.forEach(item => {
      if (item.category) set.add(item.category);
    });
    return ["ALL", ...Array.from(set)];
  }, [catalogList]);

  // Filter by search query and category
  const filteredItems = useMemo(() => {
    return catalogList.filter(item => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesCode = item.code?.toLowerCase().includes(q);
        const matchesCat = item.category?.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesCat) return false;
      }
      return true;
    });
  }, [catalogList, selectedCategory, search]);

  const handleAddItem = (item: any) => {
    onSelect({
      id: item.id,
      name: item.name,
      price: item.price,
      department: item.department,
      code: item.code,
      category: item.category,
      roomNumber: item.roomNumber
    });
    toast.success(`Added ${item.name} (LKR ${item.price.toLocaleString()}) to checkout`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl bg-card border-border/80 shadow-2xl p-0 overflow-hidden" data-testid="pos-add-service-modal">
        {/* Header */}
        <div className="p-5 border-b bg-muted/20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn(
              "p-2.5 rounded-xl border",
              isLab
                ? "bg-blue-500/10 text-blue-600 border-blue-500/20"
                : "bg-purple-500/10 text-purple-600 border-purple-500/20"
            )}>
              {isLab ? <FlaskConical className="w-5 h-5" /> : <Activity className="w-5 h-5" />}
            </div>
            <div>
              <DialogTitle className="text-lg font-black tracking-tight text-foreground">
                {isLab ? "Add Laboratory Tests to Checkout" : "Add Extra Services to Checkout"}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isLab
                  ? "Select diagnostic tests to attach to this patient encounter and generate workstation lab tokens."
                  : "Select extra hospital treatments/services to bill and generate room workstation tokens."}
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={cn(
              "font-bold text-xs uppercase",
              isLab ? "text-blue-600 border-blue-500/30 bg-blue-500/10" : "text-purple-600 border-purple-500/30 bg-purple-500/10"
            )}
          >
            {isLab ? "Diagnostics" : "Clinical Services"}
          </Badge>
        </div>

        {/* Filter Controls */}
        <div className="p-4 border-b bg-muted/10 space-y-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder={isLab ? "Search lab tests by name or test code (e.g. FBC, Lipid, Urine)..." : "Search extra services (e.g. ECG, Nebulization, Dressing)..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
              data-testid="pos-service-search-input"
              autoFocus
            />
          </div>

          {/* Category Filter Pills */}
          {categories.length > 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap transition-colors",
                    selectedCategory === cat
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Catalog Items Grid */}
        <div className="p-4 max-h-[50vh] overflow-y-auto">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              {isLab ? (
                <FlaskConical className="w-8 h-8 mx-auto mb-2 opacity-30 text-blue-500" />
              ) : (
                <Activity className="w-8 h-8 mx-auto mb-2 opacity-30 text-purple-500" />
              )}
              <p className="font-semibold text-foreground text-sm">No items found</p>
              <p className="text-xs mt-0.5">Try searching for a different test name or service code.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredItems.map((item) => {
                const isAlreadyAdded = alreadyAddedIds.has(item.id);

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "p-3 rounded-xl border flex items-center justify-between gap-3 transition-all",
                      isAlreadyAdded
                        ? "bg-muted/40 border-primary/30"
                        : "bg-card hover:bg-muted/20 hover:border-border/80"
                    )}
                    data-testid={`catalog-item-${item.id}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-foreground truncate block">
                          {item.name}
                        </span>
                        {item.code && (
                          <span className="font-mono text-[10px] text-muted-foreground px-1 py-0.2 rounded bg-muted">
                            {item.code}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                        <span>{item.category}</span>
                        {item.roomNumber && (
                          <span className="text-[10px] font-mono text-cyan-600 bg-cyan-500/10 px-1.5 py-0.2 rounded border border-cyan-500/20">
                            Room {item.roomNumber}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <span className="text-xs font-black text-foreground block">
                          LKR {item.price.toLocaleString()}
                        </span>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={isAlreadyAdded}
                        onClick={() => handleAddItem(item)}
                        data-testid={`btn-add-item-${item.id}`}
                        className={cn(
                          "h-8 px-2.5 text-xs font-bold gap-1 shadow-xs",
                          isAlreadyAdded
                            ? "bg-muted text-muted-foreground"
                            : isLab
                            ? "bg-blue-600 hover:bg-blue-700 text-white"
                            : "bg-purple-600 hover:bg-purple-700 text-white"
                        )}
                      >
                        {isAlreadyAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t bg-muted/20 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Added items will appear directly in POS encounter for payment and token printing.
          </span>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={onClose}
            className="font-bold text-xs h-8 px-4"
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

