import * as XLSX from "xlsx";
import { saveToTestMemory } from "@/components/lab/TestNameInput";

export interface ParsedTestRow {
  name: string;
  result: string;
  unit: string;
  referenceRange: string;
  flag: "H" | "L" | "N" | "" | null;
  category: string;
  matchedExistingId?: string;
  isNew?: boolean;
}

export interface ParsedExcelReport {
  tests: ParsedTestRow[];
  metadata: Partial<{
    referenceNo: string;
    sampleDateTime: string;
    reportDateTime: string;
    patientName: string;
    patientPhone: string;
    ageGender: string;
    patientIds: string;
    referredBy: string;
    testProfile: string;
    mltName: string;
  }>;
  matchedCount: number;
  newCount: number;
  sheetName: string;
  fileName: string;
}

export interface ExistingResultEntry {
  id: string;
  name: string;
  category: string;
  result: string;
  unit: string;
  flag: "H" | "L" | "N" | "" | null;
  referenceRange: string;
  isManualFlag: boolean;
}

// Common clinical biomarker aliases to improve matching accuracy
const CLINICAL_ALIASES: Record<string, string[]> = {
  hgb: ["haemoglobin", "hemoglobin", "hb"],
  hb: ["haemoglobin", "hemoglobin", "hgb"],
  haemoglobin: ["hemoglobin", "hb", "hgb"],
  hemoglobin: ["haemoglobin", "hb", "hgb"],
  wbc: ["whitebloodcells", "wbccount", "totalwbc", "totalleukocytecount", "tlc"],
  wbccount: ["whitebloodcells", "wbc", "totalwbc", "totalleukocytecount", "tlc"],
  rbc: ["redbloodcells", "rbccount", "totalrbc"],
  rbccount: ["redbloodcells", "rbc", "totalrbc"],
  plt: ["platelet", "platelets", "plateletcount"],
  plateletcount: ["plt", "platelet", "platelets"],
  platelets: ["plt", "platelet", "plateletcount"],
  pcv: ["hematocrit", "packedcellvolume", "hct"],
  hct: ["hematocrit", "packedcellvolume", "pcv"],
  mcv: ["meancorpuscularvolume"],
  mch: ["meancorpuscularhemoglobin", "meancorpuscularhaemoglobin"],
  mchc: ["meancorpuscularhemoglobinconcentration", "meancorpuscularhaemoglobinconcentration"],
  neut: ["neutrophils", "neutrophil", "poly", "polymorphs"],
  neutrophils: ["neut", "neutrophil", "poly", "polymorphs"],
  lymph: ["lymphocytes", "lymphocyte"],
  lymphocytes: ["lymph", "lymphocyte"],
  mono: ["monocytes", "monocyte"],
  monocytes: ["mono", "monocyte"],
  eos: ["eosinophils", "eosinophil"],
  eosinophils: ["eos", "eosinophil"],
  baso: ["basophils", "basophil"],
  basophils: ["baso", "basophil"],
  esr: ["erythrocytesedimentationrate"],
  fbs: ["fastingbloodsugar", "fastingbloodglucose", "glucosefasting", "fbsugar"],
  rbs: ["randombloodsugar", "randombloodglucose", "glucoserandom", "rbsugar"],
  ppbs: ["postprandialbloodsugar", "ppbloodsugar"],
  ast: ["sgot", "aspartateaminotransferase", "astsgot"],
  sgot: ["ast", "aspartateaminotransferase", "astsgot"],
  alt: ["sgpt", "alanineaminotransferase", "altsgpt"],
  sgpt: ["alt", "alanineaminotransferase", "altsgpt"],
  alp: ["alkalinephosphatase"],
  bun: ["bloodureanitrogen"],
  cr: ["creatinine", "serumcreatinine", "crea"],
  creatinine: ["cr", "serumcreatinine", "crea"],
  tc: ["totalcholesterol", "cholesteroltotal", "cholesterol"],
  totalcholesterol: ["tc", "cholesteroltotal", "cholesterol"],
  hdl: ["hdlcholesterol", "highdensitylipoprotein"],
  ldl: ["ldlcholesterol", "lowdensitylipoprotein"],
  vldl: ["vldlcholesterol", "verylowdensitylipoprotein"],
  tg: ["triglycerides", "triglyceride"],
  triglycerides: ["tg", "triglyceride"],
  tsh: ["thyroidstimulatinghormone", "thyrotropin"],
  ft3: ["freet3", "freetriiodothyronine"],
  ft4: ["freet4", "freethyroxine"],
};

