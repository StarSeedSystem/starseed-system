/**
 * LAB1220F · banco de simulación — LA MISMA orden universal en el mundo simulado (SIM1220) y por la malla.
 *
 * El «mundo» que ejecuta la prueba es el arnés `banco-simulacion-arnes.ts` (cable de mentira con fallos) con las
 * piezas REALES de debajo: el motor de archivos (`crearMotorArchivos`) en los dos extremos, y la huella SHA-256
 * calculada a cada lado sobre lo que de verdad salió y llegó. La orden viaja firmada por OTRO cable simulado (tableta
 * → Mac) con el mismo nodo de órdenes que usan los aparatos (`orden-universal-malla.ts`), y el veredicto que vuelve
 * es el mismo que da `evaluarCriterios` sobre lo medido y el mismo que da ejecutarla directamente en el mundo.
 * Los números son de simulación (no medidos en aparatos) y así se dice en la vía («simulado»).
 */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type ConfigMotorArchivos, type MotorArchivos } from "@/lib/network/archivos-malla";
import { crearEnlaceSim, esperarHasta, bytesDePrueba, type FallosCable } from "./banco-simulacion-arnes";
import type { MundoMalla } from "@/lib/banco-llamadas/ordenes-malla";
import { ejecutarOrdenUniversal, evaluarCriterios, leerOrdenUniversal, type OrdenUniversal } from "@/lib/banco-llamadas/orden-universal";
import { crearNodoOrdenes } from "@/lib/banco-llamadas/orden-universal-malla";
import { BOARD, CUENTA, MAC, crearAparatoPrueba, nonceDePrueba, ordenCruda, type AparatoPrueba } from "@/lib/banco-llamadas/__tests__/ayudas-orden-universal";

const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const TERMINALES = new Set(["completada", "error", "rechazada", "cancelada"]);
const CFG_RAPIDA: ConfigMotorArchivos = {
    tamanoChunkBase64: 4096,
    esperaTrozosFaltantesMs: 250,
    intervaloLatidoMs: 100,
    esperaSinNoticiasMs: 3000,
    esperaVerificacionMs: () => 4000,
    reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 },
};

/** Un `MundoMalla` sobre el arnés: el cable entre el aparato que ejecuta (A) y el destino (B). */
function mundoSimulado(o: { cable?: FallosCable; carriles?: string[] } = {}): MundoMalla {
    const carriles = new Set(o.carriles ?? ["auto", "lan-tcp"]);
    return {
        carrilDisponible: (v) => carriles.has(v),
        async enviarMensaje() {
            const e = crearEnlaceSim({ ida: o.cable ?? {}, vuelta: o.cable ?? {} });
            const id = `ping-${Math.random().toString(36).slice(2)}`;
            let copias = 0;
            e.b.alMensaje((d) => {
                if (typeof d !== "string" || !d.includes(id)) return;
                copias++;
                if (copias === 1) e.b.enviar(JSON.stringify({ t: "pong", id }));
            });
            let llego = 0;
            const t0 = Date.now();
            e.a.alMensaje((d) => {
                if (!llego && typeof d === "string" && d.includes(id)) llego = Date.now();
            });
            e.a.enviar(JSON.stringify({ t: "ping", id }));
            const acuse = await esperarHasta(() => llego > 0, 3000);
            await new Promise((r) => setTimeout(r, 30)); // deja llegar un posible duplicado
            const r = { ok: true, acuse, via: "lan-tcp (simulado)", ms: acuse ? llego - t0 : 3000 };
            // Los duplicados los cuenta el destino: es un dato medido por el simulador, no inventado.
            return Object.assign(r, { duplicados: Math.max(0, copias - 1) });
        },
        async enviarArchivo(_destino, bytes) {
            const e = crearEnlaceSim({ ida: o.cable ?? {}, vuelta: o.cable ?? {} });
            const recibidos = new Map<string, Blob>();
            const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG_RAPIDA });
            const motorB: MotorArchivos = crearMotorArchivos({
                almacen: crearAlmacenEnMemoria(),
                ...CFG_RAPIDA,
                onOfertaEntrante: (of) => motorB.aceptarOferta(of.id),
                onCompletado: (es, b) => recibidos.set(es.id, b),
            });
            e.a.alMensaje((d) => motorA.manejarMensaje(e.a, d));
            e.b.alMensaje((d) => motorB.manejarMensaje(e.b, d, { mismaCuenta: true, verificarPermiso: () => true }));
            const datos = bytesDePrueba(bytes, bytes);
            const t0 = Date.now();
            const env = await motorA.enviarArchivo(e.a, new Blob([new Uint8Array(datos)]), "prueba.bin", { tipo: "dispositivo", id: "B" }, { tipoMime: "application/octet-stream" });
            await esperarHasta(() => TERMINALES.has(motorA.estadoDe(env.id)?.fase ?? "") && (motorA.estadoDe(env.id)?.fase !== "completada" || recibidos.has(env.id)), 20_000);
            const ms = Math.max(1, Date.now() - t0);
            const fase = motorA.estadoDe(env.id)?.fase;
            const blob = recibidos.get(env.id);
            const huellaOrigen = sha(datos);
            if (fase !== "completada" || !blob) return { ok: false, huellaOrigen, huellaDestino: "", via: "lan-tcp (simulado)", kbps: 0, motivo: motorA.estadoDe(env.id)?.motivo ?? fase ?? "fallo" };
            return { ok: true, huellaOrigen, huellaDestino: sha(await blob.arrayBuffer()), via: "lan-tcp (simulado)", kbps: Math.round((bytes * 8) / ms) };
        },
        async hacerLlamada() {
            return { ok: false, medio: "webrtc" as const, audio: false, video: false, reanudacionMs: 0, motivo: "sin-llamada-en-este-banco" };
        },
    };
}

