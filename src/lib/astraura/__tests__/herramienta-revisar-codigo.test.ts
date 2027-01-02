// @vitest-environment jsdom
/**
 * «Revisar código» (Open Code Review): que se ofrezca en el Taller y en el chat, que la
 * encienda su ficha de la Biblioteca y que cada aparato reciba lo que de verdad puede hacer.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ORDENES_REVISION_CODIGO, PAQUETE_REVISION_CODIGO, catalogoDeclarado, planRevisionCodigo, recomendarPara,
} from "@/lib/agentes/taller";
import { HERRAMIENTA_REVISAR_CODIGO } from "@/lib/astraura/chat-herramientas";
import { SKILL_CAPABILITIES, activeCapabilityIds, skillsSystemPrompt } from "@/ai/astraura/skills";
import { INSTALLED_KEY } from "@/lib/library/packages";

const UA = {
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Mobile",
};

function aparato(userAgent: string, maxTouchPoints = 0): void {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("plan por aparato", () => {
  it("cabe en los tres sistemas de escritorio y dice cuánto ocupa", () => {
    for (const s of ["macos", "windows", "linux"] as const) {
      expect(planRevisionCodigo(s).modo).toBe("aqui");
      expect(planRevisionCodigo(s).texto).toContain("65 MB");
    }
  });

  it("en el teléfono manda a otro aparato y explica qué pasa si no lo hay", () => {
    for (const s of ["android", "ios"] as const) {
      expect(planRevisionCodigo(s).modo).toBe("otro-aparato");
      expect(planRevisionCodigo(s).texto).toContain("Si no hay ninguno");
    }
  });

  it("sin saber el aparato no promete que quepa", () => {
    expect(planRevisionCodigo("otro").modo).toBe("comprobar");
  });
});

describe("en el Taller", () => {
  it("entra una vez y sale al pedir una revisión de código", () => {
    expect(catalogoDeclarado().filter((r) => r.id === "os:open-code-review")).toHaveLength(1);
    const ids = recomendarPara(catalogoDeclarado(), "revisión del código de un repositorio git", 3).map((r) => r.id);
    expect(ids).toContain("os:open-code-review");
  });
});

describe("en el chat de Astraura", () => {
  it("espera la misma ficha que crea la aprobación diaria del repositorio", () => {
    // La regla de `ficha_biblioteca` en scripts/puente/repos_nuevos.py: si cambia, la función no se encendería.
    const regla = readFileSync("scripts/puente/repos_nuevos.py", "utf8");
    expect(regla).toContain(`"lib-" + re.sub(r"[^a-z0-9]+", "-", d["repo"].lower()).strip("-")`);
    expect(PAQUETE_REVISION_CODIGO).toBe("lib-" + "alibaba/open-code-review".replace(/[^a-z0-9]+/g, "-"));
  });

  it("la enciende su ficha de la Biblioteca y nada más", () => {
    expect(SKILL_CAPABILITIES.filter((c) => c.id === HERRAMIENTA_REVISAR_CODIGO.id)).toHaveLength(1);
    expect(activeCapabilityIds()).not.toContain("revisar-codigo");
    localStorage.setItem(INSTALLED_KEY, JSON.stringify({ [PAQUETE_REVISION_CODIGO]: { installedAt: 1, version: "1.0", kind: "tool" } }));
    expect(activeCapabilityIds()).toContain("revisar-codigo");
    expect(skillsSystemPrompt(["revisar-codigo"])).toContain(ORDENES_REVISION_CODIGO.archivos);
  });

  it("el texto cambia con el aparato, también en un iPad que se presenta como Mac", () => {
    for (const ua of [UA.mac, UA.windows]) {
      aparato(ua);
      expect(HERRAMIENTA_REVISAR_CODIGO.systemPrompt).toContain("Este ordenador puede");
      expect(HERRAMIENTA_REVISAR_CODIGO.systemPrompt).not.toContain("controlar_neurona");
    }
    for (const [ua, dedos] of [[UA.android, 5], [UA.mac, 5]] as const) {
      aparato(ua, dedos);
      expect(HERRAMIENTA_REVISAR_CODIGO.systemPrompt).toContain("no puede ejecutar");
      expect(HERRAMIENTA_REVISAR_CODIGO.systemPrompt).toContain("controlar_neurona");
    }
  });

  it("cubre también los cambios sin commit, que `--from main` no ve", () => {
    const t = HERRAMIENTA_REVISAR_CODIGO.systemPrompt;
    for (const orden of ["archivosSinCommit", "reglasSinCommit", "cambiosSinCommit"] as const) {
      expect(ORDENES_REVISION_CODIGO[orden]).not.toContain("main");
      expect(t).toContain(`\`${ORDENES_REVISION_CODIGO[orden]}\``);
    }
    expect(t).toContain("los archivos nuevos no salen en ese diff");
  });

  it("no finge ejecutar, pide permiso para instalar y no pide claves", () => {
    const t = HERRAMIENTA_REVISAR_CODIGO.systemPrompt;
    expect(t).toContain("no ejecutas órdenes");
    expect(t).toContain("solo si acepta");
    expect(t).toContain("No pidas claves");
  });
});
