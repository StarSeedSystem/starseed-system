/**
 * SIM1220-MEDIOS · banco de simulación — los medios que faltaban en el banco (SIM1217E):
 *   · TURN (camino de medios relevado por un servidor),
 *   · Wi‑Fi Aware (Android NAN) y AWDL (Apple): Wi‑Fi P2P sin router ni hotspot,
 *   · Bluetooth GATT frente a canal rápido L2CAP.
 *
 * Funciones REALES del sistema: `planificarVias`, `fichaDeTipo`, `enlacesBle`/`leerEstadoBle`, `lanaDeEnlace`, `decidirPareja`,
 * `esEnlaceWifiDirecto`, `etiquetaEnlaceP2p`, `resumirRuta`/`clasificarPar`, `medioDeEstadisticas`, `planOrdenes`, `servidoresIce`,
 * `resumenIce`, `viabilidad`/`politicaDeTransporte` del cristal, el motor de archivos REAL, el canal multitrayecto REAL, el
 * `BufferJitter` de la voz y `registrarFalloEnlace`. Solo el cable es de mentira (`banco-simulacion-arnes.ts`).
 * Todo número de cable (ms, B/ms, jitter) es de PRUEBA: ninguno es una medida de aparato.
 * Lo que el código NO distingue se deja como `it.todo` (no modelado) o `it.fails` (defecto claro con «FALLO REAL»).
 */
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import type { PrivacidadDato, TipoDato, ViaViva } from "@/lib/malla/conectores/tipos";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { crearAlmacenEnMemoria, crearMotorArchivos, type CanalArchivos, type ConfigMotorArchivos, type MotorArchivos } from "@/lib/network/archivos-malla";
import { crearCanalMultitrayecto } from "@/lib/malla/canal-multitrayecto";
import { decidirPareja, lanaDeEnlace, lanasPlenas, type Lana, type NeuronaLanas, type PlataformaMatriz } from "@/lib/malla/matriz-enlaces";
import { esEnlaceWifiDirecto, etiquetaEnlaceP2p } from "@/lib/malla/enlace-wifi-orquestacion";
import { ipEnlaceLocalV6 } from "@/lib/malla/enlace-wifi-directo";
import { direccionAwdl } from "@/lib/malla/wifi-p2p";
import { lanasCaidas, olvidarFallosEnlaces, registrarFalloEnlace } from "@/lib/malla/fallos-enlaces";
import { LIMITES_CANAL_ANTERIOR, maxTextoPorTrama, trozoArchivoParaTrama } from "@/lib/malla/red-local-nativa";
import { LIMITES_BLE_DEFECTO, duracionArchivoBle, enlacesBle, leerEstadoBle, textoCanalBle, trozoArchivoBle, type LigaduraBle } from "@/lib/malla/bluetooth-directo";
import { MEDIOS, esMedio } from "@/lib/malla/cristal/tipos";
import { CAPACIDAD_KBPS } from "@/lib/malla/cristal/coste";
import { viabilidad } from "@/lib/malla/cristal/viabilidad";
import { politicaDeTransporte } from "@/lib/malla/cristal/cifrado/politica";
import { AVISO_SIN_TURN, __olvidarIce, contieneTurn, hayTurn, normalizarIceServers, obtenerIceServidores, servidoresIce } from "@/lib/llamadas/ice";
import { resumenIce } from "@/lib/llamadas/resumen-ice";
import { iceParaCanal, tipoCanalDirecto } from "@/lib/llamadas/decision-ice";
import { clasificarPar, resumirRuta } from "@/lib/network/estadisticas-enlace";
import { medioDeEnlaceUsado, medioDeEstadisticas, planOrdenes, politicaIce, filtrarSdp, type ContextoMedio } from "@/lib/control-remoto/medio";
import { medioDeEnlace } from "@/lib/mensajeria/medios/medios";
import type { CandidatoMedio } from "@/lib/mensajeria/medios/tipos";
import { VIAS } from "@/lib/banco-llamadas/ordenes-malla";
import { codificarAdpcm, decodificarAdpcm, MUESTRAS_TRAMA } from "@/lib/llamadas/voz-datos/codec";
import { armarPaquete, leerPaquete } from "@/lib/llamadas/voz-datos/paquete";
import { BufferJitter } from "@/lib/llamadas/voz-datos/jitter";
import { bytesDePrueba, crearEnlaceSim, esperarHasta, llegadasPorCable, type EnlaceSim, type FallosCable } from "./banco-simulacion-arnes";

const KiB = 1024;
const MB = 1024 * 1024;
const ARCHIVO_700K = 700 * KiB;
const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");

/* ══════════════════════════ Los medios, como vías del planificador ══════════════════════════ */

function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = { etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false }, ...p };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}
const ctx: ContextoVias = { bateria: null, coste: "libre" };
const dato = (tipo: TipoDato, bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo, bytes, urgencia: "normal", privacidad, destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 },
});

const ID_AWDL = "nativo:awdl:ab12cd34ef";
const ID_AWARE = "nativo:fe80::1c2d:3eff:fe4f:5a6b%aware0";
/** Valores de PRUEBA (no medidos): anchos y latencias típicas para ordenar, no para prometer velocidad. */
const MEDIOS_NUEVOS: Record<string, () => ViaViva> = {
  "TURN (cuenta reenviada)": () => via({ id: "cuenta:turn", tipo: "cuenta", ruta: "reenviado-turn", sinInternet: false, rttMs: 90, capacidadKbps: 3000 }),
  "internet directo (sin TURN)": () => via({ id: "cuenta:directo", tipo: "cuenta", ruta: "internet-directo", sinInternet: false, rttMs: 25, capacidadKbps: 8000 }),
  "AWDL (Apple)": () => via({ id: ID_AWDL, tipo: "nativo", rttMs: 6, capacidadKbps: 50_000 }),
  "Wi‑Fi Aware (Android)": () => via({ id: ID_AWARE, tipo: "nativo", rttMs: 9, capacidadKbps: 25_000 }),
  "BLE GATT": () => via({ id: "ble:b1", tipo: "ble", rttMs: 60, capacidadKbps: 60, maxBytes: 20 * MB }),
  "BLE L2CAP (canal rápido)": () => via({ id: "ble:b2", tipo: "ble", rttMs: 25, capacidadKbps: 800, maxBytes: 20 * MB }),
};

/* ══════════════════════════ Banco de archivos: motor REAL por un cable defectuoso ══════════════════════════ */

const TERMINALES = new Set(["completada", "error", "rechazada", "cancelada"]);
const CFG: ConfigMotorArchivos = {
  esperaTrozosFaltantesMs: 400,
  intervaloLatidoMs: 100,
  esperaSinNoticiasMs: 4000,
  esperaVerificacionMs: () => 6000,
  reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 },
};

function pareja(canalA: CanalArchivos, canalB: CanalArchivos) {
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
  const motorB: MotorArchivos = crearMotorArchivos({
    almacen: crearAlmacenEnMemoria(),
    ...CFG,
    onOfertaEntrante: (o) => motorB.aceptarOferta(o.id),
    onCompletado: (e, b) => recibidos.set(e.id, b),
  });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d));
  canalB.alMensaje((d) => motorB.manejarMensaje(canalB, d, { mismaCuenta: false, verificarPermiso: () => true }));
  return {
    motorA,
    comenzar(datos: Uint8Array) {
      const t0 = Date.now();
      const prom = (async () => {
        const r = await motorA.enviarArchivo(canalA, new Blob([new Uint8Array(datos)]), "copia.zip", { tipo: "dispositivo", id: "B" }, { tipoMime: "application/zip" });
        await esperarHasta(() => TERMINALES.has(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 25_000);
        const e = motorA.estadoDe(r.id);
        const blob = recibidos.get(r.id);
        return {
          id: r.id,
          fase: e?.fase ?? "?",
          motivo: e?.motivo,
          trozos: e?.trozos ?? 0,
          ms: Date.now() - t0,
          integro: !!blob && blob.size === datos.byteLength && sha(await blob.arrayBuffer()) === sha(datos),
        };
      })();
      return prom;
    },
  };
}

