import { describe, it, expect } from "vitest";
import { entityCreationOptions } from "@/lib/entity-kinds";

describe("PestanaCreadores data source", () => {
  it("should have all expected entity types", () => {
    const options = entityCreationOptions();
    const keys = options.map(o => o.key);
    
    expect(keys).toContain("proyecto");
    expect(keys).toContain("grupo");
    expect(keys).toContain("pagina");
    expect(keys).toContain("partido");
    expect(keys).toContain("ef");
    expect(keys).toContain("asamblea");
    expect(keys).toContain("comunidad");
    expect(keys).toContain("evento");
  });

  it("should have valid configuration for each entity", () => {
    const options = entityCreationOptions();
    options.forEach(option => {
      expect(option.label).toBeDefined();
      expect(option.blurb).toBeDefined();
      expect(option.accent).toBeDefined();
    });
  });
});