export function normalizeKey(str: string): string {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isBiomarkerMatch(name1: string, name2: string): boolean {
  const k1 = normalizeKey(name1);
  const k2 = normalizeKey(name2);
  if (!k1 || !k2) return false;
  if (k1 === k2) return true;
  if (k1.includes(k2) || k2.includes(k1)) return true;
  if (CLINICAL_ALIASES[k1]?.includes(k2)) return true;
  if (CLINICAL_ALIASES[k2]?.includes(k1)) return true;
  return false;
}

export function calculateFlag(result: string, referenceRange: string): "H" | "L" | "N" | "" | null {
  if (!result || !referenceRange) return "";
  const numMatch = String(result).match(/[\d.]+/);
  if (!numMatch) return "N";

  const val = parseFloat(numMatch[0]);

  // Handle Range: "4.0 - 11.0" or "4.0 to 11.0"
  const refMatch = String(referenceRange).match(/([\d.]+)\s*(?:[-–—]|to)\s*([\d.]+)/i);
  if (refMatch) {
    const low = parseFloat(refMatch[1]);
    const high = parseFloat(refMatch[2]);
    if (val < low) return "L";
    if (val > high) return "H";
    return "N";
  }

  // Handle Less Than: "< 200" or "<= 200"
  const lessMatch = String(referenceRange).match(/<[=]?\s*([\d.]+)/);
  if (lessMatch) {
    if (val >= parseFloat(lessMatch[1])) return "H";
    return "N";
  }

  // Handle Greater Than: "> 40" or ">= 40"
  const greaterMatch = String(referenceRange).match(/>[=]?\s*([\d.]+)/);
  if (greaterMatch) {
    if (val <= parseFloat(greaterMatch[1])) return "L";
    return "N";
  }

  return "N";
}

export function normalizeFlag(rawFlag: any, result: string, refRange: string): "H" | "L" | "N" | "" | null {
  const str = String(rawFlag || "").trim().toUpperCase();
  if (["H", "HIGH", "ABOVE", "+", "*", "HH"].includes(str)) return "H";
  if (["L", "LOW", "BELOW", "-", "LL"].includes(str)) return "L";
  if (["N", "NORMAL", "NORM", "OK", "NEG", "NEGATIVE", "WITHIN RANGE"].includes(str)) return "N";
  return calculateFlag(result, refRange);
}

function matchColumnType(text: string): "name" | "result" | "unit" | "referenceRange" | "flag" | "category" | null {
  const cleaned = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (!cleaned) return null;

  if (
    cleaned.includes("test") ||
    cleaned.includes("param") ||
    cleaned.includes("biomarker") ||
    cleaned.includes("analyte") ||
    cleaned.includes("investigation") ||
    cleaned === "name" ||
    cleaned === "item" ||
    cleaned === "component"
  ) {
    if (!cleaned.includes("result") && !cleaned.includes("profile") && !cleaned.includes("date") && !cleaned.includes("type")) {
      return "name";
    }
  }

  if (
    cleaned.includes("result") ||
    cleaned.includes("value") ||
    cleaned.includes("observed") ||
    cleaned.includes("reading") ||
    cleaned.includes("finding") ||
    cleaned === "val"
  ) {
    return "result";
  }

  if (cleaned === "unit" || cleaned === "units" || cleaned === "uom") {
    return "unit";
  }

  if (
    cleaned.includes("range") ||
    cleaned.includes("referenc") ||
    cleaned.includes("normal") ||
    cleaned.includes("interval")
  ) {
    return "referenceRange";
  }

  if (
    cleaned.includes("flag") ||
    cleaned.includes("status") ||
    cleaned.includes("abnormal") ||
    cleaned.includes("indicator")
  ) {
    return "flag";
  }

  if (
    cleaned.includes("categor") ||
    cleaned.includes("section") ||
    cleaned.includes("department") ||
    cleaned.includes("group")
  ) {
    return "category";
  }

  return null;
}

/**
 * Parses an uploaded Excel buffer into tests and metadata, matching against currentResults.
 */
export function parseLabExcel(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  currentResults: ExistingResultEntry[] = []
): ParsedExcelReport {
  const workbook = XLSX.read(buffer, { type: "array" });

  // Choose the best sheet: look for 'results', 'lab', 'tests' or use the first sheet
  let targetSheetName = workbook.SheetNames[0];
  for (const name of workbook.SheetNames) {
    const lower = name.toLowerCase();
    if (lower.includes("result") || lower.includes("lab") || lower.includes("test")) {
      targetSheetName = name;
      break;
    }
  }

  const sheet = workbook.Sheets[targetSheetName];
  if (!sheet) {
    throw new Error("No readable worksheet found in the uploaded Excel file.");
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!rows || rows.length === 0) {
    throw new Error("The selected Excel sheet appears to be empty.");
  }

  // 1. Scan for Header Row
  let headerRowIndex = -1;
  let colMap = {
    name: -1,
    result: -1,
    unit: -1,
    referenceRange: -1,
    flag: -1,
    category: -1,
  };

  for (let r = 0; r < Math.min(rows.length, 30); r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const curMap = { name: -1, result: -1, unit: -1, referenceRange: -1, flag: -1, category: -1 };
    row.forEach((cell, c) => {
      const colType = matchColumnType(String(cell || ""));
      if (colType && curMap[colType] === -1) {
        curMap[colType] = c;
      }
    });

    // If both name and result columns were identified, we found the table header
    if (curMap.name !== -1 && curMap.result !== -1) {
      headerRowIndex = r;
      colMap = curMap;
      break;
    }
  }

  // Fallback: If no explicit header row, check if row 0 looks like raw data
  if (headerRowIndex === -1 && rows.length > 0) {
    headerRowIndex = 0;
    colMap = {
      name: 0,
      result: 1,
      unit: rows[0].length > 2 ? 2 : -1,
      referenceRange: rows[0].length > 3 ? 3 : -1,
      flag: rows[0].length > 4 ? 4 : -1,
      category: -1,
    };
  }

  // 2. Extract Metadata from rows preceding the table header
  const metadata: ParsedExcelReport["metadata"] = {};
  const maxMetaRow = headerRowIndex > 0 ? headerRowIndex : Math.min(rows.length, 5);

  for (let r = 0; r < maxMetaRow; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    for (let c = 0; c < row.length; c++) {
      const cellVal = String(row[c] || "").trim();
      if (!cellVal) continue;

      let key = cellVal;
      let val = "";

      if (cellVal.includes(":")) {
        const idx = cellVal.indexOf(":");
        key = cellVal.substring(0, idx).trim();
        val = cellVal.substring(idx + 1).trim();
        if (!val && c + 1 < row.length && row[c + 1] !== undefined) {
          val = String(row[c + 1]).trim();
        }
      } else if (c + 1 < row.length && row[c + 1] !== undefined && row[c + 1] !== "") {
        val = String(row[c + 1]).trim();
      }

      if (!val) continue;

      const normKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (/^(patientname|patient|name|clientname|ptname)$/.test(normKey)) {
        metadata.patientName = val;
      } else if (/^(ref(erence)?no|referencenumber|sampleno|labno|sampleid|accession|barcode)$/.test(normKey)) {
        metadata.referenceNo = val;
      } else if (/^(patientid|patientids|mrn|pid|hospitalno)$/.test(normKey)) {
        metadata.patientIds = val;
      } else if (/^(phone|patientphone|contact|mobile|tel)$/.test(normKey)) {
        metadata.patientPhone = val;
      } else if (/^(agegender|agesex|ageandgender)$/.test(normKey)) {
        metadata.ageGender = val;
      } else if (/^(sampledate|sampledatetime|collectiondate|collectedat|datecollected|samplingdate)$/.test(normKey)) {
        metadata.sampleDateTime = val;
      } else if (/^(reportdate|reportdatetime|reportedat|datereported|resultdate)$/.test(normKey)) {
        metadata.reportDateTime = val;
      } else if (/^(referredby|doctor|doctorname|physician|consultant|refby)$/.test(normKey)) {
        metadata.referredBy = val;
      } else if (/^(testprofile|testname|profile|investigation|panel)$/.test(normKey)) {
        metadata.testProfile = val;
      } else if (/^(mltname|mlt|technician|analyst|signature|performedby)$/.test(normKey)) {
        metadata.mltName = val;
      }
    }
  }

  // 3. Parse Test Rows
  const parsedRows: ParsedTestRow[] = [];
  let currentCategory = "NONE";

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const nameRaw = colMap.name !== -1 ? String(row[colMap.name] || "").trim() : "";
    const rawResult = colMap.result !== -1 ? row[colMap.result] : "";
    const result = rawResult !== undefined && rawResult !== null ? String(rawResult).trim() : "";

    // Skip empty or footer notes
    if (!nameRaw) continue;
    if (/^(comment|notes?|approved|signature|end\s*of\s*report|verified|disclaimer|method|instrument)/i.test(nameRaw)) {
      continue;
    }

    const unit = colMap.unit !== -1 ? String(row[colMap.unit] || "").trim() : "";
    const referenceRange = colMap.referenceRange !== -1 ? String(row[colMap.referenceRange] || "").trim() : "";
    const rawFlag = colMap.flag !== -1 ? row[colMap.flag] : "";
    const rowCat = colMap.category !== -1 ? String(row[colMap.category] || "").trim() : "";

    if (rowCat && rowCat !== currentCategory) {
      currentCategory = rowCat;
    }

    // Skip if result, unit, and referenceRange are all empty (often a section header row)
    if (!result && !unit && !referenceRange) {
      // If row has only a name, it might be a Category title (e.g. "HAEMATOLOGY")
      currentCategory = nameRaw;
      continue;
    }

    const flag = normalizeFlag(rawFlag, result, referenceRange);

    // Try matching with an existing result entry
    const matchedExisting = currentResults.find((existing) => isBiomarkerMatch(existing.name, nameRaw));

    parsedRows.push({
      name: matchedExisting ? matchedExisting.name : nameRaw,
      result,
      unit: unit || (matchedExisting?.unit || ""),
      referenceRange: referenceRange || (matchedExisting?.referenceRange || ""),
      flag,
      category: rowCat || (matchedExisting?.category || currentCategory || "NONE"),
      matchedExistingId: matchedExisting?.id,
      isNew: !matchedExisting,
    });
  }

  // Count matches
  const matchedCount = parsedRows.filter((r) => !r.isNew).length;
  const newCount = parsedRows.filter((r) => r.isNew).length;

  return {
    tests: parsedRows,
    metadata,
    matchedCount,
    newCount,
    sheetName: targetSheetName,
    fileName,
  };
}

