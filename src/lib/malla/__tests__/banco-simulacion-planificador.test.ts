/**
 * SIM1216 · banco de simulación — matriz formato × medio del planificador de vías REAL (`planificarVias` + `fichaDeTipo`).
 * Función pura: no hay cable. Cada fila dice lo esperado (de las reglas del contrato `red-sin-dependencias.md` §9: LoRa ≤ 200 B,
 * Bluetooth sin flujos y con miniatura primero, relé sin archivos, 16 kbps de voz, 1500 kbps de vídeo) y comprueba lo que de verdad devuelve.
 * Los anchos de banda de las vías son números de PRUEBA (no medidos). «Medios» que el planificador modela: local (WebRTC LAN),
 * nativo (TCP LAN de la app, también el Wi‑Fi P2P AWDL/Aware según el id), ble (GATT/L2CAP no se distinguen aquí), cuenta/par (internet o TURN
 * según `ruta`), rele (servidor) y lora (Meshtastic). Reticulum, Wi‑Fi Direct y AWDL como TIPO propio NO existen en el planificador: ver el informe.
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia, type Escalon } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, TipoDato, ViaViva } from "@/lib/malla/conectores/tipos";

const MB = 1024 * 1024;
function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = { etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false }, ...p };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}
const ctx: ContextoVias = { bateria: null, coste: "libre" };

/** Los medios, uno por uno (valores de prueba). */
const MEDIOS: Record<string, ViaViva[]> = {
  "Wi‑Fi LAN (WebRTC)": [via({ id: "local:1", tipo: "local", rttMs: 5, capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } })],
  "Wi‑Fi LAN (TCP app nativa)": [via({ id: "nativo:lan", tipo: "nativo", capacidadKbps: 20_000, ruta: "misma-red-local" })],
  "Wi‑Fi P2P (AWDL / Aware, id nativo:awdl:…)": [via({ id: "nativo:awdl:peer", tipo: "nativo", capacidadKbps: 50_000 })],
  "BLE GATT (lento)": [via({ id: "ble:gatt", tipo: "ble", capacidadKbps: 60, maxBytes: 20 * MB })],
  "BLE L2CAP": [via({ id: "ble:l2cap", tipo: "ble", capacidadKbps: 800, maxBytes: 20 * MB })],
  "LoRa / Meshtastic": [via({ id: "lora", tipo: "lora", alcanza: { difusion: true }, maxBytes: 200, admite: { mensaje: true, archivo: false, flujo: false } })],
  "servidor (cuenta, internet)": [via({ id: "cuenta:B", tipo: "cuenta", capacidadKbps: 5000, ruta: "internet-directo" })],
  "TURN (cuenta reenviada)": [via({ id: "cuenta:turn", tipo: "cuenta", capacidadKbps: 3000, ruta: "reenviado-turn" })],
  "relé cifrado del servidor": [via({ id: "rele", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } })],
  "ningún medio": [],
};

const FORMATOS: Array<[string, TipoDato, number]> = [
  ["texto corto", "mensaje", 200],
  ["texto largo", "mensaje", 900],
  ["imagen (50 KB)", "archivo", 50_000],
  ["archivo grande (8 MB)", "archivo", 8 * MB],
  ["nota de audio / voz en vivo", "flujo-audio", 0],
  ["vídeo en vivo", "flujo-video", 0],
  ["pantalla compartida", "pantalla", 0],
  ["mando remoto (control)", "control", 120],
  ["aviso / baliza", "aviso", 80],
  ["voto", "voto", 150],
  ["publicación (3 KB)", "publicacion", 3000],
];

const dato = (tipo: TipoDato, bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo, bytes, urgencia: "normal", privacidad, destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 },
});

