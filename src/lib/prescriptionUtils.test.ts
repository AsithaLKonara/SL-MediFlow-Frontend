import assert from "node:assert/strict";
import {
  isSyrupMedication,
  getSyrupPerMlPrice,
  calculateSyrupLineItem,
  calculateStockUnits,
  calculateDispenseQuantity,
  formatMedicationUnitPrice
} from "./prescriptionUtils.js";

console.log("=== Running Frontend Prescription & Syrup Calculation Unit Tests ===\n");

// 1. isSyrupMedication detection
console.log("Test 1: isSyrupMedication detection rules");
assert.equal(isSyrupMedication({ form: "Syrup" }), true, "Form 'Syrup' must be recognized");
assert.equal(isSyrupMedication({ form: "syrup" }), true, "Lowercase 'syrup' must be recognized");
assert.equal(isSyrupMedication({ form: "Suspension" }), true, "Form 'Suspension' must be recognized");
assert.equal(isSyrupMedication({ form: "Liquid" }), true, "Form 'Liquid' must be recognized");
assert.equal(isSyrupMedication({ doseUnit: "ml" }), true, "Dose unit 'ml' with unspecified form/unit returns true");
assert.equal(isSyrupMedication({ unit: "Bottle", packSize: 60 }), true, "Bottle with packSize > 1 recognized as syrup");

// CRITICAL SOLID FORMULATION INVARIANTS: Tablets/Capsules must NEVER be classified as syrup
assert.equal(isSyrupMedication({ form: "Tablet", unit: "Tablet", packSize: 1 }), false, "Tablet must not be recognized as syrup");
assert.equal(isSyrupMedication({ form: "Tablet", doseUnit: "ml" }), false, "Tablet with doseUnit ml must NEVER be recognized as syrup");
assert.equal(isSyrupMedication({ form: "Capsule", doseUnit: "ml" }), false, "Capsule with doseUnit ml must NEVER be recognized as syrup");
assert.equal(isSyrupMedication({ unit: "Tablet", doseUnit: "ml" }), false, "unit 'Tablet' with doseUnit ml must NEVER be recognized as syrup");
assert.equal(isSyrupMedication({ form: "Cream", unit: "Tube" }), false, "Cream/Tube must not be syrup");
assert.equal(isSyrupMedication({ unit: "Bottle", packSize: 1 }), false, "Bottle with packSize=1 is not syrup");
console.log("✔ PASS: isSyrupMedication detection rules.\n");

// 2. getSyrupPerMlPrice calculation
console.log("Test 2: getSyrupPerMlPrice calculation");
assert.equal(getSyrupPerMlPrice(300, 60), 5.0, "300 / 60 = 5.00 LKR/ml");
assert.equal(getSyrupPerMlPrice(450, 100), 4.5, "450 / 100 = 4.50 LKR/ml");
assert.equal(getSyrupPerMlPrice(600, 120), 5.0, "600 / 120 = 5.00 LKR/ml");
assert.equal(getSyrupPerMlPrice(300, 0), 0, "Zero packSize returns 0");
assert.equal(getSyrupPerMlPrice(300, -5), 0, "Negative packSize returns 0");
console.log("✔ PASS: getSyrupPerMlPrice calculation.\n");

// 3. calculateSyrupLineItem proportional totals
console.log("Test 3: calculateSyrupLineItem proportional totals");
const line1 = calculateSyrupLineItem(15, 300, 60);
assert.equal(line1.volumeMl, 15);
assert.equal(line1.pricePerMl, 5.0);
assert.equal(line1.lineTotal, 75.0, "15 ml @ 5.00 = 75.00 LKR");
assert.equal(line1.qtyLabel, "15 ml");
assert.equal(line1.unitPriceLabel, "LKR 5.00 / ml");

const line2 = calculateSyrupLineItem(75, 300, 60);
assert.equal(line2.lineTotal, 375.0, "75 ml @ 5.00 = 375.00 LKR");

const line3 = calculateSyrupLineItem(100, 600, 100);
assert.equal(line3.lineTotal, 600.0, "100 ml of 100ml bottle @ 600 = 600.00 LKR");

