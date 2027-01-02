import { beforeEach, describe, expect, it, vi } from "vitest";
import { antesDeActualizar, clienteFalso, red, reiniciarBase, tablas } from "./base-falsa";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => clienteFalso }));

import { listMemoryFiles, saveMemoryFile, updateMemoryContent } from "@/lib/cerebro/memory-files";
import { assembleBrainBundle, getBrain, saveBrain } from "@/lib/brains/brains";
import { activarCifrado, cambiarAlcance, cambiarContrasena, desbloquear, estadoCifrado, prepararLlave, quitarCifrado, reconciliar } from "../activar";
import { _reiniciarCifradoCerebros, abrirTexto, estaCerrada, formaGuardada, leerCifrado, olvidarConfiguracion, type AlcanceCifrado } from "../cerebros";
import { _reiniciarLlavero } from "../llavero";
import { esCifrado, leerCabecera } from "../nucleo.mjs";
import { prepararSalida } from "../salida";

const FRASE = "una frase larga de prueba";
const B = "b1";
const fila = (nombre: string) => tablas.brain_memory_files.find((f) => f.name === nombre)!;
const textoDe = (nombre: string) => String(fila(nombre).content);
/** Otra neurona: la misma nube, sin ninguna llave abierta ni nada recordado. */
const otraNeurona = () => { _reiniciarLlavero(); _reiniciarCifradoCerebros(); };

async function poner(alcance: AlcanceCifrado = { tipo: "todo" }, publicar = false) {
  const p = await prepararLlave(FRASE);
  const r = await activarCifrado(B, p, { contrasena: FRASE, alcance, publicar, recordar: false });
  return { p, r };
}

beforeEach(() => {
  reiniciarBase();
  otraNeurona();
  tablas.brains.push({ id: B, owner: "yo", name: "Mío", scope: "account", config: { otro: 1 } });
  for (const [name, content] of [["soul.md", "mi alma"], ["dream.md", "mi sueño"], ["nota.md", ""]]) {
    tablas.brain_memory_files.push({ id: `f-${name}`, owner: "yo", brain_id: B, name, content, meta: {}, server_config: {}, source: "starseed", sync: true, updated_at: "t0" });
  }
});

describe("poner el cifrado", () => {
  it("cifra todo en la nube y las pantallas siguen leyendo el texto", async () => {
    const { r } = await poner();
    expect(r).toMatchObject({ ok: true, pendientes: 0 });
    for (const n of ["soul.md", "dream.md", "nota.md"]) expect(esCifrado(textoDe(n))).toBe(true);
    expect(textoDe("soul.md")).not.toContain("mi alma");
    expect((await listMemoryFiles(B)).map((f) => f.content).sort()).toEqual(["", "mi alma", "mi sueño"]);
    expect((tablas.brains[0].config as Record<string, unknown>).otro).toBe(1);
    expect(await estadoCifrado(B)).toMatchObject({ abierto: true, pendientes: 0, ajenos: 0 });
  });

  it("lo nuevo y lo editado se guardan cifrados", async () => {
    await poner();
    expect((await saveMemoryFile({ brain_id: B, name: "nueva.md", content: "secreto nuevo" }))?.content).toBe("secreto nuevo");
    expect(await updateMemoryContent("f-soul.md", "alma cambiada")).toBe(true);
    expect(esCifrado(textoDe("nueva.md")) && esCifrado(textoDe("soul.md"))).toBe(true);
    expect((await listMemoryFiles(B)).find((f) => f.name === "soul.md")?.content).toBe("alma cambiada");
  });

  it("solo una capa: lo demás queda en claro, y cambiar el alcance lo pone al día", async () => {
    await poner({ tipo: "capas", ids: ["soul"] });
    expect(esCifrado(textoDe("soul.md"))).toBe(true);
    expect(textoDe("dream.md")).toBe("mi sueño");
    expect((await cambiarAlcance(B, { tipo: "capas", ids: ["dream"] })).ok).toBe(true);
    expect(textoDe("soul.md")).toBe("mi alma");
    expect(esCifrado(textoDe("dream.md"))).toBe(true);
  });

  it("si otra neurona guarda a la vez, no se pierde su cambio", async () => {
    let una = true;
    antesDeActualizar.fn = (tabla, cambios) => {
      if (una && tabla === "brain_memory_files" && esCifrado(cambios.content)) {
        una = false;
        Object.assign(fila("soul.md"), { content: "cambio de otra neurona", updated_at: "t9" });
      }
    };
    expect((await poner()).r.ok).toBe(true);
    expect((await listMemoryFiles(B)).find((f) => f.name === "soul.md")?.content).toBe("cambio de otra neurona");
  });

  it("si se corta, nada sale fuera y «Terminar» sigue donde se quedó", async () => {
    antesDeActualizar.fn = (tabla, cambios) => { if (tabla === "brain_memory_files" && esCifrado(cambios.content)) throw new Error("corte"); };
    const { r } = await poner();
    expect(r).toMatchObject({ ok: false, pendientes: 3 });
    expect(await prepararSalida({ id: B })).toBe(3);
    antesDeActualizar.fn = null;
    expect((await reconciliar(B)).ok).toBe(true);
    expect(await prepararSalida({ id: B })).toBe(0);
  });
});

