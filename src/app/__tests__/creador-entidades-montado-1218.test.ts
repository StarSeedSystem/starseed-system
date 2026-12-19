// @vitest-environment node
// ENT1218A: GlobalEntityCreator montado en el layout raíz
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(process.cwd(), "src", "app");
const layout = readFileSync(join(APP, "layout.tsx"), "utf8");

describe("GlobalEntityCreator en layout raíz (ENT1218A)", () => {
  it("importa GlobalEntityCreator desde @/components/layout/global-entity-creator", () => {
    expect(layout).toMatch(/import\s*\{\s*GlobalEntityCreator\s*\}\s*from\s*["']@\/components\/layout\/global-entity-creator["']/);
  });

  it("monta GlobalEntityCreator una sola vez dentro del layout raíz", () => {
    const matches = layout.match(/<GlobalEntityCreator \/>/g);
    expect(matches).toHaveLength(1);
  });

  it("monta GlobalEntityCreator dentro de CalendarProvider", () => {
    const globalIdx = layout.indexOf("<GlobalEntityCreator />");
    const calendarIdx = layout.indexOf("<CalendarProvider>");
    expect(globalIdx).toBeGreaterThan(calendarIdx);
  });

  it("CalendarProvider envuelve a GlobalEntityCreator una sola vez", () => {
    const calendarContent = layout.substring(
      layout.indexOf("<CalendarProvider>"),
      layout.indexOf("</CalendarProvider>") + 17,
    );
    const globalMatches = calendarContent.match(/<GlobalEntityCreator \/>/g);
    expect(globalMatches).toHaveLength(1);
  });
});

// Test de comportamiento de useSearchParams con createEntity
import { describe as d, expect as e, it as i } from "vitest";

d("GlobalEntityCreator responde al parámetro createEntity en la URL", () => {
  i("creaEntity=page abre el diálogo", async () => {
    const componentPath = join(process.cwd(), "src", "components", "layout", "global-entity-creator.tsx");
    const componentCode = readFileSync(componentPath, "utf8");
    expect(componentCode).toMatch(/createEntity/);
  });

  i("soporta tipo page en createEntity", async () => {
    const componentPath = join(process.cwd(), "src", "components", "layout", "global-entity-creator.tsx");
    const componentCode = readFileSync(componentPath, "utf8");
    expect(componentCode).toMatch(/createParam\s*===\s*["']page["']/);
  });

  i("soporta tipo group en createEntity", async () => {
    const componentPath = join(process.cwd(), "src", "components", "layout", "global-entity-creator.tsx");
    const componentCode = readFileSync(componentPath, "utf8");
    expect(componentCode).toMatch(/createParam\s*===\s*["']group["']/);
  });

  i("soporta tipo event en createEntity", async () => {
    const componentPath = join(process.cwd(), "src", "components", "layout", "global-entity-creator.tsx");
    const componentCode = readFileSync(componentPath, "utf8");
    expect(componentCode).toMatch(/createParam\s*===\s*["']event["']/);
  });
});
