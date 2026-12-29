// @vitest-environment node
import { describe, expect, it } from "vitest";
import { formatDate, formatUnit } from "~/lib/i18n/format";

describe("Icelandic formatting", () => {
  it("does not depend on the runtime's locale data", () => {
    expect(formatDate("2025-06-27T23:30:00Z", "is-IS")).toBe("27.6.2025");
    expect(formatUnit(5, "kilometer", "is-IS", 1)).toBe("5,0 km");
    expect(formatUnit(1234.56, "kilometer", "is-IS", 1)).toBe("1.234,6 km");
    expect(formatUnit(59, "meter", "is-IS")).toBe("59 m");
    expect(formatUnit(3, "minute", "is-IS")).toBe("3 mín.");
    expect(formatUnit(1, "hour", "is-IS")).toBe("1 klst.");
  });

  it("matches what Node has for Icelandic", () => {
    const intl = (value: number, unit: string, digits: number) =>
      new Intl.NumberFormat("is-IS", {
        style: "unit",
        unit,
        unitDisplay: "short",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
        .format(value)
        .replace(/\u00a0/g, " ");
    expect(formatUnit(262.44, "kilometer", "is-IS", 1)).toBe(intl(262.44, "kilometer", 1));
    expect(formatUnit(45, "minute", "is-IS")).toBe(intl(45, "minute", 0));
  });

  it("leaves other languages to Intl", () => {
    expect(formatDate("2025-06-27T12:00:00Z", "en-GB")).toBe("27/06/2025");
    expect(formatUnit(5.2, "kilometer", "en-GB", 1)).toBe("5.2 km");
  });
});