/**
 * Applies parsed Excel data to the existing ResultEntry array.
 * Updates matching rows, appends new rows, and saves reference ranges to memory.
 */
export function applyParsedExcelToResults(
  parsedTests: ParsedTestRow[],
  currentResults: ExistingResultEntry[]
): ExistingResultEntry[] {
  const updatedList = [...currentResults];
  const matchedIds = new Set<string>();

  // 1. Update matched rows
  parsedTests.forEach((parsed) => {
    if (parsed.matchedExistingId) {
      const idx = updatedList.findIndex((r) => r.id === parsed.matchedExistingId);
      if (idx !== -1) {
        matchedIds.add(parsed.matchedExistingId);
        updatedList[idx] = {
          ...updatedList[idx],
          result: parsed.result,
          unit: parsed.unit || updatedList[idx].unit,
          referenceRange: parsed.referenceRange || updatedList[idx].referenceRange,
          flag: parsed.flag,
          isManualFlag: Boolean(parsed.flag && parsed.flag !== "N"),
        };

        if (updatedList[idx].name && updatedList[idx].referenceRange) {
          saveToTestMemory({
            name: updatedList[idx].name,
            unit: updatedList[idx].unit,
            referenceRange: updatedList[idx].referenceRange,
          });
        }
      }
    }
  });

  // 2. Append new rows that weren't in the existing list
  const defaultCategory = currentResults[0]?.category || "NONE";

  parsedTests.forEach((parsed) => {
    if (parsed.isNew) {
      // Check if we didn't already match it
      const alreadyExists = updatedList.some((r) => isBiomarkerMatch(r.name, parsed.name));
      if (!alreadyExists) {
        const newEntry: ExistingResultEntry = {
          id: crypto.randomUUID(),
          name: parsed.name,
          category: parsed.category !== "NONE" ? parsed.category : defaultCategory,
          result: parsed.result,
          unit: parsed.unit,
          flag: parsed.flag,
          referenceRange: parsed.referenceRange,
          isManualFlag: Boolean(parsed.flag && parsed.flag !== "N"),
        };
        updatedList.push(newEntry);

        if (newEntry.name && newEntry.referenceRange) {
          saveToTestMemory({
            name: newEntry.name,
            unit: newEntry.unit,
            referenceRange: newEntry.referenceRange,
          });
        }
      }
    }
  });

  return updatedList;
}

