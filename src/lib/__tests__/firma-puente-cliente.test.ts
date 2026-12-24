/**
 * Pruebas de la firma del puente en el lado cliente (PNT1222A).
 * Cada caso firma con el `.mjs` del puente y verifica con el módulo del servidor:
 * si uno de los dos cambia el algoritmo sin el otro, esta prueba falla.
 */
import { describe, expect, it } from "vitest";
import { cabecerasFirmaPuente } from "../../../scripts/firma-puente-cliente.lib.mjs";
import {
  CABECERA_FIRMA_PUENTE,
  CABECERA_NEURONA,
  CABECERA_T,
  CADUCIDAD_FIRMA_S,
  firmaDePeticion,
  verificarPuente,
} from "../neurons/firma-puente";

/** Valor falso, solo para pruebas. */
const SECRETO = "sgp_prueba0_no_es_una_clave";
const AHORA_MS = 1_800_000_000_999;
const RUTA = "/api/neurons/hermione/sync-capabilities?modo=completo";
const NEURONA = "neurona_prueba-1";
const CUERPO = JSON.stringify({ capacidades: ["voz", "visión"], activa: true });

function firmar(cambios: Partial<Parameters<typeof cabecerasFirmaPuente>[0]> = {}): Record<string, string> {
  const cabeceras = cabecerasFirmaPuente({
    neuronId: NEURONA,
    ruta: RUTA,
    cuerpo: CUERPO,
    secreto: SECRETO,
    ahoraMs: AHORA_MS,
    ...cambios,
  });
  if (!cabeceras) throw new Error("se esperaban cabeceras");
  return { ...cabeceras };
}

/** Lo que ve el servidor cuando le llega la petición. */
function recibir(headers: Record<string, string>, cuerpo = CUERPO, ruta = RUTA, ahoraMs = AHORA_MS): string | null {
  const peticion = { headers: new Headers(headers), url: `https://os.prueba${ruta}` };
  return firmaDePeticion(peticion, cuerpo, { secreto: SECRETO, ahoraMs });
}

describe("cabecerasFirmaPuente · el servidor acepta lo que firma el cliente", () => {
  it("devuelve la neurona que firma", () => {
    expect(recibir(firmar())).toBe(NEURONA);
  });

  it("vale también sin cuerpo", () => {
    expect(recibir(firmar({ cuerpo: "" }), "")).toBe(NEURONA);
  });

  it("firma los mismos campos que comprueba verificarPuente, con t en segundos enteros", () => {
    const cabeceras = firmar();
    expect(cabeceras[CABECERA_T]).toBe("1800000000");
    const datos = { neuronId: NEURONA, ruta: RUTA, cuerpo: CUERPO, t: 1_800_000_000 };
    expect(verificarPuente(datos, cabeceras[CABECERA_FIRMA_PUENTE], SECRETO, AHORA_MS)).toBe(true);
  });
});

describe("cabecerasFirmaPuente · el servidor rechaza lo alterado o caducado", () => {
  it("cuerpo cambiado en un byte", () => {
    expect(recibir(firmar(), CUERPO.replace("voz", "vos"))).toBeNull();
  });

  it("otra ruta u otros parámetros", () => {
    expect(recibir(firmar(), CUERPO, "/api/neurons/otra?modo=completo")).toBeNull();
    expect(recibir(firmar(), CUERPO, RUTA.replace("completo", "parcial"))).toBeNull();
  });

  it("vale a los 300 s y caduca a los 301 s", () => {
    const vieja = (s: number) => firmar({ ahoraMs: AHORA_MS - s * 1000 });
    expect(recibir(vieja(CADUCIDAD_FIRMA_S))).toBe(NEURONA);
    expect(recibir(vieja(301))).toBeNull();
  });
});

describe("cabecerasFirmaPuente · forma y datos no válidos", () => {
  const base = { ruta: RUTA, cuerpo: CUERPO, ahoraMs: AHORA_MS };

  it("sin secreto devuelve null", () => {
    expect(cabecerasFirmaPuente({ ...base, neuronId: NEURONA, secreto: undefined })).toBeNull();
    expect(cabecerasFirmaPuente({ ...base, neuronId: NEURONA, secreto: "" })).toBeNull();
  });

  it("solo lleva las tres cabeceras y ninguna contiene el secreto", () => {
    const cabeceras = firmar();
    expect(Object.keys(cabeceras).sort()).toEqual([CABECERA_FIRMA_PUENTE, CABECERA_NEURONA, CABECERA_T].sort());
    for (const valor of Object.values(cabeceras)) expect(valor).not.toContain(SECRETO);
  });

  it("neurona con punto, vacía o demasiado larga devuelve null", () => {
    for (const neuronId of ["neurona.1", "", "a".repeat(129)]) {
      expect(cabecerasFirmaPuente({ ...base, neuronId, secreto: SECRETO })).toBeNull();
    }
  });
});