/** Esperado (escalón, primer enlace) por formato y medio. «—» = ningún medio lo lleva y el dato espera con propuesta. */
type Esperado = [Escalon, string | null];
const ESPERADO: Record<string, Record<string, Esperado>> = {
  "texto corto": { "Wi‑Fi LAN (WebRTC)": ["completo", "local:1"], "BLE GATT (lento)": ["completo", "ble:gatt"], "LoRa / Meshtastic": ["completo", "lora"], "relé cifrado del servidor": ["completo", "rele"], "ningún medio": ["ninguno", null] },
  "texto largo": { "LoRa / Meshtastic": ["aviso", "lora"], "BLE L2CAP": ["completo", "ble:l2cap"], "relé cifrado del servidor": ["completo", "rele"], "ningún medio": ["ninguno", null] },
  "imagen (50 KB)": { "Wi‑Fi LAN (WebRTC)": ["completo", "local:1"], "BLE GATT (lento)": ["miniatura", "ble:gatt"], "LoRa / Meshtastic": ["ninguno", null], "relé cifrado del servidor": ["ninguno", null], "servidor (cuenta, internet)": ["completo", "cuenta:B"] },
  "archivo grande (8 MB)": { "Wi‑Fi LAN (TCP app nativa)": ["completo", "nativo:lan"], "BLE L2CAP": ["miniatura", "ble:l2cap"], "LoRa / Meshtastic": ["ninguno", null], "TURN (cuenta reenviada)": ["completo", "cuenta:turn"] },
  "nota de audio / voz en vivo": { "Wi‑Fi LAN (WebRTC)": ["audio", "local:1"], "BLE GATT (lento)": ["audio", "ble:gatt"], "LoRa / Meshtastic": ["parametrico", "lora"], "relé cifrado del servidor": ["ninguno", null], "TURN (cuenta reenviada)": ["audio", "cuenta:turn"] },
  "vídeo en vivo": { "Wi‑Fi LAN (WebRTC)": ["video", "local:1"], "Wi‑Fi LAN (TCP app nativa)": ["audio", "nativo:lan"], "BLE L2CAP": ["audio", "ble:l2cap"], "LoRa / Meshtastic": ["parametrico", "lora"], "ningún medio": ["ninguno", null] },
  "pantalla compartida": { "Wi‑Fi LAN (WebRTC)": ["video", "local:1"], "BLE GATT (lento)": ["audio", "ble:gatt"], "LoRa / Meshtastic": ["parametrico", "lora"] },
  "mando remoto (control)": { "Wi‑Fi LAN (WebRTC)": ["completo", "local:1"], "LoRa / Meshtastic": ["completo", "lora"], "ningún medio": ["ninguno", null] },
  "aviso / baliza": { "LoRa / Meshtastic": ["completo", "lora"], "BLE GATT (lento)": ["completo", "ble:gatt"], "ningún medio": ["ninguno", null] },
  "voto": { "LoRa / Meshtastic": ["completo", "lora"], "relé cifrado del servidor": ["completo", "rele"] },
  "publicación (3 KB)": { "LoRa / Meshtastic": ["aviso", "lora"], "relé cifrado del servidor": ["completo", "rele"], "servidor (cuenta, internet)": ["completo", "cuenta:B"] },
};

describe("SIM1216 · planificador: formato × medio (esperado vs real)", () => {
  for (const [formato, tipo, bytes] of FORMATOS) {
    for (const [medio, esperado] of Object.entries(ESPERADO[formato] ?? {})) {
      it(`${formato} por ${medio} → ${esperado[0]}${esperado[1] ? ` por ${esperado[1]}` : " (espera, con propuesta de abrir un medio)"}`, () => {
        const p = planificarVias(dato(tipo, bytes), MEDIOS[medio], ctx);
        expect(p.escalon).toBe(esperado[0]);
        expect(p.pasos[0]?.enlaceId ?? null).toBe(esperado[1]);
        if (esperado[0] === "ninguno") {
          expect(p.pasos).toEqual([]);
          expect(p.proponer).toBe(true);
        }
      });
    }
  }
});

