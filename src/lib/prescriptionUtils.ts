// ─── Syrup / Liquid Pricing Types ────────────────────────────────────────────

export interface SyrupLineItem {
  /** Total volume to dispense in ml */
  volumeMl: number;
  /** Price per ml, e.g. 5.00 */
  pricePerMl: number;
  /** Proportional line total = volumeMl * pricePerMl */
  lineTotal: number;
  /** Human-readable quantity label, e.g. "25 ml" */
  qtyLabel: string;
  /** Human-readable unit price label, e.g. "LKR 5.00 / ml" */
  unitPriceLabel: string;
}

// ─────────────────────────────────────────────────────────────────────────────

export interface RxQuantityInput {
  dispenseQty?: number | null;
  quantity?: number | null;
  frequency?: string | null;
  duration?: string | null;
  dosageAmount?: string | number | null;
  timesPerDay?: string | number | null;
  tabletsPerTime?: string | number | null;
}

/**
 * Calculates the total dispense quantity for a prescribed medication based on
 * dosage frequency, dose per administration, and duration.
 *
 * Safety & Clinical Rules:
 * - If clinician specified an explicit quantity / dispenseQty (>= 1), honor it directly.
 * - STAT is an immediate, single one-time dose: quantity = dose per administration (not multiplied by days).
 * - EOD (Every other day) = alternate days schedule (Math.ceil(days / 2) * dose per admin).
 * - OD = 1x/day, BD = 2x/day, TDS = 3x/day, QDS/QID = 4x/day.
 */
export function calculateDispenseQuantity(item: RxQuantityInput): number {
  if (item.quantity != null && Number(item.quantity) >= 1) {
    return Math.ceil(Number(item.quantity));
  }
  if (item.dispenseQty != null && Number(item.dispenseQty) >= 1) {
    return Math.ceil(Number(item.dispenseQty));
  }

  // Parse dosage units per administration (e.g. 0.5 tablet, 1 tablet, 2 tablets)
  let unitsPerAdmin = 1;
  if (item.dosageAmount) {
    const parsed = parseFloat(String(item.dosageAmount));
    if (!isNaN(parsed) && parsed > 0) unitsPerAdmin = parsed;
  } else if (item.tabletsPerTime) {
    const parsed = parseFloat(String(item.tabletsPerTime));
    if (!isNaN(parsed) && parsed > 0) unitsPerAdmin = parsed;
  }

  const freq = String(item.frequency || "").trim().toUpperCase();

  // STAT is an immediate, single one-time dose. Duration does not multiply STAT.
  if (freq === "STAT" || freq.startsWith("STAT")) {
    return Math.max(1, Math.ceil(unitsPerAdmin));
  }

  // Parse duration in days
  const durStr = String(item.duration || "1").trim();
  const durMatch = durStr.match(/(\d+)/);
  let durMultiplier = 1;
  if (/month/i.test(durStr)) durMultiplier = 30;
  else if (/week/i.test(durStr)) durMultiplier = 7;
  const days = Math.max(1, (durMatch && durMatch[1] ? parseInt(durMatch[1], 10) : 1) * durMultiplier);

  // EOD (Every other day) - administered alternate days
  if (freq === "EOD" || freq.includes("EVERY OTHER DAY")) {
    const doses = Math.ceil(days / 2);
    return Math.max(1, Math.ceil(doses * unitsPerAdmin));
  }

  let timesPerDay = 1;
  if (item.timesPerDay) {
    const parsed = parseInt(String(item.timesPerDay), 10);
    if (!isNaN(parsed) && parsed > 0) timesPerDay = parsed;
  }

  if (
    freq === "OD" ||
    freq === "ONCE DAILY" ||
    freq === "MANE" ||
    freq === "MORNING" ||
    freq === "NOCTE" ||
    freq === "NIGHT"
  ) {
    timesPerDay = 1;
  } else if (freq === "BD" || freq === "BID" || freq === "TWICE DAILY") {
    timesPerDay = 2;
  } else if (freq === "TDS" || freq === "TID" || freq === "THREE TIMES DAILY") {
    timesPerDay = 3;
  } else if (freq === "QDS" || freq === "QID" || freq === "FOUR TIMES DAILY") {
    timesPerDay = 4;
  } else if (freq.includes("X DAY")) {
    const match = freq.match(/(\d+)\s*X\s*DAY(?:.*?\((\d+)\s*(?:TAB|TABLETS?|CAPS?|PILLS?)\))?/i);
    if (match) {
      if (match[1]) timesPerDay = parseInt(match[1], 10) || timesPerDay;
      if (match[2]) unitsPerAdmin = parseFloat(match[2]) || unitsPerAdmin;
    }
  } else if (freq.includes("TABLETS") && freq.includes("TIMES A DAY")) {
    const parts = freq.split("TABLETS,");
    unitsPerAdmin = parseFloat(parts[0]?.trim() || "1") || unitsPerAdmin;
    timesPerDay = parseInt(parts[1]?.split("TIMES A DAY")[0]?.trim() || "1", 10) || timesPerDay;
  } else if (/^\d+$/.test(freq)) {
    timesPerDay = parseInt(freq, 10) || timesPerDay;
  }

  const autoCalc = Math.ceil(timesPerDay * unitsPerAdmin * days);
  return autoCalc > 0 ? autoCalc : 1;
}