/**
 * Generates and triggers browser download of an Excel template for the current lab report.
 */
export function exportLabResultsExcel(reportMeta: any, results: ExistingResultEntry[]) {
  const wb = XLSX.utils.book_new();

  const data: any[][] = [
    ["AMAZ HOSPITAL - LABORATORY INVESTIGATION REPORT", "", "", "", "", ""],
    ["Patient Name:", reportMeta.patientName || "", "Ref No:", reportMeta.referenceNo || "", "Date:", reportMeta.sampleDateTime || ""],
    ["Patient ID (MRN):", reportMeta.patientIds || "", "Referred By:", reportMeta.referredBy || "", "Test Profile:", reportMeta.testProfile || ""],
    ["Age / Gender:", reportMeta.ageGender || "", "Phone:", reportMeta.patientPhone || "", "MLT Signature:", reportMeta.mltName || ""],
    ["", "", "", "", "", ""],
    ["Category", "Test Name", "Result", "Unit", "Reference Range", "Flag"],
  ];

  results.forEach((r) => {
    data.push([
      r.category || "GENERAL",
      r.name,
      r.result || "",
      r.unit || "",
      r.referenceRange || "",
      r.flag || "",
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(data);

  // Column width configuration
  ws["!cols"] = [
    { wch: 18 }, // Category
    { wch: 28 }, // Test Name
    { wch: 14 }, // Result
    { wch: 12 }, // Unit
    { wch: 22 }, // Reference Range
    { wch: 10 }, // Flag
  ];

  XLSX.utils.book_append_sheet(wb, ws, "Lab Results");

  const safeRef = (reportMeta.referenceNo || "Template").replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `LabResults_${safeRef}.xlsx`;
  XLSX.writeFile(wb, fileName);
}
