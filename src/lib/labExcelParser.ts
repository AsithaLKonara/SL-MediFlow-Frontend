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
  baso: ["basophils", "basophil", "besophils", "besophil"],
  basophils: ["baso", "basophil", "besophils", "besophil"],
  besophils: ["basophils", "basophil", "baso"],
  besophil: ["basophils", "basophil", "baso"],
  hctpcv: ["hematocrit", "packedcellvolume", "pcv", "hct"],
  pcvhct: ["hematocrit", "packedcellvolume", "pcv", "hct"],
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

export function formatResultValue(val: any): string {
  if (val === undefined || val === null) return "";
  const s = String(val).trim();
  if (!s) return "";
  const num = parseFloat(s);
  if (isNaN(num)) return s;
  // If it has excessive floating point decimals, round to 2 places
  if (/\.\d{3,}/.test(s)) {
    return String(parseFloat(num.toFixed(2)));
  }
  return s;
}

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

  // Handle Mean +- SD notation: "14.0+3.0" or "14.0 ± 3.0"
  const meanMatch = String(referenceRange).match(/^([\d.]+)\s*[\+±]\s*([\d.]+)$/);
  if (meanMatch) {
    const mean = parseFloat(meanMatch[1]);
    const sd = parseFloat(meanMatch[2]);
    const low = Math.max(0, mean - sd);
    const high = mean + sd;
    if (val < low) return "L";
    if (val > high) return "H";
    return "N";
  }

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
    cleaned.includes("description") ||
    cleaned === "desc" ||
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
  const maxMetaRow = headerRowIndex > 0 ? headerRowIndex : Math.min(rows.length, 12);

  for (let r = 0; r < maxMetaRow; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    // Collect non-empty tokens in the row
    const tokens: { col: number; text: string }[] = [];
    row.forEach((cell, idx) => {
      const str = cell !== undefined && cell !== null ? String(cell).trim() : "";
      if (str) tokens.push({ col: idx, text: str });
    });

    if (tokens.length === 0) continue;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const norm = t.text.toLowerCase().replace(/[^a-z0-9]/g, "");

      // Helper to collect subsequent tokens until next recognized label
      const collectValue = (startIdx: number) => {
        const collected: string[] = [];
        let j = startIdx;
        // Skip colon token if in separate cell
        if (j < tokens.length && tokens[j].text === ":") {
          j++;
        }
        while (j < tokens.length) {
          const nextNorm = tokens[j].text.toLowerCase().replace(/[^a-z0-9]/g, "");
          if (
            ["refno", "referenceno", "labno", "sampleno", "date", "referredby", "doctor", "age", "agesex", "sex"].includes(nextNorm) &&
            tokens[j].col > t.col + 2
          ) {
            break;
          }
          collected.push(tokens[j].text);
          j++;
        }
        return collected.join(" ").trim();
      };

      if (/^(patientname|patient|name|clientname|ptname)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.patientName = val;
      } else if (/^(refno|referenceno|ref|reference)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.referenceNo = val;
      } else if (/^(labno|sampleno)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val && !metadata.referenceNo) {
          metadata.referenceNo = "LAB-" + val.replace(/\.0$/, "");
        }
      } else if (/^(patientid|patientids|mrn|pid|hospitalno)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.patientIds = val;
      } else if (/^(phone|patientphone|contact|mobile|tel)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.patientPhone = val;
      } else if (/^(agegender|agesex|ageandgender|age)$/.test(norm)) {
        let val = collectValue(i + 1);
        val = val.replace(/(\d+)\.0\s*Year\.?/i, "$1 Y /").replace(/\s*\/\s*/, " / ");
        if (val) metadata.ageGender = val;
      } else if (/^(date|sampledate|sampledatetime|collectiondate)$/.test(norm)) {
        let val = collectValue(i + 1);
        const num = parseFloat(val);
        if (!isNaN(num) && num > 30000 && num < 60000) {
          const d = new Date((num - 25569) * 86400 * 1000);
          val = d.toLocaleDateString();
        }
        if (val) metadata.sampleDateTime = val;
      } else if (/^(referredby|doctor|doctorname|physician|consultant|refby)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.referredBy = val;
      } else if (/^(testprofile|testname|profile|panel)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.testProfile = val;
      } else if (/^(mltname|mlt|technician|signature)$/.test(norm)) {
        const val = collectValue(i + 1);
        if (val) metadata.mltName = val;
      }
    }

    // Check for title header like "F U L L   B L O O D   C O U N T"
    const joined = tokens.map((t) => t.text).join(" ").trim();
    const deSpaced = joined.replace(/\s+/g, "").toUpperCase();
    if (deSpaced.includes("FULLBLOODCOUNT") || deSpaced.includes("FBC")) {
      metadata.testProfile = "Full Blood Count (FBC)";
    }
  }

  // 3. Parse Test Rows
  const parsedRows: ParsedTestRow[] = [];
  let currentCategory = "HAEMATOLOGY";

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const nameCell = colMap.name !== -1 ? row[colMap.name] : undefined;
    const resultCell = colMap.result !== -1 ? row[colMap.result] : undefined;

    const nameRaw = nameCell !== undefined && nameCell !== null ? String(nameCell).trim() : "";
    const resultRaw = resultCell !== undefined && resultCell !== null ? String(resultCell).trim() : "";

    // Skip empty or footer notes
    if (!nameRaw) continue;
    if (/^(comment|notes?|approved|signature|end\s*of\s*report|verified|disclaimer|method|instrument)/i.test(nameRaw)) {
      continue;
    }

    // Check if this row is a section / subcategory header (e.g. "DIFFERENTIAL COUNT")
    if (nameRaw && !resultRaw) {
      const normCat = nameRaw.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (
        normCat.includes("differential") ||
        normCat.includes("haematology") ||
        normCat.includes("biochemistry") ||
        normCat.includes("lipid") ||
        normCat.includes("urine")
      ) {
        currentCategory = nameRaw.toUpperCase();
      }
      continue;
    }

    // Unit resolution:
    let unit = "";
    const valAtUnitCol = colMap.unit !== -1 && row[colMap.unit] !== undefined ? String(row[colMap.unit]).trim() : "";
    if (valAtUnitCol && !/^[\d.]+$/.test(valAtUnitCol)) {
      unit = valAtUnitCol;
    } else {
      // Look across adjacent cells between result and reference range
      const endCol = colMap.referenceRange !== -1 ? colMap.referenceRange : row.length;
      for (let c = colMap.result + 1; c < endCol; c++) {
        const cellStr = row[c] !== undefined && row[c] !== null ? String(row[c]).trim() : "";
        if (/^(%|g\/dl|fl|pg|x10[36]μl|x10[36]\/ul|x10[36]ul|\/cumm|mg\/dl|u\/l|mmol\/l|iu\/l)$/i.test(cellStr)) {
          unit = cellStr;
          break;
        }
      }
    }

    const rawRef = colMap.referenceRange !== -1 && row[colMap.referenceRange] !== undefined ? String(row[colMap.referenceRange]).trim() : "";
    const rawFlag = colMap.flag !== -1 && row[colMap.flag] !== undefined ? String(row[colMap.flag]).trim() : "";
    const rowCat = colMap.category !== -1 && row[colMap.category] !== undefined ? String(row[colMap.category]).trim() : "";

    const formattedResult = formatResultValue(resultRaw);
    const flag = normalizeFlag(rawFlag, formattedResult, rawRef);

    // Try matching with an existing result entry
    const matchedExisting = currentResults.find((existing) => isBiomarkerMatch(existing.name, nameRaw));

    parsedRows.push({
      name: matchedExisting ? matchedExisting.name : nameRaw,
      result: formattedResult,
      unit: unit || (matchedExisting?.unit || ""),
      referenceRange: rawRef || (matchedExisting?.referenceRange || ""),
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