/** Un medio como cable de prueba: latencia de ida, caudal (B/ms), trozo y trama que sugiere el medio. */
interface PerfilCable { latenciaMs: number; bytesPorMs: number; mtu: number; tamanoTrozo: number; jitterMs?: number }
const TRAMA_NATIVA = maxTextoPorTrama(LIMITES_CANAL_ANTERIOR);
const TRAMA_BLE = maxTextoPorTrama(LIMITES_BLE_DEFECTO);
const PERFIL: Record<string, PerfilCable> = {
  // El canal de datos WebRTC por TURN: 16 KiB por mensaje; el relé añade latencia (valor de prueba 40 ms de ida) y estrecha el caudal.
  turn: { latenciaMs: 40, bytesPorMs: 350, mtu: 64 * KiB, tamanoTrozo: 16 * KiB },
  directo: { latenciaMs: 3, bytesPorMs: 1500, mtu: 64 * KiB, tamanoTrozo: 16 * KiB },
  // TCP de la app nativa: la trama es de 64 KiB y el trozo sale de `trozoArchivoParaTrama` (46 KiB).
  awdl: { latenciaMs: 4, bytesPorMs: 1200, mtu: TRAMA_NATIVA, tamanoTrozo: trozoArchivoParaTrama(LIMITES_CANAL_ANTERIOR) },
  aware: { latenciaMs: 6, bytesPorMs: 700, mtu: TRAMA_NATIVA, tamanoTrozo: trozoArchivoParaTrama(LIMITES_CANAL_ANTERIOR) },
  // Bluetooth: tramas de 16 KiB y trozo de 10 KiB. Caudal de prueba a ESCALA (GATT ≈ 1/13 del L2CAP, como 60 : 800 kbps).
  gatt: { latenciaMs: 30, bytesPorMs: 300, mtu: TRAMA_BLE, tamanoTrozo: trozoArchivoBle(LIMITES_BLE_DEFECTO) },
  l2cap: { latenciaMs: 10, bytesPorMs: 4000, mtu: TRAMA_BLE, tamanoTrozo: trozoArchivoBle(LIMITES_BLE_DEFECTO) },
};

function cable(p: PerfilCable, semilla = 1, extra: FallosCable = {}): EnlaceSim {
  return crearEnlaceSim({
    semilla,
    tamanoTrozo: p.tamanoTrozo,
    ida: { latenciaMs: p.latenciaMs, bytesPorMs: p.bytesPorMs, mtu: p.mtu, jitterMs: p.jitterMs, ...extra },
    vuelta: { latenciaMs: p.latenciaMs },
  });
}
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ══════════════════════════ 1 · TURN ══════════════════════════ */

describe("SIM1220-MEDIOS · TURN: de dónde sale y cuándo hay (ICE real)", () => {
  const TURN = { url: "turn:turn.ejemplo.net:3478?transport=udp,turns:turn.ejemplo.net:443?transport=tcp", user: "u-temporal", cred: "c-temporal" };

  it("con URL, usuario y credencial hay TURN (más los STUN de siempre); sin credenciales el TURN se descarta (RTCPeerConnection lanzaría)", () => {
    const con = servidoresIce(TURN);
    expect(contieneTurn(con)).toBe(true);
    expect(hayTurn(TURN)).toBe(true);
    expect(JSON.stringify(con)).toContain("stun:stun.l.google.com");
    const sinCred = servidoresIce({ url: TURN.url, user: null, cred: null });
    expect(contieneTurn(sinCred)).toBe(false);
    expect(hayTurn({})).toBe(false);
    expect(normalizarIceServers([{ urls: "turn:x.net:3478" }])).toEqual([]);
  });

  it("el resumen seguro cuenta las URLs de TURN y deduplica por host sin filtrar usuario, credencial ni puerto", () => {
    const r = resumenIce({ iceServers: [{ urls: ["stun:stun.l.google.com:19302", "turn:turn.ejemplo.net:3478", "turns:turn.ejemplo.net:443"], username: "u", credential: "c" }] });
    expect(r.turn).toBe(true);
    expect(r.turnUrls).toBe(2);
    expect(r.hosts).toEqual(["turn:turn.ejemplo.net"]);
    expect(JSON.stringify(r)).not.toMatch(/"u"|"c"|3478|443/);
  });

  it("el cliente pide la lista al servidor una vez; si el servidor falla, sigue con STUN y NO finge TURN (aviso honesto)", async () => {
    __olvidarIce();
    const falla = await obtenerIceServidores({ fetch: (async () => new Response("", { status: 500 })) as typeof fetch });
    expect(falla.turn).toBe(false);
    expect(falla.fuente).toBe("stun");
    expect(AVISO_SIN_TURN).toMatch(/Sin servidor de retransmisión/);
    __olvidarIce();
    const ok = await obtenerIceServidores({
      fetch: (async () => Response.json({ iceServers: [{ urls: ["turn:t.ejemplo.net:3478"], username: "u", credential: "c" }], fuente: "cloudflare", ttl: 86_400 })) as typeof fetch,
      ahora: () => 0,
    });
    expect(ok.turn).toBe(true);
    expect(ok.fuente).toBe("cloudflare");
    __olvidarIce();
  });

  it("OBSERVACIÓN: el canal DIRECTO de una llamada nunca recibe un TURN (sin red: lista vacía; con red: solo STUN); el TURN llega por `obtenerIceServidores`", () => {
    const dec = { enlaces: [{} as never], texto: "por enlace directo (misma red)" };
    expect(iceParaCanal(dec, false)).toEqual([]);
    const conRed = iceParaCanal(dec, true);
    expect(conRed.every((s) => String(s.urls).startsWith("stun:"))).toBe(true);
    expect(tipoCanalDirecto(dec, true)).toBe("privado");
    expect(tipoCanalDirecto({ enlaces: [], texto: "" }, true)).toBe("ninguno");
  });
});

/** Estadísticas de `getStats()` con un par elegido (formato real de un RTCStatsReport en forma de lista). */
function estadisticasPar(local: { tipo: string; ip: string; red?: string }, remoto: { tipo: string; ip: string }, rttS = 0.04) {
  return [
    { type: "transport", id: "t", selectedCandidatePairId: "p" },
    { type: "candidate-pair", id: "p", state: "succeeded", nominated: true, localCandidateId: "l", remoteCandidateId: "r", currentRoundTripTime: rttS, bytesSent: 1000, bytesReceived: 900 },
    { type: "local-candidate", id: "l", candidateType: local.tipo, address: local.ip, protocol: "udp", networkType: local.red ?? "wifi" },
    { type: "remote-candidate", id: "r", candidateType: remoto.tipo, address: remoto.ip, protocol: "udp" },
  ];
}