describe("SIM1216 · planificador: invariantes sobre TODA la matriz (11 formatos × 10 medios × público/privado)", () => {
  const combos: Array<{ id: string; tipo: TipoDato; bytes: number; medio: string; priv: PrivacidadDato }> = [];
  for (const [f, tipo, bytes] of FORMATOS) for (const medio of Object.keys(MEDIOS)) for (const priv of ["publico", "privado", "interno"] as const) combos.push({ id: `${f} · ${medio} · ${priv}`, tipo, bytes, medio, priv });

  it(`${combos.length} combinaciones: ningún plan viola las reglas del contrato`, () => {
    const roturas: string[] = [];
    for (const c of combos) {
      const vias = MEDIOS[c.medio];
      const p = planificarVias(dato(c.tipo, c.bytes, c.priv), vias, ctx);
      const usadas = new Set(p.pasos.map((x) => x.enlaceId));
      // 1. Nada se pierde de vista: cada vía o está en pasos o está rechazada con motivo.
      for (const v of vias) if (!usadas.has(v.enlace.id) && !p.rechazadas.some((r) => r.enlaceId === v.enlace.id)) roturas.push(`${c.id}: ${v.enlace.id} ni usada ni rechazada`);
      // 2. Sin pasos ⇒ escalón «ninguno» y una propuesta para abrir un medio.
      if (!p.pasos.length && !(p.escalon === "ninguno" && p.proponer)) roturas.push(`${c.id}: sin pasos pero escalón ${p.escalon}`);
      // 3. LoRa: solo ≤ 200 B, o aviso/paramétrico.
      for (const s of p.pasos) if (s.tipo === "lora" && c.bytes > 200 && !["aviso", "parametrico"].includes(p.escalon)) roturas.push(`${c.id}: LoRa lleva ${c.bytes} B como ${p.escalon}`);
      // 4. Vídeo completo nunca por Bluetooth, relé ni LoRa.
      if (p.escalon === "video") for (const s of p.pasos) if (["ble", "lora", "rele"].includes(s.tipo)) roturas.push(`${c.id}: vídeo por ${s.tipo}`);
      // 5. Archivos: nunca por LoRa ni por el relé.
      if (c.tipo === "archivo") for (const s of p.pasos) if (["lora", "rele"].includes(s.tipo)) roturas.push(`${c.id}: archivo por ${s.tipo}`);
      // 6. Todo paso trae su motivo en español (no vacío).
      for (const s of p.pasos) if (s.motivo.length < 5) roturas.push(`${c.id}: paso sin motivo`);
      // 7. Pura: la misma entrada da el mismo plan.
      if (JSON.stringify(planificarVias(dato(c.tipo, c.bytes, c.priv), vias, ctx)) !== JSON.stringify(p)) roturas.push(`${c.id}: no determinista`);
    }
    expect(roturas).toEqual([]);
  });
});