describe("cerrado en otra neurona", () => {
  it("no enseña el cifrado, no deja escribir encima y se abre con la contraseña o el código", async () => {
    const { p } = await poner();
    const antes = textoDe("soul.md");
    for (const secreto of [FRASE, p.codigo]) {
      otraNeurona();
      const alma = (await listMemoryFiles(B)).find((f) => f.name === "soul.md")!;
      expect(alma.content).toBe("");
      expect(estaCerrada(alma)).toBe(true);
      expect(await updateMemoryContent(alma.id, "borrón")).toBe(false);
      expect(await saveMemoryFile({ ...alma, content: "borrón" })).toBeNull();
      expect(await saveMemoryFile({ brain_id: B, name: "otra.md", content: "en claro" })).toBeNull();
      expect(textoDe("soul.md")).toBe(antes);
      expect(await desbloquear([alma.cifrado!], "no es esta frase", false)).toMatchObject({ abiertos: 0 });
      expect(await desbloquear([alma.cifrado!], secreto, false)).toMatchObject({ abiertos: 1 });
      expect((await listMemoryFiles(B)).find((f) => f.name === "soul.md")?.content).toBe("mi alma");
    }
  });

  it("tampoco se escribe a ciegas sin haberla leído antes", async () => {
    await poner();
    otraNeurona();
    const antes = textoDe("soul.md");
    expect(await updateMemoryContent("f-soul.md", "borrón")).toBe(false);
    expect(textoDe("soul.md")).toBe(antes);
  });

  it("sin red no se escribe en la nube; la copia de este aparato va cifrada", async () => {
    await poner();
    const f = (await listMemoryFiles(B)).find((x) => x.name === "soul.md")!;
    olvidarConfiguracion(B);
    red.caida = true;
    expect((await formaGuardada(f, "sin red")).ok).toBe(false);
    const local = await formaGuardada(f, "sin red", false);
    expect(local.ok && esCifrado(local.content)).toBe(true);
    expect(local.ok && (await abrirTexto(local.content, B))).toBe("sin red");
  });

  it("una memoria dañada se marca y se conserva", async () => {
    await poner();
    const lineas = textoDe("soul.md").split("\n");
    lineas[2] = (lineas[2][0] === "A" ? "B" : "A") + lineas[2].slice(1);
    fila("soul.md").content = lineas.join("\n");
    const alma = (await listMemoryFiles(B)).find((f) => f.name === "soul.md")!;
    expect(alma.cifrado?.estado).toBe("danado");
    expect(await updateMemoryContent(alma.id, "borrón")).toBe(false);
  });
});

describe("contraseña, publicación y quitar", () => {
  it("cambiar la contraseña deja de aceptar la antigua en todos los archivos", async () => {
    const { p } = await poner();
    otraNeurona();
    expect((await cambiarContrasena(B, "no es esta frase", "la segunda frase larga")).ok).toBe(false);
    const r = await cambiarContrasena(B, p.codigo, "la segunda frase larga");
    expect(r).toMatchObject({ ok: true, pendientes: 0 });
    expect(r.codigo).not.toBe(p.codigo);
    otraNeurona();
    const marca = leerCabecera(textoDe("soul.md"))!;
    expect((await desbloquear([marca], FRASE, false)).abiertos).toBe(0);
    expect((await desbloquear([marca], p.codigo, false)).abiertos).toBe(0);
    expect((await desbloquear([marca], "la segunda frase larga", false)).abiertos).toBe(1);
  });

  it("con la llave publicada se abre sin contraseña, y la llave no va en las copias", async () => {
    await poner({ tipo: "todo" }, true);
    otraNeurona();
    expect((await listMemoryFiles(B)).find((f) => f.name === "soul.md")?.content).toBe("mi alma");
    const publica = leerCifrado(tablas.brains[0].config)!.clavePublica!;
    expect(publica).toBeTruthy();
    expect(textoDe("soul.md")).not.toContain(publica);
    const paquete = JSON.stringify(await assembleBrainBundle(B));
    expect(paquete).toContain("Mío");
    expect(paquete).not.toContain(publica);
  });

  it("quitarlo devuelve todo a claro y limpia la configuración", async () => {
    await poner();
    expect((await quitarCifrado(B)).ok).toBe(true);
    expect([textoDe("soul.md"), textoDe("dream.md"), textoDe("nota.md")]).toEqual(["mi alma", "mi sueño", ""]);
    expect(tablas.brains[0].config).toEqual({ otro: 1 });
  });

  it("si no se pueden leer las memorias, no dice que lo quitó ni borra la configuración", async () => {
    await poner();
    red.fallaLeer = "brain_memory_files";
    expect((await quitarCifrado(B)).ok).toBe(false);
    expect(leerCifrado(tablas.brains[0].config)).not.toBeNull();
    red.fallaLeer = undefined;
    expect((await reconciliar(B)).ok).toBe(true);
    expect(textoDe("soul.md")).toBe("mi alma");
  });

  it("si no se puede comprobar lo que falta por cifrar, no sale ninguna copia", async () => {
    await poner();
    red.fallaLeer = "brain_memory_files";
    await expect(prepararSalida({ id: B })).rejects.toThrow();
  });

  it("guardar otros ajustes con una copia vieja del cerebro no borra el cifrado", async () => {
    const viejo = (await getBrain(B))!;
    await poner();
    await saveBrain({ ...viejo, config: { otro: 2 } });
    const config = tablas.brains[0].config as Record<string, unknown>;
    expect(config.otro).toBe(2);
    expect(leerCifrado(config)?.activo).toBe(true);
  });
});