describe("SIM1220-MEDIOS · TURN frente a directo: cómo se reconoce el camino y cuándo se elige", () => {
  it("el par de candidatos decide el camino: host↔host misma subred = red local; srflx entre redes = internet directo; relay = TURN", () => {
    expect(resumirRuta(estadisticasPar({ tipo: "host", ip: "192.168.1.5" }, { tipo: "host", ip: "192.168.1.9" }), 1).clase).toBe("misma-red-local");
    expect(resumirRuta(estadisticasPar({ tipo: "srflx", ip: "203.0.113.5" }, { tipo: "srflx", ip: "198.51.100.7" }), 1).clase).toBe("internet-directo");
    const turn = resumirRuta(estadisticasPar({ tipo: "relay", ip: "203.0.113.50" }, { tipo: "srflx", ip: "198.51.100.7" }, 0.18), 1);
    expect(turn.clase).toBe("reenviado-turn");
    expect(turn.rttMs).toBe(180); // la latencia EXTRA del relé se ve en la medida real, no se supone
    expect(clasificarPar({ tipoLocal: "host", tipoRemoto: "relay" })).toBe("reenviado-turn");
  });

  it("el control remoto lo cuenta como «camino con capa»: medio «turn» (no «directo»), con la red local del candidato como nota", () => {
    const m = medioDeEstadisticas(estadisticasPar({ tipo: "relay", ip: "203.0.113.50", red: "cellular" }, { tipo: "srflx", ip: "198.51.100.7" }), 1);
    expect(m.camino).toBe("capa");
    expect(m.medio).toBe("turn");
    const d = medioDeEstadisticas(estadisticasPar({ tipo: "srflx", ip: "203.0.113.5", red: "cellular" }, { tipo: "srflx", ip: "198.51.100.7" }), 1);
    expect(d.camino).toBe("directo");
    expect(d.medio).toBe("internet");
    expect(d.nota).toBe("datos móviles");
  });

  it("el planificador pone el TURN DETRÁS de la red local y del internet directo, y delante del relé; con solo TURN, va por TURN", () => {
    const mk = (id: string, ruta: EnlaceDisponible["ruta"], tipo: EnlaceDisponible["tipo"] = "cuenta") => via({ id, tipo, ruta, sinInternet: false, capacidadKbps: 3000 });
    const vias = [mk("cuenta:turn", "reenviado-turn"), mk("cuenta:directo", "internet-directo"), mk("cuenta:lan", "misma-red-local"), via({ id: "rele", tipo: "rele", alcanza: { difusion: true }, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } })];
    const p = planificarVias(dato("mensaje", 100), vias, ctx);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["cuenta:lan", "cuenta:directo", "cuenta:turn", "rele"]);
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [vias[0]], ctx).pasos.map((x) => x.enlaceId)).toEqual(["cuenta:turn"]);
  });

  it("LÍMITE (diseño): el rango manda sobre la latencia medida; un TURN con 10 ms no adelanta a un internet directo con 200 ms (la latencia solo desempata dentro del mismo rango)", () => {
    const turnRapido = via({ id: "cuenta:turn", tipo: "cuenta", ruta: "reenviado-turn", sinInternet: false, rttMs: 10, capacidadKbps: 9000 });
    const directoLento = via({ id: "cuenta:directo", tipo: "cuenta", ruta: "internet-directo", sinInternet: false, rttMs: 200, capacidadKbps: 500 });
    expect(planificarVias(dato("mensaje", 100), [turnRapido, directoLento], ctx).pasos[0].enlaceId).toBe("cuenta:directo");
  });

  it("la ficha de un enlace TURN (tipo «cuenta») declara cifrado «propio» (el de WebRTC) y coste de datos; el planificador lo respeta con «evitar datos»", () => {
    const t = MEDIOS_NUEVOS["TURN (cuenta reenviada)"]();
    expect(t.ficha.cifrado).toBe("propio");
    expect(t.ficha.coste).toBe("datos");
    expect(t.ficha.privacidad).toBe("cuenta");
    const lan = via({ id: "nativo:192.168.1.9", tipo: "nativo", capacidadKbps: 20_000 });
    const p = planificarVias(dato("archivo", ARCHIVO_700K), [t, lan], { bateria: null, coste: "evitar-datos" });
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:192.168.1.9"]);
    expect(p.rechazadas.some((r) => r.enlaceId === "cuenta:turn" && /datos/.test(r.motivo))).toBe(true);
  });

  it("el control remoto: «Malla» y «Wi‑Fi directo» NO usan el TURN; «Por nodos» sí lo fuerza (iceTransportPolicy relay) y solo si hay TURN configurado", () => {
    const turn: CandidatoMedio = { enlaceId: "cuenta:turn", medio: "turn", etiqueta: "TURN", abierto: true, llega: true, ruta: "reenviado-turn", rttMs: 90 };
    const lan: CandidatoMedio = { enlaceId: "nativo:192.168.1.9", medio: "local", etiqueta: "LAN", abierto: true, llega: true, rttMs: 5 };
    const base: ContextoMedio = { candidatos: [turn, lan], relevoPorNodo: null, hayTurn: true, wifiDirecto: null };
    expect(planOrdenes("malla", base).pasos.map((c) => c.enlaceId)).toEqual(["nativo:192.168.1.9"]);
    expect(planOrdenes("wifi-directo", base).pasos).toEqual([]);
    expect(politicaIce("nodos", base).iceTransportPolicy).toBe("relay");
    expect(politicaIce("nodos", { ...base, hayTurn: false }).forzada).toBe(false);
    const sdp = "a=candidate:1 1 udp 2 203.0.113.50 5000 typ relay\r\na=candidate:2 1 udp 2 192.168.1.5 5000 typ host\r\nm=video 9";
    expect(filtrarSdp(sdp, (c) => politicaIce("malla", base).permitir(c))).not.toContain("typ relay");
    expect(medioDeEnlace({ tipo: "cuenta", ruta: "reenviado-turn" })).toBe("turn");
    expect(medioDeEnlaceUsado({ enlaceId: "cuenta:turn", medio: "turn" }).camino).toBe("capa");
  });

  it("TURN y CAPA PRIVADA: la política exige cifrado de extremo a extremo para privado e interno por CUALQUIER medio (el TURN ve metadatos, no contenido)", () => {
    for (const clase of ["privado", "interno"] as const) {
      const p = politicaDeTransporte(clase, "webrtc", 700 * KiB);
      expect(p.permitido && p.cifradoE2E && p.firma).toBe(true);
    }
    const pub = politicaDeTransporte("publico", "webrtc", 700 * KiB);
    expect(pub.cifradoE2E).toBe(false);
    expect(pub.firma).toBe(true);
    // El cristal ve el TURN como «webrtc»: privado sin E2E no es apto; con E2E sí.
    const senal = { de: "A", a: "B", medio: "webrtc" as const, rttMs: 90, anchoBandaKbps: 3000, perdidaPct: 1, vistaEn: 1 };
    const d = { id: "d", clase: "privado" as const, tipo: "archivo" as const, bytes: ARCHIVO_700K, prioridad: 2 as const, origen: "A", destino: "B" };
    expect(viabilidad(d, senal, { cuentaDe: () => "c", cifradoE2E: false }).apto).toBe(false);
    expect(viabilidad(d, senal, { cuentaDe: () => "c", cifradoE2E: true }).apto).toBe(true);
  });
});