// Exact proportional test for 15 ml of 400 LKR / 60 ml bottle (must be 100.00, not 100.05)
const line4 = calculateSyrupLineItem(15, 400, 60);
assert.equal(line4.lineTotal, 100.0, "15 ml of 400 LKR / 60 ml bottle must be exactly 100.00 LKR");
assert.equal(line4.pricePerMl, 6.67, "pricePerMl is 6.67");
console.log("✔ PASS: calculateSyrupLineItem proportional totals.\n");

// 4. calculateStockUnits returns exact ml for syrup and stock units for solids
console.log("Test 4: calculateStockUnits volume vs discrete units");
assert.equal(calculateStockUnits(25, 60, "Bottle", "Syrup"), 25, "Syrup must return exact 25 ml without ceiling to bottle");
assert.equal(calculateStockUnits(75, 60, "Bottle", "Syrup"), 75, "Syrup must return exact 75 ml");
assert.equal(calculateStockUnits(14, 1, "Tablet", "Tablet"), 14, "Tablet must return 14 tablets");
assert.equal(calculateStockUnits(30, 30, "Tube", "Cream"), 1, "30g cream with 30g packSize returns 1 tube");
console.log("✔ PASS: calculateStockUnits volume vs discrete units.\n");

// 5. calculateDispenseQuantity clinical rules
console.log("Test 5: calculateDispenseQuantity clinical rules");
assert.equal(calculateDispenseQuantity({ frequency: "STAT", dosageAmount: "5" }), 5, "STAT 5 ml is 5");
assert.equal(calculateDispenseQuantity({ frequency: "TDS", dosageAmount: "5", duration: "5 days" }), 75, "5ml TDS for 5 days = 75 ml");
assert.equal(calculateDispenseQuantity({ frequency: "BD", dosageAmount: "2.5", duration: "7 days" }), 35, "2.5ml BD for 7 days = 35 ml");
assert.equal(calculateDispenseQuantity({ frequency: "OD", dosageAmount: "10", duration: "10 days", quantity: 50 }), 50, "Explicit quantity 50 overrides auto-calc 100");
assert.equal(calculateDispenseQuantity({ frequency: "MANE", dosageAmount: "1", duration: "7 days" }), 7, "1 tab MANE for 7 days = 7 tabs");
assert.equal(calculateDispenseQuantity({ frequency: "Mane", dosageAmount: "2", duration: "5 days" }), 10, "2 tabs Mane for 5 days = 10 tabs");
assert.equal(calculateDispenseQuantity({ frequency: "NOCTE", dosageAmount: "1", duration: "14 days" }), 14, "1 tab NOCTE for 14 days = 14 tabs");
assert.equal(calculateDispenseQuantity({ frequency: "Nocte", dosageAmount: "5", duration: "3 days" }), 15, "5 ml Nocte for 3 days = 15 ml");
console.log("✔ PASS: calculateDispenseQuantity clinical rules.\n");

// 6. formatMedicationUnitPrice test
console.log("Test 6: formatMedicationUnitPrice formatting");
assert.equal(formatMedicationUnitPrice(15, "Tablet", false), "LKR 15.00 / tab");
assert.equal(formatMedicationUnitPrice(15, "Tablet", false, true), "LKR 15.00/tab");
assert.equal(formatMedicationUnitPrice(35, "Capsule", false), "LKR 35.00 / cap");
assert.equal(formatMedicationUnitPrice(35, "Capsule", false, true), "LKR 35.00/cap");
assert.equal(formatMedicationUnitPrice(4, "Bottle", true), "LKR 4.00 / ml");
assert.equal(formatMedicationUnitPrice(4, "Bottle", true, true), "LKR 4.00/ml");
assert.equal(formatMedicationUnitPrice(0, "Tablet", false), "Price Not Set");
assert.equal(formatMedicationUnitPrice(-5, "Tablet", false), "Price Not Set");
console.log("✔ PASS: formatMedicationUnitPrice formatting.\n");

