import { describe, expect, it } from "vitest";
import { suggestBillingDocument } from "./billing-doc";
describe("suggestBillingDocument", () => {
  it("suggests NFS-e inside Teresina/PI", () => expect(suggestBillingDocument("Teresina", "PI")).toBe("nfse"));
  it("suggests CT-e for interior and other states", () => {
    expect(suggestBillingDocument("Parnaíba", "PI")).toBe("cte");
    expect(suggestBillingDocument("Teresina", "MA")).toBe("cte");
  });
});