/**
 * Converts dose-unit quantity (e.g. ml, g, tablets) to stock-unit quantity
 * (e.g. bottles, tubes, strips) using packSize.
 *
 * For LIQUID/SYRUP medications (detected by isSyrupMedication), this returns
 * the exact ml volume (doseUnits) WITHOUT ceiling-to-bottle conversion so that
 * downstream billing can apply per-ml pricing.  Non-liquid medications retain
 * the original Math.ceil(doseUnits / packSize) behaviour.
 *
 * Examples (non-syrup):
 *   14 tablets ÷ 1/tablet   = 14 tablets (no change)
 *   30g cream  ÷ 30g/tube   = 1 tube
 *
 * Examples (syrup – exact ml returned):
 *   25ml syrup (60ml bottle) → 25   (not Math.ceil(25/60) = 1 bottle)
 *   75ml syrup (60ml bottle) → 75   (not Math.ceil(75/60) = 2 bottles)
 *
 * @param doseUnits  - Total dose units calculated by calculateDispenseQuantity
 * @param packSize   - How many dose units per stock unit (from Medicine.packSize)
 * @param unit       - Stock unit label (Tablet, Bottle, Tube, Strip, etc.)
 * @param form       - Medicine form field (Syrup, Suspension, Liquid, …)
 * @param doseUnit   - Prescribed dose unit (ml, tablet, …)
 * @returns          - For syrups: exact ml; for others: stock units (always >= 1 if doseUnits > 0)
 */
export function calculateStockUnits(
  doseUnits: number,
  packSize: number = 1,
  unit?: string | null,
  form?: string | null,
  doseUnit?: string | null
): number {
  if (!doseUnits || doseUnits <= 0) return 0;

  // Syrup path: return exact ml, do NOT ceil to bottles
  if (isSyrupMedication({ form, unit, doseUnit, packSize })) {
    return doseUnits;
  }

  // For discrete units (Tablet, Capsule), packSize=1 so doseUnits === stockUnits
  const effectivePackSize = packSize > 0 ? packSize : 1;
  return Math.ceil(doseUnits / effectivePackSize);
}

/**
 * Returns a human-readable label for a dispense quantity.
 * e.g. "2 Bottles", "14 Tablets", "1 Tube"
 */
export function formatDispenseLabel(stockUnits: number, unit?: string | null): string {
  const u = (unit || "unit").trim();
  if (stockUnits === 1) return `1 ${u}`;
  // Avoid double-s for units already ending in 's'
  if (u.toLowerCase().endsWith("s")) return `${stockUnits} ${u}`;
  return `${stockUnits} ${u}s`;
}

// ─── Syrup / Liquid Pricing Helpers ──────────────────────────────────────────

/**
 * Detects whether a prescription item represents a liquid/syrup formulation
 * that should be priced per-millilitre rather than per whole bottle.
 *
 * Invariants:
 *  1. SOLID / DISCRETE FORMULATION HARD EXCLUSION:
 *     Tablets, capsules, pills, strips, tubes, creams, ointments, gels, suppositories,
 *     patches, sachets, inhalers, and drops must NEVER be treated as syrups, even if
 *     the doseUnit happens to be 'ml'.
 *  2. TRUE LIQUID QUALIFICATION:
 *     Only medicines whose form is explicitly Syrup, Suspension, Liquid, Elixir,
 *     or Oral Solution, OR whose stock unit is "Bottle" with packSize > 1 (excluding drops),
 *     qualify as syrup.
 */
