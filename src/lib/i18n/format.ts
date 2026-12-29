/**
 * Dates and units for a BCP 47 tag, the same on the server and in the browser.
 *
 * Chrome ships no Icelandic locale data, so `Intl` there falls back to English
 * ("5.0 km") and ISO dates ("2025-06-27") while Node renders "5,0 km" and
 * "27.6.2025". Visitors got the wrong format and React a hydration mismatch, so
 * Icelandic is written out here.
 */
type Unit = "meter" | "kilometer" | "minute" | "hour";

const ICELANDIC_UNITS: Record<Unit, string> = {
  meter: "m",
  kilometer: "km",
  minute: "mín.",
  hour: "klst.",
};

const isIcelandic = (tag: string) => tag.startsWith("is");

/** Day, month and year. Iceland keeps UTC all year, so that is the time zone. */
export function formatDate(date: Date | string, tag: string): string {
  const value = new Date(date);
  if (isIcelandic(tag)) {
    return `${value.getUTCDate()}.${value.getUTCMonth() + 1}.${value.getUTCFullYear()}`;
  }
  return value.toLocaleDateString(tag, {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatUnit(
  value: number,
  unit: Unit,
  tag: string,
  fractionDigits = 0,
): string {
  if (isIcelandic(tag)) {
    const [whole = "0", fraction] = value.toFixed(fractionDigits).split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ".");
    return `${fraction ? `${grouped},${fraction}` : grouped} ${ICELANDIC_UNITS[unit]}`;
  }
  return new Intl.NumberFormat(tag, {
    style: "unit",
    unit,
    unitDisplay: "short",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}
