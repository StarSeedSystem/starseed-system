import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const leer = (f: string) => readFileSync(path.join(process.cwd(), "src/components/ui", `${f}.tsx`), "utf8");
const maxZ = (t: string) => Math.max(...[...t.matchAll(/(?<![\w-])z-(?:\[(\d+)\]|(\d+))/g)].map((m) => Number(m[1] ?? m[2])));

describe("los desplegables se ven por encima de las ventanas", () => {
  const ventana = maxZ(leer("dialog"));
  it.each(["select", "popover", "dropdown-menu", "tooltip", "menubar"])("%s", (f) => {
    expect(maxZ(leer(f))).toBeGreaterThan(ventana);
  });
});
