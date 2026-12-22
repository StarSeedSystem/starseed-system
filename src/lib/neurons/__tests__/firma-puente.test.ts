/** Pruebas de la firma del puente local de una neurona (PTE1222A). */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  CABECERA_FIRMA_PUENTE,
  CABECERA_NEURONA,
  CABECERA_T,
  firmaDePeticion,
  firmarPuente,
  verificarPuente,
  type DatosFirmaPuente,
} from "../firma-puente";

// Los secretos se crean en ejecución: ningún valor con forma de clave vive en el repositorio.
const secreto = randomBytes(24).toString("hex");
const T = 1_800_000_000;
const AHORA = T * 1000;
const datos = {
  neuronId: randomUUID(),
  ruta: "/api/neurons/hermione/sync-chats",
  cuerpo: JSON.stringify({ saludo: "señal ñandú" }),
  t: T,
};
const firma = firmarPuente(datos, secreto);

describe("firmarPuente", () => {
  it("es el HMAC-SHA256 hexadecimal de t.ruta.neurona.sha256(cuerpo)", () => {
    const huella = createHash("sha256").update(datos.cuerpo, "utf8").digest("hex");
    const texto = `${T}.${datos.ruta}.${datos.neuronId}.${huella}`;
    expect(firma).toBe(createHmac("sha256", secreto).update(texto).digest("hex"));
    expect(firma).toMatch(/^[0-9a-f]{64}$/);
  });

  it("da lo mismo con el cuerpo en texto o en bytes", () => {
    const cuerpo = new TextEncoder().encode(datos.cuerpo);
    expect(firmarPuente({ ...datos, cuerpo }, secreto)).toBe(firma);
  });

  it("no firma sin secreto", () => {
    expect(firmarPuente(datos, "")).toBe("");
  });
});

describe("verificarPuente", () => {
  it("acepta la firma correcta", () => {
    expect(verificarPuente(datos, firma, secreto, AHORA)).toBe(true);
  });

  it.each<[string, Partial<DatosFirmaPuente>]>([
    ["neurona", { neuronId: randomUUID() }],
    ["ruta", { ruta: "/api/otra" }],
    ["cuerpo", { cuerpo: "{}" }],
    ["instante", { t: T + 1 }],
  ])("rechaza si cambia: %s", (_campo, cambio) => {
    expect(verificarPuente({ ...datos, ...cambio }, firma, secreto, AHORA)).toBe(false);
  });

  it("caduca a los 300 s, hacia el pasado y hacia el futuro", () => {
    for (const s of [300, -300]) {
      expect(verificarPuente(datos, firma, secreto, AHORA + s * 1000)).toBe(true);
    }
    for (const s of [301, -301]) {
      expect(verificarPuente(datos, firma, secreto, AHORA + s * 1000)).toBe(false);
    }
  });

  it("con el secreto vacío siempre es falso, aunque la firma se haga con ese vacío", () => {
    const huella = createHash("sha256").update(datos.cuerpo).digest("hex");
    const conVacio = createHmac("sha256", "")
      .update(`${T}.${datos.ruta}.${datos.neuronId}.${huella}`)
      .digest("hex");
    expect(verificarPuente(datos, conVacio, "", AHORA)).toBe(false);
    expect(verificarPuente(datos, "", "", AHORA)).toBe(false);
    expect(verificarPuente(datos, firma, undefined, AHORA)).toBe(false);
  });

  it("rechaza otro secreto y firmas mal formadas sin lanzar", () => {
    expect(verificarPuente(datos, firma, randomBytes(24).toString("hex"), AHORA)).toBe(false);
    for (const mala of ["", null, firma.slice(2), `${firma}00`, "z".repeat(64), "ñ".repeat(64)]) {
      expect(verificarPuente(datos, mala, secreto, AHORA)).toBe(false);
    }
  });

  it("rechaza instantes que no son segundos enteros", () => {
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY, T + 0.5]) {
      const f = firmarPuente({ ...datos, t }, secreto);
      expect(verificarPuente({ ...datos, t }, f, secreto, AHORA)).toBe(false);
    }
  });

  it("no deja mover texto de la ruta al id de la neurona", () => {
    const original = { ...datos, ruta: "/api/a.b", neuronId: "c" };
    const f = firmarPuente(original, secreto);
    expect(verificarPuente(original, f, secreto, AHORA)).toBe(true);
    expect(verificarPuente({ ...original, ruta: "/api/a", neuronId: "b.c" }, f, secreto, AHORA)).toBe(false);
  });
});

describe("firmaDePeticion", () => {
  const pedir = (cambios: Record<string, string | null> = {}, ruta = datos.ruta) => {
    const headers = new Headers({
      [CABECERA_NEURONA]: datos.neuronId,
      [CABECERA_T]: String(T),
      [CABECERA_FIRMA_PUENTE]: firma,
    });
    for (const [nombre, valor] of Object.entries(cambios)) {
      if (valor === null) headers.delete(nombre);
      else headers.set(nombre, valor);
    }
    return new Request(`https://os.example${ruta}`, { method: "POST", headers });
  };
  const opciones = { secreto, ahoraMs: AHORA };

  it("usa las cabeceras acordadas y devuelve la neurona verificada", () => {
    expect([CABECERA_NEURONA, CABECERA_T, CABECERA_FIRMA_PUENTE]).toEqual([
      "x-starseed-neurona",
      "x-starseed-t",
      "x-starseed-firma",
    ]);
    expect(firmaDePeticion(pedir(), datos.cuerpo, opciones)).toBe(datos.neuronId);
  });

  it("devuelve null si falta o no vale cualquier cabecera", () => {
    for (const nombre of [CABECERA_NEURONA, CABECERA_T, CABECERA_FIRMA_PUENTE]) {
      expect(firmaDePeticion(pedir({ [nombre]: null }), datos.cuerpo, opciones)).toBeNull();
    }
    for (const t of ["", "ayer", `${T}.0`, "0x10", `-${T}`]) {
      expect(firmaDePeticion(pedir({ [CABECERA_T]: t }), datos.cuerpo, opciones)).toBeNull();
    }
    expect(firmaDePeticion(pedir({ [CABECERA_NEURONA]: randomUUID() }), datos.cuerpo, opciones)).toBeNull();
  });

  it("devuelve null con otro cuerpo, otra ruta, parámetros añadidos o sin secreto", () => {
    expect(firmaDePeticion(pedir(), "{}", opciones)).toBeNull();
    expect(firmaDePeticion(pedir({}, "/api/otra"), datos.cuerpo, opciones)).toBeNull();
    expect(firmaDePeticion(pedir({}, `${datos.ruta}?todo=1`), datos.cuerpo, opciones)).toBeNull();
    expect(firmaDePeticion(pedir(), datos.cuerpo, { ...opciones, secreto: "" })).toBeNull();
  });
});