let board: AparatoPrueba;
let mac: AparatoPrueba;
beforeAll(async () => {
    board = await crearAparatoPrueba(CUENTA, BOARD);
    mac = await crearAparatoPrueba(CUENTA, MAC);
});

/** Tableta (lanza) y Mac (ejecuta en el mundo simulado), unidas por un cable de control simulado. */
function laboratorio(mundo: MundoMalla) {
    const control = crearEnlaceSim({ semilla: 3, ida: { latenciaMs: 5 }, vuelta: { latenciaMs: 5 } });
    const extremo = { [BOARD]: control.a, [MAC]: control.b } as const;
    const base = { subtle: globalThis.crypto.subtle, ahora: () => Date.now(), cuentaPropia: () => CUENTA, claves: () => [board.clave, mac.clave], nonce: nonceDePrueba };
    const enviarDesde = (yo: string) => async (neurona: string, cuerpo: unknown) => {
        if (neurona === yo || !(neurona in extremo)) return false;
        return extremo[yo as keyof typeof extremo].enviar(JSON.stringify(cuerpo));
    };
    const tableta = crearNodoOrdenes({ ...base, yo: () => BOARD, firmar: board.firmar, enviar: enviarDesde(BOARD), mundo: () => mundo });
    const macNodo = crearNodoOrdenes({ ...base, yo: () => MAC, firmar: mac.firmar, enviar: enviarDesde(MAC), mundo: () => mundo });
    control.a.alMensaje((d) => void tableta.recibir(JSON.parse(String(d))));
    control.b.alMensaje((d) => void macNodo.recibir(JSON.parse(String(d))));
    return { tableta, control };
}

function orden(extra: Record<string, unknown>): OrdenUniversal {
    const r = leerOrdenUniversal(ordenCruda(Date.now(), extra), { ahora: Date.now() });
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

const quitarId = (v: { criterios: Array<{ nombre: string; estado: string }>; estado: string; motivo: string; verde: boolean }) => ({
    estado: v.estado,
    motivo: v.motivo,
    verde: v.verde,
    criterios: v.criterios.map((c) => `${c.nombre}:${c.estado}`),
});

describe("LAB1220F · la misma orden universal en el simulador y por la malla", () => {
    const casos: Array<{ nombre: string; orden: Record<string, unknown>; cable?: FallosCable; espera: { estado: string; motivo: string } }> = [
        {
            nombre: "archivo de 300 KB por un cable sano: acuse, huella igual y caudal → verde",
            orden: { carga: { tipo: "archivo", bytes: 300_000 }, criterios: { acuse: true, huellaIgual: true, kbpsMin: 1 } },
            espera: { estado: "ok", motivo: "ok" },
        },
        {
            nombre: "archivo con pérdida del 5 % de los trozos: el motor real recupera y la huella del destino coincide",
            orden: { carga: { tipo: "archivo", bytes: 120_000 }, criterios: { acuse: true, huellaIgual: true } },
            cable: { perdida: 0.05, soloTrozos: true },
            espera: { estado: "ok", motivo: "ok" },
        },
        {
            nombre: "mensaje por un cable lento: latencia por encima de lo pedido → fallo del criterio",
            orden: { carga: { tipo: "mensaje" }, criterios: { acuse: true, latenciaMaxMs: 100 } },
            cable: { latenciaMs: 120 },
            espera: { estado: "fallo", motivo: "criterio:latenciaMaxMs" },
        },
        {
            nombre: "mensaje por un cable que duplica: el destino lo cuenta → fallo de sinDuplicados",
            orden: { carga: { tipo: "mensaje" }, criterios: { acuse: true, sinDuplicados: true } },
            cable: { duplicar: 1 },
            espera: { estado: "fallo", motivo: "criterio:sinDuplicados" },
        },
        {
            nombre: "carril que el mundo no tiene: falla sin probar otro",
            orden: { carga: { tipo: "mensaje" }, ruta: { via: "ble-l2cap" }, criterios: { acuse: true } },
            espera: { estado: "fallo", motivo: "carril-no-disponible" },
        },
    ];

    for (const c of casos) {
        it(c.nombre, async () => {
            const u = orden(c.orden);
            // 1) Por la malla: la tableta la firma y la manda; la Mac la verifica, la ejecuta en el mundo simulado y devuelve lo medido firmado.
            const { tableta } = laboratorio(mundoSimulado({ cable: c.cable }));
            const lanzada = await tableta.lanzar(u, { esperaMs: 25_000 });
            expect(lanzada.veredicto).toMatchObject(c.espera);
            expect(lanzada.resultado).toBeDefined();
            // El veredicto que vale es exactamente el de evaluarCriterios sobre lo medido, y coincide con el del ejecutor.
            expect(quitarId(lanzada.veredicto)).toEqual(quitarId(evaluarCriterios(u, lanzada.resultado!)));
            expect(quitarId(lanzada.veredictoEjecutor!)).toEqual(quitarId(lanzada.veredicto));
            // 2) Directamente en el mundo simulado (el camino de un aparato sin malla): mismo veredicto.
            const directa = await ejecutarOrdenUniversal(u, mundoSimulado({ cable: c.cable }));
            expect(quitarId(directa.veredicto)).toEqual(quitarId(lanzada.veredicto));
        }, 60_000);
    }
});
