import { describe, it, expect } from "vitest";
import { OS_CANAL } from "../os-release";

describe("Canal Beta 1218", () => {
  it("debe estar en canal beta", () => {
    // Esta prueba fallará si OS_CANAL sigue siendo "alpha"
    expect(OS_CANAL).toBe("beta");
  });
});