describe("SIM1220-MEDIOS · TURN: archivo de 700 KB, voz y fallo a mitad (motor de archivos, multitrayecto y jitter REALES)", () => {
  it("700 KB por TURN llegan íntegros y tardan MÁS que por el directo (la latencia extra del relevo se nota en el reloj de la prueba)", async () => {
    const t = cable(PERFIL.turn, 11);
    const d = cable(PERFIL.directo, 12);
    const rt = await pareja(t.a, t.b).comenzar(bytesDePrueba(ARCHIVO_700K, 31));
    const rd = await pareja(d.a, d.b).comenzar(bytesDePrueba(ARCHIVO_700K, 31));
    expect(rt.fase, `TURN: ${rt.motivo}`).toBe("completada");
    expect(rt.integro).toBe(true);
    expect(rd.fase).toBe("completada");
    expect(rd.integro).toBe(true);
    expect(rt.trozos).toBe(Math.ceil(ARCHIVO_700K / PERFIL.turn.tamanoTrozo)); // trozos de 16 KiB: lo que sugiere el canal de datos
    expect(rt.ms).toBeGreaterThan(rd.ms);
  }, 40_000);

  it("el directo CAE a mitad y el TURN sigue: el archivo llega íntegro y el reparto muestra que parte fue por el TURN («conmutación sin cortar»)", async () => {
    const directo = cable(PERFIL.directo, 13);
    const turn = cable(PERFIL.turn, 14);
    const mk = (lado: "a" | "b") => crearCanalMultitrayecto([
      { id: "directo", canal: directo[lado], lana: "wifi-direct", capacidadKbps: 12_000 },
      { id: "turn", canal: turn[lado], lana: "lan-tcp", capacidadKbps: 3000 },
    ]);
    const multiA = mk("a");
    const p = pareja(multiA, mk("b"));
    const prom = p.comenzar(bytesDePrueba(ARCHIVO_700K, 32));
    await dormir(120);
    directo.cortar();
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(multiA.reparto().turn).toBeGreaterThan(0);
  }, 60_000);

  it("el TURN cae a mitad y NO hay otro medio: error honesto con motivo (nunca un archivo a medias entregado) y el planificador PROPONE abrir Wi‑Fi P2P", async () => {
    const t = cable(PERFIL.turn, 15);
    const p = pareja(t.a, t.b);
    const prom = p.comenzar(bytesDePrueba(ARCHIVO_700K, 33));
    await dormir(250);
    t.cortar();
    const r = await prom;
    expect(r.integro).toBe(false);
    expect(["error", "reanudando", "transfiriendo", "esperando-aceptacion"]).toContain(r.fase);
    const plan = planificarVias(dato("archivo", ARCHIVO_700K), [], ctx);
    expect(plan.escalon).toBe("ninguno");
    expect(plan.proponer).toBe(true);
  }, 60_000);

  it("el TURN cae y queda el BLE: el planificador baja a miniatura primero por Bluetooth y propone Wi‑Fi P2P para el original de 700 KB", () => {
    const turn = MEDIOS_NUEVOS["TURN (cuenta reenviada)"]();
    const ble = MEDIOS_NUEVOS["BLE L2CAP (canal rápido)"]();
    const antes = planificarVias(dato("archivo", ARCHIVO_700K), [turn, ble], ctx);
    expect(antes.pasos[0].enlaceId).toBe("cuenta:turn"); // 700 KB > 256 KiB: el BLE baja de rango detrás del TURN
    const despues = planificarVias(dato("archivo", ARCHIVO_700K), [ble], ctx);
    expect(despues.escalon).toBe("miniatura");
    expect(despues.propuestas.some((x) => x.medio === "wifi-directo")).toBe(true);
  });

  it("VOZ por TURN: el planificador la lleva como datos de voz Opus (audio); el vídeo completo no cabe en una vía «cuenta» (no lleva flujos): baja a voz y propone Wi‑Fi P2P", () => {
    const turn = MEDIOS_NUEVOS["TURN (cuenta reenviada)"]();
    expect(planificarVias(dato("flujo-audio", 0), [turn], ctx).escalon).toBe("audio");
    const v = planificarVias(dato("flujo-video", 0), [turn], ctx);
    expect(v.escalon).toBe("audio");
    expect(v.propuestas.some((x) => x.medio === "wifi-directo")).toBe(true);
  });

  it("VOZ por un cable con la latencia del TURN (80 ms + jitter 40 ms): se oye (≥ 90 % de tramas reales) pero el búfer de jitter no baja frente al directo", () => {
    const turn = vozPorCable({ latenciaMs: 80, jitterMs: 40 }, 3);
    const directo = vozPorCable({ latenciaMs: 5, jitterMs: 3 }, 3);
    expect(turn.reales / turn.total).toBeGreaterThanOrEqual(0.9);
    expect(directo.reales / directo.total).toBeGreaterThanOrEqual(0.9);
    expect(turn.objetivoMs).toBeGreaterThanOrEqual(directo.objetivoMs); // el búfer ya está en su mínimo (80 ms) con 40 ms de jitter: no sube
  });

  it("CONTROL REMOTO por TURN (orden de 120 B): el planificador la lleva completa; el control NO se fuerza por «Malla» (solo el relé de nodos lo usa)", () => {
    const turn = MEDIOS_NUEVOS["TURN (cuenta reenviada)"]();
    const p = planificarVias(dato("control", 120), [turn], ctx);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0].enlaceId).toBe("cuenta:turn");
  });

  it.todo("TURN: el cifrado de medios DTLS-SRTP lo hace el navegador (RTCPeerConnection); el código solo declara «propio» y `cifrada: true`: no hay un modelo de handshake DTLS ni de SRTP que probar sin red real");
  it.todo("TURN: la latencia extra del relevo no entra en el orden del planificador (solo el rango fijo 3); un TURN cercano más rápido que un directo lento nunca se prefiere: medir en aparatos antes de decidir si el rango debe ser dinámico");
});

/** Voz de 6 s por un cable discreto; devuelve cuántas tramas sonaron de verdad y el objetivo del búfer. */
function vozPorCable(cableVoz: Pick<FallosCable, "perdida" | "latenciaMs" | "jitterMs" | "reordenar" | "retrasoReordenMs">, semilla: number) {
  const MS = 20;
  const total = 300;
  const envios: Array<{ salidaMs: number; dato: string }> = [];
  for (let q = 0; q < total; q += 3) {
    const tramas = [0, 1, 2].map((k) => codificarAdpcm(Int16Array.from({ length: MUESTRAS_TRAMA }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 300 * (q * MUESTRAS_TRAMA + k * MUESTRAS_TRAMA + i)) / 16000)))));
    envios.push({ salidaMs: (q + 3) * MS, dato: armarPaquete({ s: "sim", q, ts: q * MS, c: "adpcm", f: MS, tramas }) });
  }
  const llegadas = llegadasPorCable(envios, cableVoz, semilla);
  const j = new BufferJitter();
  let reales = 0;
  let i = 0;
  for (let reloj = 0; reloj <= total * MS + 800; reloj += MS) {
    while (i < llegadas.length && llegadas[i].llegadaMs <= reloj) {
      const p = leerPaquete(llegadas[i].dato);
      if (p) {
        j.llegada(llegadas[i].llegadaMs, p.q);
        p.tramas.forEach((b, k) => j.meter(p.q + k, decodificarAdpcm(b, MUESTRAS_TRAMA)));
      }
      i++;
    }
    const s = j.sacar();
    if (s && !s.oculta) reales++;
  }
  return { reales, total, objetivoMs: j.estadisticas().objetivoMs, perdidaPct: j.perdidaPct() };
}

/* ══════════════════════════ 2 · Wi‑Fi Aware y AWDL ══════════════════════════ */

const nl = (id: string, plataforma: PlataformaMatriz): NeuronaLanas => ({ id, plataforma, lanas: lanasPlenas(plataforma) });

describe("SIM1220-MEDIOS · Wi‑Fi Aware y AWDL: cómo los reconoce el sistema", () => {
  it("AWDL: el id `nativo:awdl:<id>` es el carril «awdl», Wi‑Fi P2P directo, con su etiqueta propia", () => {
    expect(direccionAwdl("awdl:ab12cd34ef")).toBe("awdl:ab12cd34ef");
    expect(direccionAwdl("awdl:corto")).toBeNull(); // menos de 6 caracteres
    expect(lanaDeEnlace(ID_AWDL, "nativo")).toBe("awdl");
    expect(esEnlaceWifiDirecto(ID_AWDL, [])).toBe(true);
    expect(etiquetaEnlaceP2p(ID_AWDL, [])).toMatch(/AWDL/);
  });

  it("Wi‑Fi Aware: la IPv6 de enlace local CON ÁMBITO (`fe80::…%aware0`) es el carril «wifi-aware»; el id sin ámbito no cuenta para el Wi‑Fi directo", () => {
    expect(ipEnlaceLocalV6("fe80::1c2d:3eff:fe4f:5a6b%aware0")).not.toBeNull();
    expect(lanaDeEnlace(ID_AWARE, "nativo")).toBe("wifi-aware");
    expect(esEnlaceWifiDirecto(ID_AWARE, [])).toBe(true);
    expect(etiquetaEnlaceP2p(ID_AWARE, [])).toMatch(/Aware/);
    expect(ipEnlaceLocalV6("fe80::1c2d:3eff:fe4f:5a6b")).toBeNull();
  });

  it("una IPv4 normal (`nativo:192.168.1.9`) es la red local del router (lan-tcp), NO un carril P2P", () => {
    expect(lanaDeEnlace("nativo:192.168.1.9", "nativo")).toBe("lan-tcp");
    expect(esEnlaceWifiDirecto("nativo:192.168.1.9", [])).toBe(false);
  });

  it("por la matriz: AWDL solo entre Apple, Aware solo entre Android; cruzados no hay P2P de Wi‑Fi y se dice por qué", () => {
    const mm = decidirPareja(nl("mac-a", "macos"), nl("ios-b", "ios"), { mismaRed: true });
    expect(mm.lanas[0].lana).toBe("awdl");
    const aa = decidirPareja(nl("and-a", "android"), nl("and-b", "android"), { mismaRed: true });
    expect(aa.lanas[0].lana).toBe("wifi-aware");
    expect(aa.lanas.map((x) => x.lana)).toEqual(["wifi-aware", "wifi-direct", "ble-l2cap", "ble-gatt", "lan-tcp"]);
    const ai = decidirPareja(nl("and", "android"), nl("ios", "ios"), { mismaRed: true });
    expect(ai.lanas.map((x) => x.lana)).not.toContain("awdl");
    expect(ai.lanas.map((x) => x.lana)).not.toContain("wifi-aware");
    expect(ai.descartadas.find((x) => x.lana === "awdl")?.motivo).toMatch(/Apple/);
    expect(ai.descartadas.find((x) => x.lana === "wifi-aware")?.motivo).toMatch(/dos Android/);
  });

  it("OBSERVACIÓN: las órdenes de prueba de la malla conocen «wifi-aware» pero NO «awdl» (no se puede pedir probar solo AWDL); cuenta y relé comparten el medio «nodos»", () => {
    expect(VIAS).toContain("wifi-aware");
    expect(VIAS).not.toContain("awdl");
  });

  it("para el control remoto el id de AWDL/Aware es «Wi‑Fi directo»: entra en `planOrdenes('wifi-directo')` y no en «Wi‑Fi del router»", () => {
    const esWd = (id: string) => esEnlaceWifiDirecto(id, []);
    const awdl: CandidatoMedio = { enlaceId: ID_AWDL, medio: "local", etiqueta: "iPhone", abierto: true, llega: true, rttMs: 6 };
    const lan: CandidatoMedio = { enlaceId: "nativo:192.168.1.9", medio: "local", etiqueta: "LAN", abierto: true, llega: true, rttMs: 4 };
    const c: ContextoMedio = { candidatos: [awdl, lan], relevoPorNodo: null, hayTurn: null, wifiDirecto: { ipOtro: "awdl:ab12cd34ef" }, esWifiDirecto: esWd };
    expect(planOrdenes("wifi-directo", c).pasos.map((x) => x.enlaceId)).toEqual([ID_AWDL]);
    expect(planOrdenes("wifi-router", c).pasos.map((x) => x.enlaceId)).toEqual(["nativo:192.168.1.9"]);
    expect(medioDeEnlace({ tipo: "nativo", ruta: null })).toBe("local");
  });
});