export function isSyrupMedication(item: {
  form?: string | null;
  unit?: string | null;
  doseUnit?: string | null;
  packSize?: number | null;
}): boolean {
  const form = (item.form ?? "").trim().toLowerCase();
  const unit = (item.unit ?? "").trim().toLowerCase();

  // 1. HARD EXCLUSION: If form or unit indicates a solid or discrete formulation, NEVER treat as syrup
  const solidKeywords = [
    "tablet", "tab", "capsule", "cap", "pill", "strip",
    "tube", "cream", "ointment", "gel", "suppository",
    "patch", "sachet", "inhaler", "drop"
  ];
  if (solidKeywords.some(kw => form.includes(kw) || unit.includes(kw))) {
    return false;
  }

  // 2. TRUE LIQUID FORMS
  if (["syrup", "suspension", "liquid", "oral solution", "elixir"].some(l => form.includes(l))) {
    return true;
  }

  // 3. Stock unit is Bottle with packSize > 1 (e.g. 60ml, 100ml, 120ml bottles)
  const packSize = item.packSize ?? 1;
  if (unit === "bottle" && packSize > 1) {
    return true;
  }

  // 4. Fallback: only if form and unit are completely unspecified AND doseUnit is explicitly "ml"
  const doseUnit = (item.doseUnit ?? "").trim().toLowerCase();
  if (!form && !unit && doseUnit === "ml") {
    return true;
  }

  return false;
}

/**
 * Returns the per-ml price rounded to 2 dp.
 * e.g. bottlePrice=300, packSize=60 → 5.00
 */
export function getSyrupPerMlPrice(bottlePrice: number, packSize: number): number {
  if (!packSize || packSize <= 0) return 0;
  return Number((bottlePrice / packSize).toFixed(2));
}

/**
 * Formats a clean unit price label for any medication.
 * - For syrups: "LKR 4.00 / ml" (or "LKR 4.00/ml" if compact)
 * - For tablets/capsules/units: "LKR 15.00 / tab" (or "LKR 15.00/tab" if compact)
 */
export function formatMedicationUnitPrice(
  price: number,
  unit?: string | null,
  isSyrup: boolean = false,
  compact: boolean = false
): string {
  if (price <= 0) return "Price Not Set";
  const slash = compact ? "/" : " / ";
  if (isSyrup) {
    return `LKR ${price.toFixed(2)}${slash}ml`;
  }
  const cleanUnit = (unit || "unit").trim().toLowerCase().replace(/s$/, "");
  const shortUnit = cleanUnit === "tablet" ? "tab" : cleanUnit === "capsule" ? "cap" : cleanUnit;
  return `LKR ${price.toFixed(2)}${slash}${shortUnit}`;
}

/**
 * Builds a full syrup line item for display and billing.
 *
 * @param volumeMl     - Total ml to dispense (from calculateDispenseQuantity)
 * @param bottlePrice  - Retail price per bottle (stock unit)
 * @param packSize     - ml per bottle (Medicine.packSize)
 * @returns SyrupLineItem with rounded monetary values
 */
export function calculateSyrupLineItem(
  volumeMl: number,
  bottlePrice: number,
  packSize: number
): SyrupLineItem {
  const pricePerMl = getSyrupPerMlPrice(bottlePrice, packSize);
  // Calculate lineTotal using unrounded proportional formula to avoid rounding drift:
  // e.g. 15ml of 60ml bottle @ 400 LKR = (15 * 400) / 60 = 100.00 LKR (not 100.05 LKR!)
  const lineTotal = packSize > 0
    ? Number(((volumeMl * bottlePrice) / packSize).toFixed(2))
    : Number((volumeMl * pricePerMl).toFixed(2));
  return {
    volumeMl,
    pricePerMl,
    lineTotal,
    qtyLabel: `${volumeMl} ml`,
    unitPriceLabel: `LKR ${pricePerMl.toFixed(2)} / ml`,
  };
}
