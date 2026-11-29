import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PILARES, pilarDesdeUrl } from "@/components/cerebro/pilares";

describe("Neuronas es la pestaña inicial de Cerebros (CER1128A)", () => {
  it("es el primer pilar, no pide cerebro y sin ?tab= no se cambia de pilar", () => {
    expect(PILARES[0].id).toBe("neuronas");
    expect(PILARES[0].pideCerebro).toBe(false);
    expect(pilarDesdeUrl(null)).toBeNull();
  });

  it("el hub arranca en el pilar de neuronas", () => {
    const hub = fs.readFileSync(path.join(process.cwd(), "src/components/cerebro/cerebro-hub.tsx"), "utf-8");
    expect(hub).toMatch(/useState<Pilar>\("neuronas"\)/);
  });
});