describe("SIM1220-MEDIOS · Wi‑Fi Aware y AWDL: capas y orden en el planificador", () => {
  it("ficha: los dos viajan por el canal TCP de la app nativa (tipo «nativo»): gratis, sin flujos propios y cifrado «no-dice» (lo pone la sesión cifrada, no el medio)", () => {
    for (const k of ["AWDL (Apple)", "Wi‑Fi Aware (Android)"]) {
      const v = MEDIOS_NUEVOS[k]();
      expect(v.ficha.coste).toBe("gratis");
      expect(v.ficha.llevaFlujos).toBe(false);
      expect(v.ficha.cifrado).toBe("no-dice");
      expect(v.ficha.permisos).toContain("app-nativa");
    }
  });

  it("700 KB público: AWDL y Aware lo llevan COMPLETO, delante del TURN y del Bluetooth; con los dos medios, el AWDL (más ancho medido) va el primero", () => {
    const awdl = MEDIOS_NUEVOS["AWDL (Apple)"]();
    const aware = MEDIOS_NUEVOS["Wi‑Fi Aware (Android)"]();
    const turn = MEDIOS_NUEVOS["TURN (cuenta reenviada)"]();
    const ble = MEDIOS_NUEVOS["BLE L2CAP (canal rápido)"]();
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [awdl], ctx)).toMatchObject({ escalon: "completo", pasos: [{ enlaceId: ID_AWDL }] });
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [aware], ctx)).toMatchObject({ escalon: "completo", pasos: [{ enlaceId: ID_AWARE }] });
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [ble, turn, aware, awdl], ctx).pasos.map((x) => x.enlaceId)).toEqual([ID_AWDL, ID_AWARE, "cuenta:turn", "ble:b2"]);
  });

  it("VOZ y VÍDEO por AWDL/Aware (el canal TCP no lleva flujos): voz como datos Opus; el vídeo baja a voz y propone abrir el Wi‑Fi P2P para el enlace WebRTC; con el enlace local WebRTC abierto, vídeo", () => {
    for (const k of ["AWDL (Apple)", "Wi‑Fi Aware (Android)"]) {
      const v = MEDIOS_NUEVOS[k]();
      expect(planificarVias(dato("flujo-audio", 0), [v], ctx).escalon).toBe("audio");
      expect(planificarVias(dato("flujo-video", 0), [v], ctx).escalon).toBe("audio");
    }
    const local = via({ id: "local:nativo-xyz", tipo: "local", rttMs: 5, capacidadKbps: 30_000, admite: { mensaje: true, archivo: true, flujo: true } });
    expect(planificarVias(dato("flujo-video", 0), [MEDIOS_NUEVOS["AWDL (Apple)"](), local], ctx)).toMatchObject({ escalon: "video", pasos: [{ enlaceId: "local:nativo-xyz" }] });
  });

  it("CONTROL REMOTO por AWDL/Aware (120 B): completo, por el enlace P2P", () => {
    for (const [k, id] of [["AWDL (Apple)", ID_AWDL], ["Wi‑Fi Aware (Android)", ID_AWARE]] as const) {
      expect(planificarVias(dato("control", 120), [MEDIOS_NUEVOS[k]()], ctx)).toMatchObject({ escalon: "completo", pasos: [{ enlaceId: id }] });
    }
  });

  it("CAPA PRIVADA: con «Exigir cifrado», un enlace P2P que dice «sin cifrar» (app anterior) se rechaza y el que cifra se usa; «pendiente» y los que no lo dicen NO se rechazan (LÍMITE)", () => {
    const sinCifrar = via({ id: ID_AWDL, tipo: "nativo", capacidadKbps: 50_000, cifrado: "sin-cifrar" });
    const cifrado = via({ id: ID_AWARE, tipo: "nativo", capacidadKbps: 25_000, cifrado: "cifrado" });
    const pendiente = via({ id: "nativo:fe80::2%aware1", tipo: "nativo", capacidadKbps: 25_000, cifrado: "pendiente" });
    const noDice = via({ id: "nativo:awdl:zz99zz99", tipo: "nativo", capacidadKbps: 10_000 });
    const c: ContextoVias = { ...ctx, ajustes: { exigirCifrado: true } };
    expect(planificarVias(dato("archivo", ARCHIVO_700K, "privado"), [sinCifrar, cifrado], c).pasos.map((x) => x.enlaceId)).toEqual([ID_AWARE]);
    const solo = planificarVias(dato("archivo", ARCHIVO_700K, "privado"), [sinCifrar], c);
    expect(solo.escalon).toBe("ninguno");
    expect(solo.rechazadas[0].motivo).toMatch(/cifr/i);
    // LÍMITE: «pendiente» (acordando la sesión) y «no lo dice» pasan el filtro aunque todavía puedan ir en claro.
    expect(planificarVias(dato("mensaje", 100, "privado"), [pendiente], c).pasos).toHaveLength(1);
    expect(planificarVias(dato("mensaje", 100, "privado"), [noDice], c).pasos).toHaveLength(1);
  });

  it("OBSERVACIÓN: sin medidas, el planificador NO prefiere un carril P2P directo al router; gana el id más bajo (el IPv4 `nativo:192…` antes que `nativo:fe80…` y que `nativo:awdl:…`)", () => {
    const lan = via({ id: "nativo:192.168.1.9", tipo: "nativo" });
    const aware = via({ id: ID_AWARE, tipo: "nativo" });
    const awdl = via({ id: ID_AWDL, tipo: "nativo" });
    // «directo primero» (MAL1201A) vive en la matriz de la pareja y en el elector de caminos, no en `evaluarEnlaces`.
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [aware, lan], ctx).pasos[0].enlaceId).toBe("nativo:192.168.1.9");
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [awdl, lan], ctx).pasos[0].enlaceId).toBe("nativo:192.168.1.9");
  });

  it.fails("DECISIÓN PENDIENTE («directo primero»; el desempate por id sí es arbitrario): `evaluarEnlaces` (`conectores/planificador-vias.ts:155-165`) no usa `puntuar` ni la lana del enlace: un Wi‑Fi Aware SIN medir pierde frente a la LAN del router (desempate por id), contra «directo primero»", () => {
    const lan = via({ id: "nativo:192.168.1.9", tipo: "nativo" });
    const aware = via({ id: ID_AWARE, tipo: "nativo" });
    expect(planificarVias(dato("archivo", ARCHIVO_700K), [lan, aware], ctx).pasos[0].enlaceId).toBe(ID_AWARE);
  });
});

