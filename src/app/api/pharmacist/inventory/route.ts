import { NextResponse } from "next/server";

export async function GET() {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/pharmacy/medicines`, {
      cache: "no-store"
    });
    const backendData = await res.json();
    const medList = backendData.data || backendData;
    
    const data = (Array.isArray(medList) ? medList : []).map((med: any) => {
      const stock = (med.stockBatches || []).reduce((acc: number, batch: any) => acc + batch.currentQuantity, 0);
      const reorderLevel = med.reorderLevel || 0;
      
      let status = "OUT_OF_STOCK";
      if (stock > reorderLevel) status = "IN_STOCK";
      else if (stock > 0) status = "LOW_STOCK";

      const activeBatch = (med.stockBatches || []).find((b: any) => (b.currentQuantity ?? 0) > 0);
      const displayBatch = activeBatch || (med.stockBatches && med.stockBatches.length > 0 ? med.stockBatches[0] : null);
      const unitPrice = displayBatch ? displayBatch.unitPrice : (med.retailPrice || 0);

      return {
        id: med.id,
        name: med.name,
        category: med.category || "General",
        stock,
        reorderLevel,
        unit: med.unit || "Unit",
        unitPrice,
        expiryDate: displayBatch?.expiryDate ? displayBatch.expiryDate.split("T")[0] : null,
        status
      };
    });

    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ success: false, data: [] }, { status: 500 });
  }
}
