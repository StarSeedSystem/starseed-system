/**
 * Skill coop-qa · integración en el flujo del enjambre (CAP-skill-coop-qa-usob).
 *
 * La skill es documentación, pero se prueba como cualquier entregable: el README existe,
 * enseña un ejemplo que corre y cumple lo que promete (convergencia entre dos clientes y
 * un gemelo mutante que la comprobación debe cazar). Sin red y sin tocar el enjambre vivo.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { fusionarEstados, type ElementoSala, type EstadoSala } from "@/lib/salas/sincronia-sala";

const RAIZ = path.resolve(__dirname, "../../../..");
const RUTA_README = path.join(RAIZ, ".agent", "skills", "coop-qa", "README.md");

/** Un estado de sala pequeño: sirve de cliente aislado en los ejemplos. */
function estadoDeNota(dispositivo: string, actualizadoEn: number): EstadoSala {
  const nota: ElementoSala = {
    id: "nota",
    tipo: "nota",
    datos: { texto: "hola" },
    actualizadoEn,
    porDispositivo: dispositivo,
  };
  return { salaId: "sala-demo", reloj: actualizadoEn, elementos: { nota } };
}

/** El error que coop-qa caza: aplicar lo remoto siempre, sin regla de desempate. */
function fusionIngenua(local: EstadoSala, remoto: EstadoSala): EstadoSala {
  return {
    salaId: local.salaId,
    elementos: { ...local.elementos, ...remoto.elementos },
    reloj: Math.max(local.reloj, remoto.reloj),
  };
}

describe("coop-qa · el README que usa el enjambre", () => {
  it("objeción 1: el entregable existe y su ejemplo converge entre dos clientes", () => {
    expect(existsSync(RUTA_README), "falta .agent/skills/coop-qa/README.md").toBe(true);
    const texto = readFileSync(RUTA_README, "utf8");
    expect(texto).toContain("## Ejemplo de uso");
    expect(texto).toContain("src/lib/salas/sincronia-sala.ts");
    expect(texto).toContain("npx vitest run");

    const anfitrion = estadoDeNota("dispositivo-anfitrion", 1);
    const invitado = estadoDeNota("dispositivo-invitado", 2);
    const enAnfitrion = fusionarEstados(anfitrion, invitado, "dispositivo-anfitrion").resultado;
    const enInvitado = fusionarEstados(invitado, anfitrion, "dispositivo-invitado").resultado;

    expect(enAnfitrion.elementos).toEqual(enInvitado.elementos);
    expect(enAnfitrion.elementos.nota?.actualizadoEn).toBe(2);
  });

  it("objeción 2: progreso.json no exime, y el gemelo mutante hace fallar la comprobación", () => {
    const texto = readFileSync(RUTA_README, "utf8");
    expect(texto).toContain("progreso.json");
    expect(texto).toMatch(/no exime/);
    expect(texto).toMatch(/gemelo mutante/i);

    const anfitrion = estadoDeNota("dispositivo-anfitrion", 2);
    const invitado = estadoDeNota("dispositivo-invitado", 1);
    const enAnfitrion = fusionIngenua(anfitrion, invitado);
    const enInvitado = fusionIngenua(invitado, anfitrion);

    expect(enAnfitrion.elementos).not.toEqual(enInvitado.elementos);
    expect(enAnfitrion.elementos.nota?.actualizadoEn).toBe(1);
    expect(enInvitado.elementos.nota?.actualizadoEn).toBe(2);
  });
});