describe("SIM1220-MEDIOS · Wi‑Fi Aware y AWDL: descubrimiento, cambio de canal y caída (cable simulado + motor de archivos REAL)", () => {
  beforeEach(() => olvidarFallosEnlaces());
  afterEach(() => olvidarFallosEnlaces());

  it("700 KB por AWDL y por Aware: íntegros, con el trozo de 46 KiB que sugiere la trama nativa; Aware (menos caudal de prueba) tarda más", async () => {
    const a = cable(PERFIL.awdl, 21);
    const w = cable(PERFIL.aware, 22);
    const ra = await pareja(a.a, a.b).comenzar(bytesDePrueba(ARCHIVO_700K, 41));
    const rw = await pareja(w.a, w.b).comenzar(bytesDePrueba(ARCHIVO_700K, 41));
    for (const r of [ra, rw]) {
      expect(r.fase, r.motivo).toBe("completada");
      expect(r.integro).toBe(true);
      expect(r.trozos).toBe(Math.ceil(ARCHIVO_700K / PERFIL.awdl.tamanoTrozo));
    }
    expect(PERFIL.awdl.tamanoTrozo).toBe(46 * KiB);
    expect(rw.ms).toBeGreaterThan(ra.ms);
  }, 40_000);

  it("DESCUBRIMIENTO: el vecino aún no está (cable abajo 25 ms) y se reintenta la oferta: la transferencia sigue; si tarda más que los reintentos (300 ms), error honesto con motivo, sin esperar eternamente", async () => {
    const corto = cable(PERFIL.awdl, 23);
    corto.cortar();
    const pr = pareja(corto.a, corto.b).comenzar(bytesDePrueba(60 * KiB, 42));
    await dormir(8);
    corto.restaurar();
    const r1 = await pr;
    expect(r1.fase, r1.motivo).toBe("completada");
    expect(r1.integro).toBe(true);

    const largo = cable(PERFIL.aware, 24);
    largo.cortar();
    const r2 = await pareja(largo.a, largo.b).comenzar(bytesDePrueba(60 * KiB, 43));
    expect(r2.fase).toBe("error");
    expect(r2.motivo ?? "").not.toBe("");
    expect(r2.integro).toBe(false);
  }, 40_000);

  it("CAMBIO DE CANAL (AWDL salta de canal / NAN cambia de ventana): el medio desaparece 300 ms a mitad de los 700 KB y vuelve; el archivo termina íntegro", async () => {
    const c = cable(PERFIL.awdl, 25);
    const p = pareja(c.a, c.b);
    const prom = p.comenzar(bytesDePrueba(ARCHIVO_700K, 44));
    await dormir(150);
    c.cortar();
    await dormir(300);
    c.restaurar();
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 60_000);

  it("el Wi‑Fi Aware cae para siempre a mitad y el BLE L2CAP sigue: archivo íntegro por multitrayecto, con trozos por el Bluetooth", async () => {
    const aware = cable(PERFIL.aware, 26);
    const ble = cable(PERFIL.l2cap, 27);
    const mk = (lado: "a" | "b") => crearCanalMultitrayecto([
      { id: "wifi-aware", canal: aware[lado], lana: "wifi-aware", capacidadKbps: 25_000 },
      { id: "ble-l2cap", canal: ble[lado], lana: "ble-l2cap", capacidadKbps: 800 },
    ]);
    const multiA = mk("a");
    const prom = pareja(multiA, mk("b")).comenzar(bytesDePrueba(ARCHIVO_700K, 45));
    await dormir(150);
    aware.cortar();
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(multiA.reparto()["ble-l2cap"]).toBeGreaterThan(0);
  }, 60_000);

  it("A NIVEL DE CARRIL: si el Aware falla con la pareja Android↔Android, la matriz lo saca (en espera) y el siguiente carril es Wi‑Fi Direct; el AWDL de una pareja Apple cae a Bluetooth", () => {
    const a = nl("and-a", "android");
    const b = nl("and-b", "android");
    registrarFalloEnlace("and-b", "wifi-aware", "sin permiso de Wi‑Fi Aware", 1000);
    expect(lanasCaidas("and-b", 1500)).toEqual(["wifi-aware"]);
    const d = decidirPareja(a, b, { mismaRed: true, caidas: lanasCaidas("and-b", 1500) });
    expect(d.lanas[0].lana).toBe("wifi-direct");
    expect(d.descartadas.find((x) => x.lana === "wifi-aware")?.caida).toBe(true);
    const m = decidirPareja(nl("mac-a", "macos"), nl("mac-b", "macos"), { mismaRed: true, caidas: ["awdl"] as Lana[] });
    expect(m.lanas[0].lana).toBe("ble-l2cap");
  });

  it.todo("Wi‑Fi Aware (NAN): la fase de descubrimiento (suscribir/publicar), la ventana de descubrimiento y el «data path» viven en la app nativa de Android; TypeScript solo ve la IPv6 con ámbito cuando ya hay enlace: no hay modelo de radio que probar");
  it.todo("AWDL: el salto de canal (social channels 6/149), la coexistencia con el Wi‑Fi del router y la caída al cambiar de app (iOS lo corta en segundo plano) son del sistema operativo: medir en un iPhone y un Mac");
  it.todo("Aware y AWDL: el «cambio de canal» se modela aquí como un corte de 300 ms del cable; la duración real y si el TCP de la app sobrevive sin reconectar no se han medido");
  it.todo("AWDL como vía de órdenes de prueba: `VIAS` (`banco-llamadas/ordenes-malla.ts:14`) no incluye «awdl»; hoy no se puede pedir una prueba solo por AWDL");
});

/* ══════════════════════════ 3 · BLE GATT frente a L2CAP ══════════════════════════ */

const AHORA = 1_000_000;
const lig = (enlace: string, neurona: string): LigaduraBle => ({ enlace, neurona, huella: `h-${neurona}`, nombre: "Tablet", sync: "B", limites: { ...LIMITES_BLE_DEFECTO }, at: AHORA, cif: 1 });
/** `ble_estado` crudo de la app nativa con dos enlaces: uno por GATT (60 kbps) y otro por el canal rápido L2CAP (800 kbps). */
function estadoCrudo(extra: Record<string, unknown> = {}) {
  const base = { id: "b1", rol: "central", vecino: "v0000aa11", neurona: "N1", rssi: -55, paquete: 185, rtt_ms: 60, pendientes: 0, bytes_enviados: 0, bytes_recibidos: 0, abierto_hace_ms: 5000 };
  return {
    disponible: true, activo: true, radio: "encendida", motivo: "", plataforma: "android", roles: ["central", "periferico"], l2cap: true,
    anunciando: true, con_cuenta: true, vecinos: [], ultimo_seq: 0, max_cuerpo: 16 * KiB, limite_mensajes: 120, limite_ventana_ms: 10_000, paquete_max: 512,
    enlaces: [
      { ...base, id: "b1", neurona: "N1", carril: "gatt", kbps: 60, kbps_gatt: 60, canal_rapido: "sin-psm" },
      { ...base, id: "b2", neurona: "N2", carril: "rapido", kbps: 800, kbps_rapido: 800, kbps_gatt: 60, rtt_ms: 25, canal_rapido: "abierto", psm: 133 },
    ],
    ...extra,
  };
}

describe("SIM1220-MEDIOS · BLE GATT frente a L2CAP: lo que el sistema distingue y lo que no", () => {
  it("la app nativa SÍ distingue el carril («gatt»/«rapido»), su caudal, el PSM y el paquete; una app anterior sin `carril` se lee como GATT", () => {
    const e = leerEstadoBle(estadoCrudo())!;
    expect(e.enlaces.map((x) => x.carril)).toEqual(["gatt", "rapido"]);
    expect(e.enlaces.map((x) => x.kbps)).toEqual([60, 800]);
    expect(e.enlaces[1].psm).toBe(133);
    expect(e.paquete_max).toBe(512);
    expect(textoCanalBle(e.enlaces[1])).toMatch(/canal rápido · 800 kb\/s/);
    expect(textoCanalBle(e.enlaces[0])).toBe("Bluetooth directo · 60 kb/s");
    const vieja = estadoCrudo();
    delete (vieja.enlaces[1] as Record<string, unknown>).carril;
    expect(leerEstadoBle(vieja)!.enlaces[1].carril).toBe("gatt");
  });

  it("los límites de trama son LOS MISMOS para los dos: trama de 16 KiB y trozo de archivo de 10 KiB; el trozo cabe en la trama (base64 + sobre) y nunca la supera", () => {
    expect(LIMITES_BLE_DEFECTO.maxCuerpo).toBe(16 * KiB);
    expect(trozoArchivoBle(LIMITES_BLE_DEFECTO)).toBe(10 * KiB);
    const base64 = Math.ceil((trozoArchivoBle() * 4) / 3);
    expect(base64 + 1024).toBeLessThanOrEqual(maxTextoPorTrama(LIMITES_BLE_DEFECTO));
  });

  it("hacia el planificador, el enlace Bluetooth sale como UN mismo tipo «ble» (sin campo de carril): solo cambia el caudal medido; la lana de ambos es «ble-gatt»", () => {
    const e = leerEstadoBle(estadoCrudo())!;
    const enlaces = enlacesBle({ estado: e, ligaduras: [lig("b1", "N1"), lig("b2", "N2")], ahora: AHORA, caidas: {} });
    expect(enlaces).toHaveLength(2);
    expect(enlaces.map((x) => x.tipo)).toEqual(["ble", "ble"]);
    expect(enlaces.map((x) => x.capacidadKbps)).toEqual([60, 800]);
    expect(enlaces.every((x) => !("carril" in x))).toBe(true);
    expect(enlaces.map((x) => lanaDeEnlace(x.id, x.tipo))).toEqual(["ble-gatt", "ble-gatt"]); // LÍMITE: el L2CAP también sale «ble-gatt»
    expect(fichaDeTipo("ble", enlaces[0]).mtu).toBe(fichaDeTipo("ble", enlaces[1]).mtu);
  });

  it("700 KB con los dos carriles abiertos a la vez: MINIATURA primero, por el más rápido medido (L2CAP) y SIN reparto multitrayecto (el Bluetooth nunca se reparte)", () => {
    const e = leerEstadoBle(estadoCrudo())!;
    const enlaces = enlacesBle({ estado: e, ligaduras: [lig("b1", "N1"), lig("b2", "N2")], ahora: AHORA, caidas: {} });
    const mismoAparato = enlaces.map((x) => ({ ...x, alcanza: { syncDeviceId: "B" } }));
    const vias = mismoAparato.map((x) => ({ conectorId: "ble", enlace: x, ficha: fichaDeTipo("ble", x) }));
    const p = planificarVias(dato("archivo", ARCHIVO_700K), vias, ctx);
    expect(p.escalon).toBe("miniatura");
    expect(p.miniaturaPrimero).toBe(true);
    expect(p.pasos[0].enlaceId).toBe("ble:b2");
    expect(p.reparto).toBeUndefined();
  });

  it("cuánto tardaría el original de 700 KB: ≈ 96 s por GATT a 60 kbps y ≈ 7 s por L2CAP a 800 kbps (cifras de PRUEBA del texto que ve la persona)", () => {
    expect(duracionArchivoBle(ARCHIVO_700K, 60)).toBe("≈ 2 min");
    expect(duracionArchivoBle(ARCHIVO_700K, 800)).toBe("≈ 7 s");
    expect(duracionArchivoBle(ARCHIVO_700K, null)).toMatch(/sin medir/);
  });

  it("VOZ por Bluetooth: 16 kbps caben en GATT (60) y L2CAP (800) como datos Opus; el vídeo no cabe en ninguno (sin flujos): baja a voz y propone Wi‑Fi P2P", () => {
    for (const k of ["BLE GATT", "BLE L2CAP (canal rápido)"]) {
      const v = MEDIOS_NUEVOS[k]();
      expect(planificarVias(dato("flujo-audio", 0), [v], ctx).escalon).toBe("audio");
      const vid = planificarVias(dato("flujo-video", 0), [v], ctx);
      expect(vid.escalon).toBe("audio");
      expect(vid.propuestas.some((x) => x.medio === "wifi-directo")).toBe(true);
    }
  });

  it("CONTROL REMOTO por Bluetooth: completo por GATT y por L2CAP; el vídeo de pantalla NO se fuerza por Bluetooth (el efecto es «aún no», no se finge)", () => {
    for (const k of ["BLE GATT", "BLE L2CAP (canal rápido)"]) expect(planificarVias(dato("control", 120), [MEDIOS_NUEVOS[k]()], ctx).escalon).toBe("completo");
    const bt: CandidatoMedio = { enlaceId: "ble:b2", medio: "bluetooth", etiqueta: "BLE", abierto: true, llega: true, rttMs: 25 };
    const c: ContextoMedio = { candidatos: [bt], relevoPorNodo: null, hayTurn: null, wifiDirecto: null };
    expect(planOrdenes("bluetooth", c).pasos).toHaveLength(1);
    expect(politicaIce("bluetooth", c).forzada).toBe(false);
  });

  it("CAPA PRIVADA por Bluetooth: «sin cifrar» se rechaza con «Exigir cifrado» en los dos carriles; el estado de cifrado va por enlace (`b1`, `b2`)", () => {
    const e = leerEstadoBle(estadoCrudo())!;
    const enlaces = enlacesBle({ estado: e, ligaduras: [lig("b1", "N1"), lig("b2", "N2")], ahora: AHORA, caidas: {}, cifrado: { b1: "sin-cifrar", b2: "cifrado" } });
    const vias = enlaces.map((x) => ({ conectorId: "ble", enlace: x, ficha: fichaDeTipo("ble", x) }));
    const p = planificarVias(dato("mensaje", 100, "privado"), vias, { ...ctx, ajustes: { exigirCifrado: true } });
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["ble:b2"]);
    expect(p.rechazadas.find((x) => x.enlaceId === "ble:b1")?.motivo).toMatch(/cifr/i);
  });

  it("700 KB por GATT y por L2CAP con el motor real: los dos íntegros con trozos de 10 KiB; el L2CAP (≈13× más caudal de prueba) tarda mucho menos", async () => {
    const g = cable(PERFIL.gatt, 31);
    const l = cable(PERFIL.l2cap, 32);
    const rg = await pareja(g.a, g.b).comenzar(bytesDePrueba(ARCHIVO_700K, 51));
    const rl = await pareja(l.a, l.b).comenzar(bytesDePrueba(ARCHIVO_700K, 51));
    for (const r of [rg, rl]) {
      expect(r.fase, r.motivo).toBe("completada");
      expect(r.integro).toBe(true);
      expect(r.trozos).toBe(Math.ceil(ARCHIVO_700K / (10 * KiB)));
    }
    expect(rg.ms).toBeGreaterThan(rl.ms * 2);
  }, 60_000);

  it("FAILOVER: el canal rápido L2CAP se cierra a mitad y el enlace sigue por GATT (el mismo cable baja de caudal sin cortarse): el archivo termina íntegro", async () => {
    const c = cable(PERFIL.l2cap, 33);
    const prom = pareja(c.a, c.b).comenzar(bytesDePrueba(ARCHIVO_700K, 52));
    await dormir(60);
    c.fijarIda({ latenciaMs: PERFIL.gatt.latenciaMs, bytesPorMs: PERFIL.gatt.bytesPorMs, mtu: PERFIL.gatt.mtu });
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 60_000);

  it("la trama de 16 KiB es el tope de los dos: un cable con MTU menor que el trozo en base64 NO cuelga al remitente (error del canal con motivo)", async () => {
    const c = cable({ ...PERFIL.gatt, mtu: 4 * KiB }, 34);
    const r = await pareja(c.a, c.b).comenzar(bytesDePrueba(60 * KiB, 53));
    expect(r.integro).toBe(false);
    expect(["error", "reanudando"]).toContain(r.fase);
  }, 40_000);

  it.skip("NO ES FALLO (revisión SIM1220: una sola radio vale si cabe GATT o L2CAP, lanas-propias.ts:206; nadie registra fallos de BLE): `lanaDeEnlace` (`matriz-enlaces.ts:440-442`) devuelve siempre «ble-gatt» para tipo «ble»; un fallo del canal rápido L2CAP se anota como fallo de GATT y la pareja aparta el carril equivocado", () => {
    const e = leerEstadoBle(estadoCrudo())!;
    const enlaces = enlacesBle({ estado: e, ligaduras: [lig("b1", "N1"), lig("b2", "N2")], ahora: AHORA, caidas: {} });
    // `ble:b2` va por el canal rápido (carril «rapido»): debería ser «ble-l2cap».
    expect(lanaDeEnlace(enlaces[1].id, enlaces[1].tipo)).toBe("ble-l2cap");
  });

  it.todo("GATT/L2CAP: `EnlaceDisponible` no lleva el carril; el planificador solo los separa por el caudal medido. Sin medir (`kbps` null) un GATT y un L2CAP son indistinguibles para planificar");
  it.todo("L2CAP: el trozo de archivo (10 KiB) y la trama (16 KiB) son los de GATT; el canal rápido podría llevar tramas mayores y no se aprovecha. Medir el caudal real con tramas de 32/64 KiB");
  it.todo("GATT: el MTU de ATT (`paquete`, 20–512 B) y la fragmentación por escritura viven en la app nativa (`ble.rs`); en TypeScript solo se ve el tope de trama, no se puede simular la pérdida por paquete ATT");
  it.todo("Cristal: `MEDIOS` solo tiene «ble» y `CAPACIDAD_KBPS.ble = 1000` para GATT y L2CAP por igual; el GATT medido (≈ 60 kbps) queda 16× por debajo de lo que supone la puntuación de ancho de banda");
});

/* ══════════════════════════ 4 · Cruce: medio × capa × formato ══════════════════════════ */

describe("SIM1220-MEDIOS · matriz de los medios nuevos: formato × capa (público/privado/interno)", () => {
  const FORMATOS: Array<[string, TipoDato, number]> = [
    ["archivo de 700 KB", "archivo", ARCHIVO_700K],
    ["voz en vivo", "flujo-audio", 0],
    ["control remoto (120 B)", "control", 120],
  ];
  /** [escalón, primer enlace] esperado por medio y formato (medio solo, valores de prueba). */
  const ESPERADO: Record<string, Record<string, [string, string]>> = {
    "TURN (cuenta reenviada)": { "archivo de 700 KB": ["completo", "cuenta:turn"], "voz en vivo": ["audio", "cuenta:turn"], "control remoto (120 B)": ["completo", "cuenta:turn"] },
    "internet directo (sin TURN)": { "archivo de 700 KB": ["completo", "cuenta:directo"], "voz en vivo": ["audio", "cuenta:directo"], "control remoto (120 B)": ["completo", "cuenta:directo"] },
    "AWDL (Apple)": { "archivo de 700 KB": ["completo", ID_AWDL], "voz en vivo": ["audio", ID_AWDL], "control remoto (120 B)": ["completo", ID_AWDL] },
    "Wi‑Fi Aware (Android)": { "archivo de 700 KB": ["completo", ID_AWARE], "voz en vivo": ["audio", ID_AWARE], "control remoto (120 B)": ["completo", ID_AWARE] },
    "BLE GATT": { "archivo de 700 KB": ["miniatura", "ble:b1"], "voz en vivo": ["audio", "ble:b1"], "control remoto (120 B)": ["completo", "ble:b1"] },
    "BLE L2CAP (canal rápido)": { "archivo de 700 KB": ["miniatura", "ble:b2"], "voz en vivo": ["audio", "ble:b2"], "control remoto (120 B)": ["completo", "ble:b2"] },
  };
  for (const [medio, mk] of Object.entries(MEDIOS_NUEVOS)) {
    for (const [formato, tipo, bytes] of FORMATOS) {
      const [esc, id] = ESPERADO[medio][formato];
      it(`${formato} por ${medio} → ${esc} por ${id}`, () => {
        const p = planificarVias(dato(tipo, bytes), [mk()], ctx);
        expect(p.escalon).toBe(esc);
        expect(p.pasos[0]?.enlaceId).toBe(id);
      });
    }
  }

  it("LÍMITE conocido (pendiente 6): para estos medios el plan de lo PRIVADO e INTERNO es idéntico al de lo PÚBLICO; la privacidad la impone el cristal (E2E obligatorio) y «Exigir cifrado», no el planificador", () => {
    for (const [medio, mk] of Object.entries(MEDIOS_NUEVOS)) {
      for (const [formato, tipo, bytes] of FORMATOS) {
        const pub = planificarVias(dato(tipo, bytes, "publico"), [mk()], ctx);
        for (const priv of ["privado", "interno"] as const) expect(planificarVias(dato(tipo, bytes, priv), [mk()], ctx), `${medio} · ${formato} · ${priv}`).toEqual(pub);
      }
    }
  });

  it("con «Exigir cifrado» y el otro lado «sin cifrar», NINGUNO de los seis medios lleva el dato privado: espera con propuesta (no sale en claro)", () => {
    const c: ContextoVias = { ...ctx, ajustes: { exigirCifrado: true } };
    for (const [medio, mk] of Object.entries(MEDIOS_NUEVOS)) {
      const v = mk();
      const sin = { ...v, enlace: { ...v.enlace, cifrado: "sin-cifrar" as const } };
      const p = planificarVias(dato("mensaje", 100, "privado"), [sin], c);
      expect(p.escalon, medio).toBe("ninguno");
      expect(p.proponer, medio).toBe(true);
    }
  });

  it("el cristal ve los medios nuevos como los que ya conoce (TURN→webrtc, AWDL/Aware→wifi-lan, GATT/L2CAP→ble): la política E2E es la misma y privado sin E2E no es apto en ninguno", () => {
    for (const medio of ["webrtc", "wifi-lan", "ble"] as const) {
      const p = politicaDeTransporte("privado", medio, ARCHIVO_700K);
      expect(p.permitido && p.cifradoE2E).toBe(true);
      const senal = { de: "A", a: "B", medio, rttMs: 30, anchoBandaKbps: 500, perdidaPct: 0, vistaEn: 1 };
      const d = { id: "d", clase: "privado" as const, tipo: "mensaje" as const, bytes: 200, prioridad: 1 as const, origen: "A", destino: "B" };
      expect(viabilidad(d, senal, { cuentaDe: () => "c", cifradoE2E: false }).apto, medio).toBe(false);
      expect(viabilidad(d, senal, { cuentaDe: () => "c", cifradoE2E: true }).apto, medio).toBe(true);
    }
  });

  it("LÍMITE: el catálogo de medios del cristal NO tiene «turn», «awdl», «wifi-aware», «ble-gatt» ni «ble-l2cap» (los agrupa en webrtc / wifi-lan / ble)", () => {
    for (const m of ["turn", "awdl", "wifi-aware", "ble-gatt", "ble-l2cap"]) expect(esMedio(m), m).toBe(false);
    expect(MEDIOS).toContain("ble");
    expect(CAPACIDAD_KBPS.ble).toBe(1000);
  });

  it.todo("Cristal: añadir «turn» como medio propio (con su coste de datos y latencia extra) para que el cristal pueda preferir un directo lento antes que un relevo; hoy TURN y WebRTC directo puntúan igual");
  it.todo("Reticulum/Meshtastic reales y duty cycle: fuera de este frente (ver el informe SIM1216, pendiente 3)");
});