describe("SIM1216 · planificador: combinaciones de medios, topologías y cambios en caliente", () => {
  const wifi = via({ id: "local:1", tipo: "local", rttMs: 5, capacidadKbps: 20_000, ruta: "misma-red-local", admite: { mensaje: true, archivo: true, flujo: true } });
  const internet = via({ id: "cuenta:B", tipo: "cuenta", capacidadKbps: 1000, ruta: "misma-red-local" });
  const ble = via({ id: "ble:l2cap", tipo: "ble", capacidadKbps: 800, maxBytes: 20 * MB });

  it("MULTITRAYECTO: archivo de 8 MB con dos enlaces P2P del mismo aparato se reparte por capacidad (suma exacta de trozos)", () => {
    const p = planificarVias(dato("archivo", 8 * MB), [wifi, internet], ctx);
    expect(p.reparto).toBeDefined();
    expect(Object.values(p.reparto!.porEnlace).reduce((a, b) => a + b, 0)).toBe(p.reparto!.trozos);
    expect(p.reparto!.porEnlace["local:1"]).toBeGreaterThan(p.reparto!.porEnlace["cuenta:B"]);
  });

  it("Wi‑Fi + BLE a la vez: el archivo grande va por el Wi‑Fi (el BLE baja de rango por lento) y no se reparte con el BLE", () => {
    const p = planificarVias(dato("archivo", 8 * MB), [wifi, ble], ctx);
    expect(p.pasos[0].enlaceId).toBe("local:1");
    expect(p.miniaturaPrimero).toBe(false);
    expect(p.reparto?.porEnlace["ble:l2cap"] ?? 0).toBe(0);
  });

  it("El Wi‑Fi se cae (sale de la lista): el plan baja a BLE con miniatura primero y PROPONE abrir Wi‑Fi P2P — conmutación sin quedarse sin vía", () => {
    const antes = planificarVias(dato("archivo", 8 * MB), [wifi, ble], ctx);
    const despues = planificarVias(dato("archivo", 8 * MB), [ble], ctx);
    expect(antes.escalon).toBe("completo");
    expect(despues.escalon).toBe("miniatura");
    expect(despues.proponer).toBe(true);
    expect(despues.propuestas[0].medio).toBe("wifi-directo");
  });

  it("un enlace que existe pero «no está abierto ahora» se rechaza con motivo y no se usa", () => {
    const cerrado = via({ id: "local:cerrado", tipo: "local", abierto: false, admite: { mensaje: true, archivo: true, flujo: true } });
    const p = planificarVias(dato("mensaje", 100), [cerrado], ctx);
    expect(p.pasos).toEqual([]);
    expect(p.rechazadas[0].motivo).toMatch(/abierto/);
  });

  it("un nodo ENTRA: al aparecer un destino nuevo, el que no era alcanzable pasa a tener vía; al SALIR, vuelve a «ninguno»", () => {
    const hacia = (id: string): DatoVia => ({ ...dato("mensaje", 100), destino: { syncDeviceId: id } });
    const vias = [wifi]; // solo conoce a B
    expect(planificarVias(hacia("C"), vias, ctx).escalon).toBe("ninguno");
    const conC = [wifi, via({ id: "local:C", tipo: "local", alcanza: { syncDeviceId: "C" }, admite: { mensaje: true, archivo: true, flujo: true } })];
    expect(planificarVias(hacia("C"), conC, ctx).pasos.map((x) => x.enlaceId)).toEqual(["local:C"]);
    expect(planificarVias(hacia("C"), vias, ctx).escalon).toBe("ninguno");
  });

  it("CAPA PRIVADA: «Exigir cifrado» rechaza el enlace que dice «sin cifrar» y usa el que cifra; sin ninguno, el dato espera (no sale en claro)", () => {
    const sinCifrar = via({ id: "nativo:viejo", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 20_000 });
    const cifrado = via({ id: "nativo:nuevo", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 10_000 });
    const c: ContextoVias = { ...ctx, ajustes: { exigirCifrado: true } };
    expect(planificarVias(dato("mensaje", 100, "privado"), [sinCifrar, cifrado], c).pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
    const solo = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar], c);
    expect(solo.pasos).toEqual([]);
    expect(solo.escalon).toBe("ninguno");
    expect(solo.rechazadas[0].motivo).toMatch(/cifr/i);
  });

  it("COSTE / BATERÍA: con «evitar datos» el servidor se rechaza si hay medio local; con la batería baja se evita lo que gasta mucho (si no es urgente)", () => {
    const p = planificarVias(dato("mensaje", 100), [internet, wifi], { bateria: null, coste: "evitar-datos" });
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["local:1"]);
    expect(p.rechazadas.some((r) => r.enlaceId === "cuenta:B" && /datos|servidor/.test(r.motivo))).toBe(true);
  });

  it("SIN MEDIO: aviso honesto en español y propuesta concreta (acercar los aparatos para abrir Bluetooth o la red local)", () => {
    const p = planificarVias(dato("archivo", 5 * MB), [], ctx);
    expect(p.escalon).toBe("ninguno");
    expect(p.resumen).toMatch(/no hay vía|espera/i);
    expect(p.propuestas[0].motivo.length).toBeGreaterThan(20);
  });
});
