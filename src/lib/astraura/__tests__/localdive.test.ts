// @vitest-environment jsdom
/** Localdive: dónde se puede usar, qué orden se da y que el chat lo ofrece según el aparato. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { SKILL_CAPABILITIES, skillsSystemPrompt } from "@/ai/astraura/skills";
import { catalogoDeclarado, elegirLocaldive, ordenLocaldive, sistemaEscritorio } from "@/lib/agentes/taller";
import { HERRAMIENTA_LOCALDIVE } from "@/lib/astraura/chat-herramientas";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";

function aparato(platform: string, userAgent: string, maxTouchPoints = 0, deviceMemory?: number) {
  vi.stubGlobal("navigator", { platform, userAgent, maxTouchPoints, deviceMemory });
}
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("sistemaEscritorio", () => {
  it("distingue escritorios de móviles que se les parecen", () => {
    expect(sistemaEscritorio("MacIntel", MAC)).toBe("mac");
    expect(sistemaEscritorio("MacIntel", MAC, true)).toBeNull();
    expect(sistemaEscritorio("iPhone", IPHONE)).toBeNull();
    expect(sistemaEscritorio("Win32", "Mozilla/5.0 (Windows NT 10.0)", true)).toBe("windows");
    expect(sistemaEscritorio("Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(sistemaEscritorio("Linux armv8l", "Mozilla/5.0 (Linux; Android 15)")).toBeNull();
    expect(sistemaEscritorio("Linux x86_64", "Mozilla/5.0 (X11; CrOS x86_64)")).toBeNull();
    expect(sistemaEscritorio("desconocida")).toBeNull();
  });
});

describe("elegirLocaldive", () => {
  const movil = { nombre: "iPhone", sistema: null };
  const pc = { nombre: "PC", sistema: "windows" as const };
  it("aquí si cabe, también sin dato de memoria", () => {
    expect(elegirLocaldive(pc, [pc]).donde).toBe("aqui");
    expect(elegirLocaldive({ ...pc, ramGb: 8 }).donde).toBe("aqui");
  });
  it("otro equipo propio si aquí no cabe, y si no hay lo explica", () => {
    expect(elegirLocaldive(movil, [movil, pc])).toMatchObject({ donde: "otro-equipo", equipo: pc });
    expect(elegirLocaldive({ ...pc, ramGb: 4 }, [movil])).toMatchObject({ donde: "ninguno", equipo: null });
    expect(elegirLocaldive({ ...pc, ramGb: 4 }).motivo).toContain("8 GB");
  });
});

describe("ordenLocaldive", () => {
  it("el encargo no puede salirse de las comillas ni colar opciones", () => {
    expect(ordenLocaldive("abre 'x'; rm -rf ~\nls", "mac")).toBe(`localdive do 'abre '\\''x'\\''; rm -rf ~ ls'`);
    expect(ordenLocaldive(`di "a" y ’b`, "windows")).toBe("localdive do 'di ''a'' y ''b'");
    expect(ordenLocaldive("--yolo borra", "linux", true)).toBe("localdive do 'yolo borra' --show");
  });
});

describe("en su sitio", () => {
  it("está una vez en el Taller y en las habilidades del chat", () => {
    expect(catalogoDeclarado().filter((r) => r.id === "os:localdive")).toHaveLength(1);
    expect(SKILL_CAPABILITIES.filter((c) => c.id === "localdive")).toEqual([HERRAMIENTA_LOCALDIVE]);
  });
  it("en una Mac da la orden y avisa de lo que ocupa", () => {
    aparato("MacIntel", MAC);
    const p = skillsSystemPrompt(["localdive"]);
    expect(p).toContain("localdive do 'petición'");
    expect(p).toContain("3.4 GB");
    expect(p).toContain("brew install");
    expect(p).not.toContain("controlar_neurona");
  });
  it("en un móvil lleva al equipo propio más reciente, o dice que no hay", () => {
    aparato("iPhone", IPHONE, 5);
    expect(skillsSystemPrompt(["localdive"])).toContain("Hace falta un equipo tuyo");
    window.localStorage.setItem("starseed.network.devices", JSON.stringify([
      { id: "a", label: "Vieja", platform: "MacIntel", userAgent: MAC, lastSeen: 1 },
      { id: "b", label: "Estudio", platform: "Win32", userAgent: "Windows NT", lastSeen: 2 },
    ]));
    const p = skillsSystemPrompt(["localdive"]);
    expect(p).toContain('[[ACCION: controlar_neurona {"nombre":"Estudio"}]]');
    expect(p).toContain("scoop install localdive");
  });
  it("una Mac remota se confirma, porque un iPad figura igual", () => {
    aparato("iPhone", IPHONE, 5);
    window.localStorage.setItem("starseed.network.devices", JSON.stringify([
      { id: "a", label: "Mac · Safari", platform: "MacIntel", userAgent: MAC, lastSeen: 1 },
    ]));
    expect(skillsSystemPrompt(["localdive"])).toContain("no un iPad");
  });
  it("en Linux pide lo que necesita de verdad", () => {
    aparato("Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)");
    const p = skillsSystemPrompt(["localdive"]);
    for (const t of ["Ollama 0.12.11", "uv o pipx", "X11", "npm install -g localdive"]) expect(p).toContain(t);
    expect(p).not.toContain("no un iPad");
  });
  it("en el servidor no falla", () => {
    vi.stubGlobal("navigator", undefined);
    expect(HERRAMIENTA_LOCALDIVE.systemPrompt).toContain("Ahora no se puede");
  });
});
