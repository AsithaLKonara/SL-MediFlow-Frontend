export interface ParsedClientAge {
  valid: boolean;
  value: number;
  unit: 'M' | 'Y';
  message: string;
  formatted: string;
}

/**
 * Validates patient age input on the client side.
 * Accepts formats:
 * - "11M", "11m" -> Child / Infant: 11 Months (1-240)
 * - "25Y", "25y" -> Adult: 25 Years (1-130)
 * - "25", 25 -> Adult: 25 Years (1-130, default unit Y)
 */
export function parseClientAge(input: string | number | null | undefined): ParsedClientAge {
  if (input === null || input === undefined || String(input).trim() === '') {
    return { valid: false, value: 0, unit: 'Y', message: 'Age is required (e.g. 25, 25Y, or 11M)', formatted: '' };
  }
  const str = String(input).trim();
  const match = str.match(/^(\d+)\s*([mMyY]?)$/);
  if (!match || !match[1]) {
    return { valid: false, value: 0, unit: 'Y', message: 'Invalid format. Use e.g. 25, 25Y, or 11M', formatted: '' };
  }
  const value = parseInt(match[1], 10);
  const rawUnit = match[2];
  const unit = (rawUnit || 'Y').toUpperCase() as 'M' | 'Y';

  if (unit === 'M') {
    if (value < 1 || value > 240) {
      return { valid: false, value, unit, message: 'Months must be between 1 and 240', formatted: `${value}M` };
    }
    return { valid: true, value, unit, message: `👶 Child / Infant: ${value} Months`, formatted: `${value}M` };
  } else {
    if (value < 1 || value > 130) {
      return { valid: false, value, unit, message: 'Years must be between 1 and 130', formatted: `${value}Y` };
    }
    return { valid: true, value, unit, message: `👤 Adult: ${value} Years`, formatted: `${value}Y` };
  }
}

/**
 * Formats age for readable text display in badges, lists, and receipt body.
 * - "11M" or "11m" -> "11 Mos"
 * - 25 or "25Y" or "25" -> "25 yrs"
 */
export function formatAgeDisplay(age: string | number | null | undefined): string {
  if (age === null || age === undefined || age === '') return 'No age';
  const str = String(age).trim();
  const match = str.match(/^(\d+)\s*([mMyY]?)$/);
  if (!match || !match[1]) return str;
  const num = match[1];
  const unit = (match[2] || 'Y').toUpperCase();
  if (unit === 'M') {
    return `${num} Mos`;
  }
  return `${num} yrs`;
}

/**
 * Formats age pill for title suffixes (e.g. "Sunil (11m)" or "Sunil (25y)").
 * - "11M" -> " (11m)"
 * - 25 -> " (25y)"
 */
export function formatAgePill(age: string | number | null | undefined): string {
  if (age === null || age === undefined || age === '') return '';
  const str = String(age).trim();
  const match = str.match(/^(\d+)\s*([mMyY]?)$/);
  if (!match || !match[1]) return ` (${str})`;
  const num = match[1];
  const unit = (match[2] || 'Y').toLowerCase();
  return ` (${num}${unit})`;
}
