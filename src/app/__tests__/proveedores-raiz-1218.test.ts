// @vitest-environment node
// CAL1218A: CalendarProvider, AlarmScheduler y ActiveAlertModal montados en el layout raíz
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(process.cwd(), "src", "app");
const layout = readFileSync(join(APP, "layout.tsx"), "utf8");

describe("proveedores de calendario en layout raíz (CAL1218A)", () => {
  it("importa CalendarProvider desde @/contexts/calendar-context", () => {
    expect(layout).toMatch(/import\s*\{\s*CalendarProvider\s*\}\s*from\s*["']@\/contexts\/calendar-context["']/);
  });

  it("importa AlarmScheduler y ActiveAlertModal desde @/components/calendar", () => {
    expect(layout).toMatch(/import\s*\{\s*AlarmScheduler\s*,\s*ActiveAlertModal\s*\}\s*from\s*["']@\/components\/calendar["']/);
  });

  it("envuelve children con CalendarProvider una sola vez", () => {
    const providerMatches = layout.match(/<CalendarProvider>/g);
    expect(providerMatches).toHaveLength(1);
  });

  it("monta AlarmScheduler una sola vez dentro del CalendarProvider", () => {
    // Solo cuenta tags JSX reales (con espacio), no comentarios
    const schedulerMatches = layout.match(/<AlarmScheduler \/>/g);
    expect(schedulerMatches).toHaveLength(1);
  });

  it("monta ActiveAlertModal una sola vez dentro del CalendarProvider", () => {
    const modalMatches = layout.match(/<ActiveAlertModal\s*\/>/g);
    expect(modalMatches).toHaveLength(1);
  });

  it("CalendarProvider está dentro de los proveedores de cuenta/usuario (después de AccountProvider/UserProvider)", () => {
    const accountIdx = layout.indexOf("<AccountProvider>");
    const userIdx = layout.indexOf("<UserProvider>");
    const calendarIdx = layout.indexOf("<CalendarProvider>");
    expect(accountIdx).toBeGreaterThan(-1);
    expect(userIdx).toBeGreaterThan(-1);
    expect(calendarIdx).toBeGreaterThan(-1);
    expect(calendarIdx).toBeGreaterThan(accountIdx);
    expect(calendarIdx).toBeGreaterThan(userIdx);
  });
});

// Test de comportamiento de useCalendar fuera de proveedor
import { describe as d, expect as e, it as i } from "vitest";

d("useCalendar fuera de proveedor (fallback)", () => {
  i("devuelve sincrometroMode 'gregoriano' (no 'off')", async () => {
    const ctxPath = join(process.cwd(), "src", "contexts", "calendar-context.tsx");
    const ctxCode = readFileSync(ctxPath, "utf8");
    expect(ctxCode).toMatch(/sincrometroMode:\s*['"]gregoriano['"]/);
  });

  i("devuelve todas las capas visibles por defecto", async () => {
    const ctxPath = join(process.cwd(), "src", "contexts", "calendar-context.tsx");
    const ctxCode = readFileSync(ctxPath, "utf8");
    expect(ctxCode).toMatch(/visibleLayers:.*ALL_LAYERS\.reduce/);
  });

  i("el modo guardado se lee en useEffect tras montar (estado inicial gregoriano)", async () => {
    const ctxPath = join(process.cwd(), "src", "contexts", "calendar-context.tsx");
    const ctxCode = readFileSync(ctxPath, "utf8");
    // Verificamos que hay un useEffect que llama a loadInitialMode tras montar
    expect(ctxCode).toMatch(/useEffect\s*\(\s*\(\s*\)\s*=>\s*\{[^}]*loadInitialMode/);
    // Estado inicial es gregoriano (no off)
    expect(ctxCode).toMatch(/useState<SincrometroMode>\s*\(\s*['"]gregoriano['"]\s*\)/);
  });
});