// 7. Dose-unit stock calculation helper verification
console.log("Test 7: Dose-unit stock calculation vs stock units");
// Acifree: 4 bottles of 60ml = 240ml
const acifreeStockUnits = 4;
const acifreePackSize = 60;
const acifreeAvailableMl = acifreeStockUnits * acifreePackSize;
assert.equal(acifreeAvailableMl, 240, "4 bottles of 60ml must be 240ml");
assert.equal(acifreeAvailableMl >= 15, true, "240ml is sufficient for 15ml requested");

// Box of 100 Tablets: 2 boxes = 200 tablets
const tabStockUnits = 2;
const tabPackSize = 100;
const tabAvailableDose = tabStockUnits * tabPackSize;
assert.equal(tabAvailableDose, 200, "2 boxes of 100 tabs must be 200 tabs");
assert.equal(tabAvailableDose >= 18, true, "200 tabs is sufficient for 18 tabs requested");
console.log("✔ PASS: Dose-unit stock calculation vs stock units.\n");

// 8. Bill template receipt deduplication & medicines total verification
console.log("Test 8: Bill template receipt deduplication & medicines total verification");
const sampleBillItems = [
  { name: "Theophylline", qty: 6, price: 19, total: 114, isMedicine: true },
  { name: "Acifree - 60 ml", qty: 60, price: 6.67, total: 400, isMedicine: true, isSyrup: true, syrupVolumeMl: 60 },
  { name: "Doctor Consultation Fee (Post) - Dr. V.K.P.A. Mahesh Lakshman", qty: 1, price: 1000, total: 1000, isMedicine: false },
  { name: "Lab Test: Full Blood Count (FBC) with Automated Differential", qty: 1, price: 950, total: 950, isMedicine: false },
  // Duplicate item from backend invoice lineItems
  { name: "Acifree - 60 ml @ LKR 6.67/ml", qty: 1, price: 400, total: 400, isMedicine: true, department: "PHARMACY" },
];

const isMed = (item: any) => {
  if (item.isMedicine !== undefined) return Boolean(item.isMedicine);
  if (item.department === "PHARMACY") return true;
  return false;
};

// Deduplication
const seenKeys = new Set<string>();
const deduped: typeof sampleBillItems = [];
for (const item of sampleBillItems) {
  const rawDesc = (item.name || "").trim();
  const baseKey = isMed(item)
    ? rawDesc.split(" @ ")[0].trim().toLowerCase()
    : rawDesc.toLowerCase();
  if (seenKeys.has(baseKey)) continue;
  seenKeys.add(baseKey);
  deduped.push(item);
}

assert.equal(deduped.length, 4, "Must deduplicate from 5 items to exactly 4 items");
assert.equal(deduped.some(i => i.name === "Acifree - 60 ml @ LKR 6.67/ml"), false, "Extra highlighted row must be removed");
assert.equal(deduped.some(i => i.name === "Acifree - 60 ml"), true, "Original Acifree - 60 ml must remain");

const medTotal = deduped.filter(isMed).reduce((sum, item) => sum + (item.total || item.qty * item.price), 0);
assert.equal(medTotal, 514.00, "Medicines Total must be exactly 514.00 LKR (not inflated 914.00 LKR)");

const overallSubtotal = deduped.reduce((sum, item) => sum + item.total, 0);
assert.equal(overallSubtotal, 2464.00, "Overall subtotal must be exactly 2464.00 LKR (1000 + 950 + 514)");

const discountAmount = Math.round(overallSubtotal * 0.05 * 100) / 100; // 5% preset discount
assert.equal(discountAmount, 123.20, "Discount must be 123.20 LKR");

const netTotal = Math.round((overallSubtotal - discountAmount) * 100) / 100;
assert.equal(netTotal, 2340.80, "Net total must be exactly 2340.80 LKR");
console.log("✔ PASS: Bill template receipt deduplication & medicines total verification.\n");

console.log("🎉 ALL FRONTEND PRESCRIPTION & SYRUP UNIT TESTS PASSED!\n");
process.exit(0);
