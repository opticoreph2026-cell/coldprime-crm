import { describe, expect, it } from "vitest";
import { formatDocumentNumber, formatRevisionNumber } from "./sequence";

describe("document sequence formatting", () => {
  it("formats CEC0758 from 758 with padWidth 4", () => {
    expect(formatDocumentNumber("CEC", 758, 4)).toBe("CEC0758");
  });

  it("supports starting a new series at CEC0001", () => {
    expect(formatDocumentNumber("CEC", 1, 4)).toBe("CEC0001");
  });

  it("does not truncate numbers exceeding padWidth", () => {
    expect(formatDocumentNumber("CEC", 10425, 4)).toBe("CEC10425");
  });

  it("rejects negative or non-integer sequence numbers", () => {
    expect(() => formatDocumentNumber("CEC", -1, 4)).toThrow();
    expect(() => formatDocumentNumber("CEC", 1.5, 4)).toThrow();
  });

  it("formats revisions as 'Rev n' and leaves revision 0 unannotated", () => {
    expect(formatRevisionNumber("CEC0758", 0)).toBe("CEC0758");
    expect(formatRevisionNumber("CEC0758", 1)).toBe("CEC0758 Rev 1");
    expect(formatRevisionNumber("CEC0758", 3)).toBe("CEC0758 Rev 3");
  });
});
