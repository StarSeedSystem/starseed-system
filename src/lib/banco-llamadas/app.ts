/**
 * Banco de llamadas · el actor montado en la app de la Mac (ORD1114P). Una instancia por página; el
 * estado vive en memoria (al recargar o cerrar la app queda apagado, contrato de la ronda §4.1 regla 1).
 */
import { marcarTrabajo, terminarTrabajo } from "@/lib/actualizaciones/trabajo-en-marcha";
import { ActorBanco, SONDEO_MS, type EstadoApp } from "./actor";
import { EVENTO_CAMBIO, SesionHacia } from "@/lib/control-remoto/canal";
import {
    leerOrdenMalla,
    ejecutarOrdenMalla,
    conTope,
    lineaFinMalla,
    resultadoArchivoDesdeAcuse,
    BYTES_DEFECTO,
    BYTES_MAX,
    HUELLA_SIN_MEDIR,
    type MundoMalla,
    type OrdenMalla,
    type PlanPrueba,
    type TramoVia,
    type ViaMalla,
} from "./ordenes-malla";
import { leerLecturaMedios } from "./medios-llamada";
import { esLlamadaDePrueba, HILO_GRUPO_BANCO, TOPE_DESCARGA_MS, type QueLectura, type VentanaInicio } from "./ordenes-dentro";
import { delegarPrueba, MAX_LINEA, type FinPrueba } from "./prueba-remota";
import type { EnvioNeurona } from "@/lib/mensajeria/neuronas/buzon";
import type { MensajeMalla } from "@/lib/mensajeria/neuronas/bandeja";
import type { ViaMensaje } from "@/lib/mensajeria/medios/tipos";
import type { ResultadoArchivoNeurona } from "@/lib/mensajeria/neuronas/archivos-neurona";
import type { Args } from "@/lib/control-remoto/niveles";
import { esAppNativa } from "@/lib/nativa/puente";
import type { EnlaceLocalVivo } from "@/lib/malla/registro-enlaces-locales";
import type { EnlaceGrupo } from "@/lib/llamadas/grupo-malla";

let actor: ActorBanco | null = null;
let reloj: ReturnType<typeof setInterval> | null = null;
let relojPrueba: ReturnType<typeof setInterval> | null = null; // PRU1128A: sondeo ligero para órdenes prueba-control sin serie armada
let dejarDeVigilar: (() => void) | null = null; // ORD1114Q
const sesiones = new Map<string, SesionHacia>();
let ultimo: EstadoApp | null = null; // BAN1115D: lo último que la app informó de sí misma (la banda lo enseña)
let bancoDisponible = false; // PRU1128A: si el GET /api/banco-llamadas responde disponible:true

function avisar(): void {
    try {
        window.dispatchEvent(new CustomEvent(EVENTO_CAMBIO));
    } catch {
        /* sin ventana */
    }
}

// PENA2: con la ventana en otro escritorio macOS frena `setInterval`; Rust emite este latido cada 20 s mientras la serie
// está armada (`banco_latido_activar`). Fuera de la app nativa no hace nada. Sin el paquete @tauri-apps/api: puente global.
const EVENTO_LATIDO = "banco-llamadas-latido";
const SALTO_LATIDO_MS = 5_000;
type PuenteLatido = { core?: { invoke?: (c: string, a?: Record<string, unknown>) => Promise<unknown> }; event?: { listen?: (e: string, f: () => void) => Promise<() => void> } };
let latido: { quitar: (() => void) | null } | null = null;
let ultimoSondeo = { t: 0, por: "reloj" };

function puente(): PuenteLatido | null {
    return (globalThis as { __TAURI__?: PuenteLatido }).__TAURI__ ?? null;
}

/** Un paso del sondeo; el latido cede ante cualquier sondeo de hace <5 s y el reloj ante un latido de hace <5 s. */
function sondear(por: "reloj" | "latido"): void {
    const t = Date.now();
    const reciente = t >= ultimoSondeo.t && t - ultimoSondeo.t < SALTO_LATIDO_MS;
    if (reciente && (por === "latido" || ultimoSondeo.por === "latido")) return;
    ultimoSondeo = { t, por };
    void actor?.vuelta().then((r) => {
        guardar();
        if (r === "vencida" || r === "hecha" || r.startsWith("rechazada")) avisar();
        if (!actor?.estado()) quitarLatido();
    });
}

function activarLatido(): void {
    const p = puente();
    if (latido || typeof p?.event?.listen !== "function" || typeof p.core?.invoke !== "function") return;
    const mio: { quitar: (() => void) | null } = { quitar: null };
    latido = mio;
    void (async () => {
        try {
            const quitar = await p.event!.listen!(EVENTO_LATIDO, () => sondear("latido"));
            if (latido === mio) mio.quitar = quitar;
            else return quitar(); // se apagó mientras se montaba el oyente
            await p.core!.invoke!("banco_latido_activar", { activo: true });
        } catch {
            /* sin latido la serie sigue con el reloj de la página; al volver a armar se reintenta */
            if (latido === mio) latido = null;
            mio.quitar?.();
        }
    })();
}

function quitarLatido(): void {
    const mio = latido;
    latido = null;
    if (!mio) return;
    try {
        mio.quitar?.();
        void puente()?.core?.invoke?.("banco_latido_activar", { activo: false })?.catch(() => undefined);
    } catch {
        /* nada que quitar */
    }
}

// PRU1128A: sondeo ligero para órdenes prueba-control (cada 5 s), independiente de la serie armada.
// Arranca al montar la app SOLO si GET /api/banco-llamadas responde disponible:true (servidor local de la Mac y carpeta creada por el director de pruebas).
// Solo atiende órdenes 'prueba-control'; las órdenes de llamada siguen exigiendo la serie armada por la persona.
// Con la ventana en otro escritorio debe seguir (reutiliza el latido nativo banco_latido_activar).
const SONDEO_PRUEBA_MS = 5_000;
let ultimoSondeoPrueba = { t: 0, por: "reloj" as "reloj" | "latido" };

async function comprobarBancoDisponible(): Promise<boolean> {
    try {
        const r = await fetch("/api/banco-llamadas", { cache: "no-store" });
        if (!r.ok) return false;
        const j = (await r.json()) as { disponible?: boolean };
        return !!j.disponible;
    } catch {
        return false;
    }
}

function sondearPrueba(por: "reloj" | "latido"): void {
    const t = Date.now();
    const reciente = t >= ultimoSondeoPrueba.t && t - ultimoSondeoPrueba.t < SALTO_LATIDO_MS;
    if (reciente && (por === "latido" || ultimoSondeoPrueba.por === "latido")) return;
    ultimoSondeoPrueba = { t, por };
    if (!bancoDisponible) return;
    void actor?.vuelta().then((r) => {
        if (r === "prueba-aceptada" || r.startsWith("prueba-rechazada") || r === "caducada" || r === "sin-escritura" || r === "escritura-fallo") {
            avisar();
        }
    });
    void sondearOrdenMalla(); // BAN1130M: órdenes hermanas de la malla (mensaje/archivo/llamada)
}

function activarLatidoPrueba(): void {
    const p = puente();
    if (typeof p?.event?.listen !== "function" || typeof p.core?.invoke !== "function") return;
    void (async () => {
        try {
            await p.event!.listen!(EVENTO_LATIDO, () => sondearPrueba("latido"));
            await p.core!.invoke!("banco_latido_activar", { activo: true });
        } catch {
            /* sin latido la prueba sigue con el reloj de la página */
        }
    })();
}

function iniciarSondeoPrueba(): void {
    if (relojPrueba) return;
    relojPrueba = setInterval(() => sondearPrueba("reloj"), SONDEO_PRUEBA_MS);
    activarLatidoPrueba();
}

function pararSondeoPrueba(): void {
    if (relojPrueba) clearInterval(relojPrueba);
    relojPrueba = null;
    // No quitamos el latido aquí porque puede ser compartido con el sondeo de serie
}

// VEN1115L: lo armado se guarda en el aparato (con su caducidad) para que una recarga de la interfaz no apague la serie.
export const CLAVE_ARMADO = "starseed.banco-llamadas.armado";
interface Guardado {
    con: string;
    hasta: number;
    restantes: number;
}
let restaurando: Guardado | null = null;

function guardar(): void {
    try {
        const a = actor?.estado();
        if (a) window.localStorage.setItem(CLAVE_ARMADO, JSON.stringify({ con: a.con, hasta: a.hasta, restantes: a.restantes }));
        else window.localStorage.removeItem(CLAVE_ARMADO);
    } catch {
        /* sin almacenamiento: la serie sigue, solo que no sobrevive a una recarga */
    }
}

function olvidar(): void {
    try {
        window.localStorage.removeItem(CLAVE_ARMADO);
    } catch {
        /* sin almacenamiento */
    }
}

function iso(t: number): string {
    return new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function marcarBanco(detalle: string, neurona: string | null): void {
    void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => m.anotarLlamada("banco", neurona, detalle)).catch(() => undefined);
}

/** BAN1222F: ¿es esta la ventana de arriba? Una copia de la app dentro de un marco no tiene el puente nativo. */
export function marcoDeLaPagina(w: { top?: unknown; self?: unknown } | undefined = typeof window === "undefined" ? undefined : window): "top" | "marco" {
    try {
        return !w || w.top === w.self ? "top" : "marco";
    } catch {
        return "marco"; // un marco de otro origen ni deja leer `top`
    }
}

/**
 * BAN1222F: toma la orden en el servidor de la Mac antes de ejecutarla; solo la página que la crea la ejecuta.
 * Un servidor sin la toma (400) deja seguir, como antes; ya-tomada o un fallo de red, no.
 * PSP0101A: solo la toma la app. Una ventana del navegador en localhost:9002 también sondea, tiene otra identidad y no
 * tiene la clave de este aparato: la tomaba antes que la app y contestaba «desde-sin-aparato».
 */
export async function tomarOrden(id: string, f: typeof fetch = fetch, marco = marcoDeLaPagina(), nativa = esAppNativa()): Promise<boolean> {
    if (!nativa) return false;
    try {
        const r = await f("/api/banco-llamadas", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tipo: "tomar-orden", id, marco }),
            cache: "no-store",
        });
        if (r.status === 400) return true;
        if (!r.ok) return false;
        const j = (await r.json()) as { ok?: unknown };
        return j.ok === true;
    } catch {
        return false;
    }
}

/** BAN1130M: escribe el resultado de una orden de prueba como `<id>.resultado.json` (mismo POST que prueba-control). */
async function escribirResultadoPrueba(id: string, resultado: { ok: boolean; motivo: string; linea?: string }): Promise<void> {
    await fetch("/api/banco-llamadas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo: "resultado-prueba", id, resultado }),
        cache: "no-store",
    }).catch(() => undefined);
}

/* ── PSP1224A · órdenes a otra neurona de la cuenta ── */

function sesionCon(neurona: string): SesionHacia {
    let s = sesiones.get(neurona);
    if (!s) {
        s = new SesionHacia(neurona);
        sesiones.set(neurona, s);
    }
    return s;
}

const esPropia = async (neurona: string): Promise<boolean> => (await import("./prueba-remota-real")).soyEstaNeurona(neurona);

async function contestarEn(neurona: string): Promise<{ ok: boolean; motivo?: string }> {
    const r = await conTope(sesionCon(neurona).orden("contestar", { camara: true, banco: { esc: "malla", serie: "dentro", n: 1 } }), 10_000, null); // PSP0101C: la marca dice que es una prueba
    return r ? { ok: r.ok, motivo: r.motivo } : { ok: false, motivo: "orden-sin-respuesta" };
}

/** PSP0102J · saca a esa neurona de la llamada de prueba en la que siga; la de una persona no se toca. */
async function soltarPrueba(neurona: string, ventana: VentanaInicio | null, topeMs = 20_000): Promise<{ ok: boolean; motivo: string }> {
    const s = sesionCon(neurona);
    const sacar = async () => {
        const est = await s.orden("leer-estado");
        if (!est.ok) return { ok: false, motivo: est.motivo };
        const llamada = (est.resultado as { llamada?: unknown } | undefined)?.llamada;
        if (!llamada) return { ok: true, motivo: "sin-llamada" };
        if (!esLlamadaDePrueba(llamada, ventana)) return { ok: false, motivo: "no-es-de-prueba" };
        const r = await s.orden("colgar");
        marcarBanco(`suelta prueba neurona=${neurona.slice(0, 8)} resultado=${r.ok ? "ok" : r.motivo}`, neurona);
        return { ok: r.ok, motivo: r.ok ? "ok" : r.motivo };
    };
    return conTope(sacar(), topeMs, { ok: false, motivo: "sin-respuesta" });
}

/** `null`: esta misma neurona. */
async function leerNeurona(neurona: string | null, que: QueLectura): Promise<{ ok: boolean; motivo?: string; datos?: Record<string, unknown> }> {
    try {
        if (!neurona) return { ok: true, datos: await (await import("@/lib/control-remoto/lecturas-pruebas")).LECTURAS[que]() };
        const r = await sesionCon(neurona).orden(`leer-${que}`);
        return r.ok ? { ok: true, datos: (r.resultado ?? {}) as Record<string, unknown> } : { ok: false, motivo: r.motivo };
    } catch (e) {
        return { ok: false, motivo: e instanceof Error ? e.message.slice(0, 60) : "fallo" };
    }
}

/** LAB1220A · las costuras de E/S del mundo real (las pruebas sustituyen las que necesitan; el resto, las de la app). */
export interface DepsMundoMalla {
    enviarANeurona?(e: EnvioNeurona): Promise<MensajeMalla>;
    enviarArchivosANeurona?(e: { clave: string; destino: { neuronDeviceId: string }; archivos: File[]; plan?: PlanPrueba; esperarAcuseMs?: number }): Promise<Array<Pick<ResultadoArchivoNeurona, "ok" | "mensaje" | "aviso" | "fin">>>;
    /** ¿Está el carril (o la ruta por relevo) que pide la orden hacia ESE destino? Solo se pregunta para vías que no son auto ni cuenta. */
    disponibilidad?(via: ViaMalla, destino: string, plan: PlanPrueba): Promise<{ ok: boolean; motivo?: string; detalle?: string }>;
    esDeMiCuenta?(neurona: string): Promise<boolean>;
    ahora?(): number;
}

/** LAB1220A · carril real, relevo y tramos de la vía de un mensaje enviado (nada inventado: lo que no consta no sale). */
async function rutaDeVia(v: ViaMensaje | undefined | null): Promise<{ via: string; relevo?: string | null; tramos?: TramoVia[] }> {
    const { carrilDeVia } = await import("@/lib/mensajeria/medios/plan-prueba");
    return { via: carrilDeVia(v ?? null), ...(v?.relevo ? { relevo: v.relevo.neurona } : {}), ...(v?.tramos?.length ? { tramos: v.tramos } : {}) };
}

/** LAB1220A · disponibilidad real: enlaces vivos con ESE destino del carril pedido, o la ruta forzada en el motor de relevo. */
async function disponibilidadReal(via: ViaMalla, destino: string, plan: PlanPrueba): Promise<{ ok: boolean; motivo?: string; detalle?: string }> {
    try {
        const pp = await import("@/lib/mensajeria/medios/plan-prueba");
        if (via === "rele") {
            const { alcanceForzado } = await import("@/lib/malla/relevo/real");
            const r = alcanceForzado(destino, pp.relevoForzadoDe(plan));
            return r.ok ? { ok: true } : { ok: false, motivo: r.motivo ?? "relevo-sin-alcance" };
        }
        const { candidatosPrueba } = await import("@/lib/mensajeria/medios/enviar");
        return pp.disponibilidadCarril(via, await candidatosPrueba({ neuronDeviceId: destino }));
    } catch {
        return { ok: false, motivo: "carril-no-disponible", detalle: "no se pudieron leer los enlaces" };
    }
}

/** LAB1220A · ¿Esta neurona es de mi cuenta? (espejo de la cuenta y malla de la cuenta). Sin dato, no se da por propia. */
async function esDeMiCuentaReal(neurona: string): Promise<boolean> {
    const n = neurona.toLowerCase();
    const ids = new Set<string>();
    try {
        const h = await import("@/lib/sin-internet/huellas-cuenta-vivas");
        await h.cargarEspejo();
        for (const id of h.idsNeuronasCuentaCacheados()) ids.add(String(id).toLowerCase());
    } catch {
        /* sin espejo */
    }
    try {
        const { snapshotMallaNeuronas } = await import("@/lib/network/malla-neuronas");
        for (const f of snapshotMallaNeuronas().misDispositivos) if (f.neuronId) ids.add(String(f.neuronId).toLowerCase());
    } catch {
        /* sin malla de la cuenta */
    }
    if (ids.has(n)) return true;
    // Prefijo de 8 (relevo nombrado corto): propio solo si lo es sin ambigüedad.
    return /^[0-9a-f]{8}$/.test(n) && [...ids].filter((x) => x.startsWith(n)).length === 1;
}

/** BAN1130M: la E/S real de las órdenes de la malla. Si un medio no está, la orden lo dice; nunca finge un acuse.
 *  LAB1220A: exportada con costuras para probar que el plan de la orden (via, relevo, vetar) llega al transporte. */
export function mundoMallaReal(d: DepsMundoMalla = {}): MundoMalla {
    const local = async (nombre: string, args: Args): Promise<unknown> => {
        const { ejecutarEnApp } = await import("@/lib/control-remoto/ejecutores");
        const { uidActual } = await import("@/lib/consumo/usuario");
        return ejecutarEnApp(nombre, args, { cuentaPropia: await uidActual() });
    };
    const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    // LAB1220A: el carril que se dice es el REAL de la vía (lan-tcp, ble, cuenta, rele…); sin dato, «desconocido». Nunca «auto».
    const motivoDe = (m: MensajeMalla): string | undefined => (m.aviso ? m.aviso.split(":")[0].replace(/[^A-Za-z0-9-]/g, "-").slice(0, 40) : undefined);
    // LAB1220D · las neuronas de MI cuenta (la lista de la cuenta): el id del banco (neuronDeviceId) y su id de malla.
    const neuronasCuenta = async (): Promise<Array<{ id: string; sync: string | null; esta: boolean }> | null> => {
        try {
            const { listNeurons } = await import("@/lib/neurons/neurons");
            const lista = await listNeurons();
            return lista.map((n) => ({ id: n.id.toLowerCase(), sync: n.capabilities?.syncDeviceId?.toLowerCase() ?? null, esta: !!n.isThisDevice }));
        } catch {
            return null;
        }
    };
    // Integración A+D: un relevo nombrado por sus 8 primeros hex (como admite LAB1220A) vale si es inequívoco en la lista.
    const deLaCuenta = (lista: Array<{ id: string; sync: string | null }>, n: string) => {
        const exacta = lista.find((x) => x.id === n || x.sync === n);
        if (exacta || !/^[0-9a-f]{8}$/.test(n)) return exacta ?? null;
        const por = lista.filter((x) => x.id.startsWith(n) || (x.sync?.startsWith(n) ?? false));
        return por.length === 1 ? por[0] : null;
    };
    return {
        ahora: d.ahora ?? (() => Date.now()),
        esDeMiCuenta: d.esDeMiCuenta ?? esDeMiCuentaReal,
        // LAB1220A: «auto» y «cuenta» como siempre; un carril fijo o «rele» solo si está vivo con ESE destino.
        carrilDisponible: async (via, destino, plan) => {
            if (via === "auto" || via === "cuenta") return { ok: true };
            return (d.disponibilidad ?? disponibilidadReal)(via, destino, plan);
        },
        enviarMensaje: async (destino, plan) => {
            try {
                const enviar = d.enviarANeurona ?? (await import("@/lib/mensajeria/neuronas/buzon")).enviarANeurona;
                const m = await enviar({ clave: destino, destino: { neuronDeviceId: destino }, texto: "[prueba-malla]", plan });
                const ok = m.estado === "confirmado" || m.estado === "enviado";
                return { ok, acuse: m.estado === "confirmado", ms: m.via?.latenciaMs ?? 0, ...(await rutaDeVia(m.via)), ...(ok ? {} : { motivo: motivoDe(m) }) };
            } catch (e) {
                return { ok: false, acuse: false, via: "desconocido", ms: 0, motivo: e instanceof Error ? e.message.slice(0, 40) : "fallo" };
            }
        },
        enviarArchivo: async (destino, bytes, plan) => {
            try {
                const enviar = d.enviarArchivosANeurona ?? (await import("@/lib/mensajeria/neuronas/archivos-neurona")).enviarArchivosANeurona;
                const { calcularSha256 } = await import("@/lib/malla/huella-archivo");
                // BAN1130M: el archivo en memoria respeta el por defecto (1 MB) y el tope (100 MB) de la orden.
                const n = Math.min(Math.max(Math.trunc(bytes) || BYTES_DEFECTO, 1), BYTES_MAX);
                // LAB1220B: contenido no trivial (no solo ceros), para que un trozo cambiado se note en la huella.
                const datos = new Uint8Array(n);
                for (let i = 0; i < n; i += 65_536) crypto.getRandomValues(datos.subarray(i, Math.min(n, i + 65_536)));
                const archivo = new File([datos], "prueba-malla.bin");
                const huellaOrigen = (await calcularSha256(datos)) ?? HUELLA_SIN_MEDIR;
                // LAB1220B: se espera el «ok» del destino con su huella; el tope crece con el tamaño, 20 min como mucho.
                // BAN1222A: por Bluetooth o por relevo el archivo va a ~3 kB/s (21-12): el tope cuenta 2 kB/s, no 100 kB/s.
                const topeMs = Math.min(90_000 + Math.ceil(n / 2), 20 * 60_000);
                // LAB1220A + LAB1220B: el plan de la orden llega al transporte Y se espera el acuse medido del destino.
                const r = await enviar({ clave: destino, destino: { neuronDeviceId: destino }, archivos: [archivo], plan, esperarAcuseMs: topeMs });
                const r0 = r[0];
                const fin = r0?.fin;
                const ruta = await rutaDeVia(r0?.mensaje.via);
                const motivoEnvio = r0 ? (r0.ok ? undefined : motivoDe(r0.mensaje) ?? r0.aviso?.slice(0, 40) ?? "fallo") : "sin-envio";
                const res = resultadoArchivoDesdeAcuse({
                    enviado: !!r0?.ok,
                    ...(motivoEnvio ? { motivo: motivoEnvio } : {}),
                    huellaOrigen,
                    via: ruta.via,
                    fase: fin?.fase ?? "sin-acuse",
                    ...(r0?.ok && fin?.motivo ? { motivo: fin.motivo.slice(0, 40) } : {}),
                    acuse: fin?.acuse ?? { huella: null, bytes: null, msTrozos: null, via: null, relevo: null },
                });
                return { ...res, ...ruta };
            } catch (e) {
                return { ok: false, huellaOrigen: "", huellaDestino: HUELLA_SIN_MEDIR, via: "desconocido", kbps: 0, motivo: e instanceof Error ? e.message.slice(0, 40) : "fallo" };
            }
        },
        // LAB1220D · solo si la lista de la cuenta la tiene; sin lista (o solo con este aparato) no se puede probar.
        mismaCuenta: async (neurona) => {
            const lista = await neuronasCuenta();
            if (!lista || !lista.some((x) => !x.esta)) return null;
            return deLaCuenta(lista, neurona.toLowerCase()) !== null;
        },
        // LAB1220D · GET de la URL de prueba por el túnel real de la puerta (Node hace el TLS de punta a punta; la página
        // abre el túnel con la ruta fijada por la sesión de prueba). Sin servicio de puerta nativo: «puerta-sin-tunel».
        pedirInternet: async (puerta, url, opc) => {
            const nada = { bytes: null, msPrimerByte: null, msTotal: null, ruta: null };
            const pi = await import("@/lib/malla/puerta/prueba-internet");
            if (!pi.recursoPorUrl(url)) return { ...nada, ok: false, motivo: "url-fuera-de-lista" };
            const { estadoPuerta } = await import("@/lib/malla/puerta/servicio");
            const e = estadoPuerta();
            if (!e.activo || !e.nativo) return { ...nada, ok: false, motivo: "puerta-sin-tunel" };
            const lista = await neuronasCuenta();
            const syncDe = (n: string): string | null => (lista ? deLaCuenta(lista, n.toLowerCase())?.sync ?? null : null);
            const sPuerta = syncDe(puerta);
            const sRelevo = opc.relevo ? syncDe(opc.relevo) : null;
            if (!sPuerta || (opc.relevo && !sRelevo)) return { ...nada, ok: false, motivo: "neurona-sin-id-malla" };
            const { postLocalPorDefecto } = await import("@/lib/malla/puerta/puente-local");
            const host = new URL(url).hostname;
            const ses = pi.abrirSesionPruebaInternet({ host, puerta: sPuerta, relevo: sRelevo, carril: pi.carrilDeVia(opc.via), hasta: Date.now() + 55_000 });
            const ctl = new AbortController();
            const corte = setTimeout(() => ctl.abort(), 50_000);
            const t0 = performance.now();
            try {
                const peticion = encodeURIComponent(JSON.stringify({ url, metodo: "GET", cabeceras: [["cache-control", "no-cache"]], prueba: ses.token }));
                const r = await postLocalPorDefecto()("fetch", null, { "x-puerta-peticion": peticion }, ctl.signal);
                const msPrimerByte = Math.round(performance.now() - t0); // Node escribe la cabecera al llegar la respuesta del sitio
                const meta = r.headers.get("x-puerta-respuesta");
                if (!r.ok || !meta) {
                    const j = (await r.json().catch(() => ({}))) as { error?: unknown };
                    return { ...nada, ok: false, motivo: ses.error ?? (typeof j.error === "string" ? j.error : `local-${r.status}`) };
                }
                const estadoHttp = (JSON.parse(decodeURIComponent(meta)) as { status?: number }).status;
                let bytes = 0;
                let cortada = false;
                const lector = r.body?.getReader();
                try {
                    for (;;) {
                        const { done, value } = (await lector?.read()) ?? { done: true, value: undefined };
                        if (done) break;
                        bytes += value?.length ?? 0;
                    }
                } catch {
                    cortada = true;
                }
                const msTotal = Math.round(performance.now() - t0);
                const a = ses.apertura;
                const nombreDe = (sync: string, pedidoSync: string | null, pedido: string | undefined): string => (pedido && sync === pedidoSync ? pedido : sync);
                const ruta = a ? { puerta: nombreDe(a.puerta, sPuerta, puerta), relevo: a.saltos > 0 ? nombreDe(a.vecino, sRelevo, opc.relevo) : null } : null;
                const { carrilDeEnlace } = await import("@/lib/malla/puerta/politica");
                const c = a ? carrilDeEnlace(/blue|ble/i.test(a.enlace) ? "ble" : "local", a.enlace) : null;
                // LAB1221 · el carril MEDIDO a su granularidad real (familia, sin el modo pedido) o «sin-medir»: así
                // `carril-distinto` puede saltar. Nunca se copia el carril del pedido.
                const via = pi.viaMedidaDeCarril(c);
                // Un cierre por cuota (u otra política) a media descarga es el motivo, aunque llegaran bytes.
                const mCierre = ses.cierre ? pi.motivoDePuerta(ses.cierre) : null;
                if (ses.cierre && (mCierre === "cupo-agotado" || mCierre === "politica-denegada")) return { ok: false, motivo: ses.cierre, bytes, msPrimerByte, msTotal, ruta, via };
                if (cortada) return { ok: false, motivo: ses.cierre ?? "descarga-cortada", bytes, msPrimerByte, msTotal, ruta, via };
                return { ok: true, ...(typeof estadoHttp === "number" ? { estadoHttp } : {}), bytes, msPrimerByte, msTotal, ruta, via };
            } catch (err) {
                return { ...nada, ok: false, motivo: ses.error ?? (ctl.signal.aborted ? "tiempo-agotado" : err instanceof Error ? err.message.slice(0, 40) : "fallo") };
            } finally {
                clearTimeout(corte);
                pi.cerrarSesionPruebaInternet(ses);
            }
        },
        hacerLlamada: async (destino, duracionMs) => {
            // BAN1221A: marcar, esperar a que la OTRA punta conteste (lo dice el motor), mantener y colgar.
            const { llamadaDeBanco } = await import("./llamada-malla");
            // BAN1222D · con la ventana de la Mac oculta, medios de prueba (WebKit no abre micro ni cámara sin verse).
            const mb = await import("@/lib/llamadas/medios-banco");
            mb.permitirMediosSinteticos(60_000);
            const r = await llamadaDeBanco(
                {
                    local,
                    estado: async () => {
                        const { leerLlamadas } = await import("@/lib/llamadas/store");
                        const a = leerLlamadas().activa;
                        if (!a) return { activa: false, contestada: false };
                        const e = a.motor.estado();
                        return { activa: true, contestada: !!e.contestada, camara: !!e.camara, via: a.via ?? null };
                    },
                    ahora: () => Date.now(),
                    dormir,
                    conTope,
                    pedirContestar: () => contestarEn(destino),
                    leerMedios: async () => {
                        const [aqui, alli] = await Promise.all([leerNeurona(null, "medios"), leerNeurona(destino, "medios")]);
                        return [leerLecturaMedios(aqui.datos), leerLecturaMedios(alli.datos)];
                    },
                },
                destino,
                duracionMs,
            ).finally(() => mb.cerrarMediosSinteticos());
            if (r.durContestadaS !== undefined || r.contestoTrasS !== undefined) {
                const { anotarLlamada } = await import("@/lib/llamadas/voz-datos/diagnostico");
                anotarLlamada("banco", destino, `llamada-malla contesto_tras_s=${r.contestoTrasS ?? "-"} dur_contestada_s=${r.durContestadaS ?? "-"} ok=${r.ok ? "si" : "no"}${r.motivo ? ` motivo=${r.motivo}` : ""}`);
            }
            return { ok: r.ok, medio: r.medio, audio: r.audio, video: r.video, reanudacionMs: r.reanudacionMs, ...(r.recepcion ? { recepcion: r.recepcion } : {}), ...(r.motivo ? { motivo: r.motivo } : {}) };
        },
        hacerLlamadaGrupo: async (destinos, duracionMs, plan) => {
            // GRP1222A · llamada de grupo sin servidor con esas neuronas; cada una contesta por orden de control (o a mano).
            const { llamadaGrupoDeBanco } = await import("./llamada-grupo-banco");
            const mb = await import("@/lib/llamadas/medios-banco");
            mb.permitirMediosSinteticos(120_000);
            const leer = async () => (await import("@/lib/llamadas/store")).leerLlamadas().activa;
            try {
                return await llamadaGrupoDeBanco(
                    {
                        empezar: async (pedidas) => {
                            const { enlacesLocalesVivos } = await import("@/lib/malla/registro-enlaces-locales");
                            const gm = await import("@/lib/llamadas/grupo-malla");
                            const motor = await import("@/lib/llamadas/grupo-malla-motor");
                            const { uidActual } = await import("@/lib/consumo/usuario");
                            const uid = await uidActual();
                            if (!uid) return { ok: false, motivo: "sin-cuenta", invitadas: [] };
                            const todos = enlacesLocalesVivos();
                            const elegidos = enlacesGrupoBanco(todos, pedidas, plan.via);
                            // GRP1223A: sin enlaces WebRTC locales, por el transporte de neurona (BLE / red local nativos, NEN1222I).
                            const porNeurona = elegidos.length ? [] : enlacesNeuronaGrupoBanco(pedidas, uid, plan.via);
                            if (!elegidos.length && !porNeurona.length) return { ok: false, motivo: `sin-enlace-local vivos=${todos.length}`, invitadas: [] };
                            const enlacesPlan = elegidos.length ? motor.enlacesParaGrupo(elegidos) : porNeurona;
                            const p = gm.planGrupoMalla({ miembros: [uid], miUid: uid, enlaces: enlacesPlan, pedido: "video" });
                            const neuronaDe = new Map<string, string>([
                                ...elegidos.map((e) => [e.id, String(e.par.neuronDeviceId ?? "").toLowerCase()] as [string, string]),
                                ...porNeurona.map((e) => [e.id, e.neurona as string] as [string, string]),
                            ]);
                            if (porNeurona.length) marcarBanco(`grupo por-neurona pedidas=${pedidas.length} invitadas=${p.invitados.length} fuera=${p.fuera.length}`, null);
                            const r = await motor.empezarLlamadaGrupoMalla({ hiloId: HILO_GRUPO_BANCO, tipoChat: "grupo", tipo: "video", titulo: "Prueba de grupo", miembros: [uid], plan: p });
                            const invitadas = p.invitados.map((i) => neuronaDe.get(i.enlaceId) ?? "").filter(Boolean);
                            return r.ok ? { ok: true, invitadas } : { ok: false, motivo: r.motivo ?? "no-marca", invitadas };
                        },
                        pedirContestar: contestarEn,
                        soltar: (neurona, desdeMs) => soltarPrueba(neurona, desdeMs === null ? null : { de: desdeMs - 5_000, a: Date.now() + 5_000 }, 10_000),
                        leerMedios: async () => leerLecturaMedios((await leerNeurona(null, "medios")).datos),
                        estado: async () => {
                            const a = await leer();
                            if (!a) return { activa: false, otros: 0 };
                            const e = a.motor.estado();
                            return { activa: true, otros: (e.participantes ?? []).filter((p) => !p.yo).length, camara: !!e.camara };
                        },
                        colgar: async () => {
                            if (await leer()) (await import("@/lib/llamadas/acciones")).colgarLlamada("orden");
                        },
                        ahora: () => Date.now(),
                        dormir,
                        anotar: (detalle) => marcarBanco(detalle, destinos[0] ?? null),
                    },
                    destinos,
                    duracionMs,
                );
            } finally {
                mb.cerrarMediosSinteticos();
            }
        },
        // PSP1224A · lecturas, descarga por varias neuronas y VPN.
        leerNeurona: async (neurona, que) => leerNeurona((await esPropia(neurona)) ? null : neurona, que),
        soltarPrueba: async (neurona, ventana) => soltarPrueba(neurona, ventana),
        descargar: async () => (await import("./descarga-banco")).descargaReal(TOPE_DESCARGA_MS),
        probarVpn: async (duracionMs) => (await import("./vpn-banco")).pruebaVpnReal(duracionMs),
        hacerEstacion: async (destinos, duracionMs) => {
            // EST1222A · estación PRIVADA de prueba emitida desde esta Mac; las neuronas la sintonizan por orden de control.
            const { estacionDeBanco } = await import("./estacion-banco");
            const eg = async () => (await import("@/lib/estaciones/estacion-global")).estacionGlobal();
            return estacionDeBanco(
                {
                    crear: async () => {
                        const { crearSesionEnVivo } = await import("@/lib/estaciones/crear-sesion");
                        const r = await crearSesionEnVivo({
                            fuente: "omnifrecuencias",
                            titulo: "Prueba de estación del banco",
                            enlace: "/estaciones",
                            params: { tipo: "omnifrecuencias", entonacion: { osciladores: [{ id: "banco", f: 432, onda: "sine", vol: 0.05, x: 0, y: 0, z: 0 }], volumen: 0.1 } },
                            privada: true,
                        });
                        if (!r.ok) return { ok: false, motivo: r.error };
                        const s = await (await eg()).sintonizar(r.enlaceControl);
                        return s.ok ? { ok: true, enlace: r.enlace } : { ok: false, motivo: s.motivo ?? "no-sintoniza-anfitrion" };
                    },
                    orden: async (neurona, nombre, args) => {
                        const r = await conTope(sesionCon(neurona).orden(nombre, args as Args), 15_000, null);
                        return r ? { ok: r.ok, motivo: r.motivo, resultado: r.resultado } : { ok: false, motivo: "orden-sin-respuesta" };
                    },
                    miFoto: async () => {
                        const f = (await eg()).sesionActual()?.foto();
                        return f ? { oyentes: f.oyentes, canales: f.canales.map((c) => ({ tipo: c.tipo, abierto: c.abierto })) } : null;
                    },
                    salir: async () => (await eg()).salir(),
                    ahora: () => Date.now(),
                    dormir,
                    anotar: (detalle) => marcarBanco(detalle, destinos[0] ?? null),
                },
                destinos,
                duracionMs,
            );
        },
    };
}

/**
 * GRP1222A · un enlace local vivo por neurona pedida (el de menor ida y vuelta), del carril pedido si la orden trae uno:
 * BLE si pide «ble-*», red local si pide «lan-tcp». Puro salvo leer el enlace.
 */
export function enlacesGrupoBanco(vivos: EnlaceLocalVivo[], pedidas: string[], via: string): EnlaceLocalVivo[] {
    const quiere = new Set(pedidas.map((p) => p.toLowerCase()));
    const esBle = (e: EnlaceLocalVivo) => /ble|blue/i.test(`${e.id} ${e.par.plataforma ?? ""}`);
    const mejor = new Map<string, { e: EnlaceLocalVivo; rtt: number }>();
    for (const e of vivos) {
        const n = String(e.par.neuronDeviceId ?? "").toLowerCase();
        if (!n || !quiere.has(n)) continue;
        let abierto = false;
        let rtt = Number.POSITIVE_INFINITY;
        try {
            abierto = e.abierto();
            rtt = e.rttMs() ?? Number.POSITIVE_INFINITY;
        } catch {
            abierto = false;
        }
        if (!abierto) continue;
        if (via.startsWith("ble-") && !esBle(e)) continue;
        if (via === "lan-tcp" && esBle(e)) continue;
        const antes = mejor.get(n);
        if (!antes || rtt < antes.rtt) mejor.set(n, { e, rtt });
    }
    return Array.from(mejor.values(), (x) => x.e);
}

/**
 * GRP1223A · un enlace «neurona:<id>» por neurona pedida, para la llamada de grupo por el transporte de neurona
 * (NEN1222I). Son aparatos de mi cuenta: llevan mi uid. Con «ble-*» se marcan como Bluetooth (solo voz).
 */
export function enlacesNeuronaGrupoBanco(pedidas: string[], uid: string, via: string): EnlaceGrupo[] {
    const vistas = new Set<string>();
    const out: EnlaceGrupo[] = [];
    for (const p of pedidas) {
        const n = p.toLowerCase();
        if (!n || vistas.has(n)) continue;
        vistas.add(n);
        out.push({ id: `neurona:${n}`, nombre: `neurona ${n.slice(0, 8)}`, abierto: true, uid, neurona: n, ...(via.startsWith("ble-") ? { esBluetooth: true } : {}) });
    }
    return out;
}

/** PSP1224A · corre la orden en esta neurona. Al acabar cierra el control que abrió con otras: que no quede encendido allí. */
export async function correrAqui(o: OrdenMalla): Promise<FinPrueba> {
    const antes = new Set(sesiones.keys());
    marcarTrabajo(`prueba:${o.id}`, TOPE_ORDEN_MS); // PSP0102A: también en la neurona que corre la orden de otra
    try {
        const r = await ejecutarOrdenMalla(o, mundoMallaReal());
        return { ok: r.ok, motivo: r.motivo, linea: lineaFinMalla(o, r) };
    } finally {
        terminarTrabajo(`prueba:${o.id}`);
        await cerrarNuevas(antes);
    }
}

async function cerrarNuevas(antes: Set<string>): Promise<void> {
    for (const [id, s] of [...sesiones]) {
        if (antes.has(id)) continue;
        sesiones.delete(id);
        await conTope(s.cerrar(), 5_000, undefined).catch(() => undefined);
    }
}

async function delegar(o: OrdenMalla, desde: string): Promise<FinPrueba> {
    const antes = new Set(sesiones.keys());
    const s = sesionCon(desde);
    try {
        return await delegarPrueba(o, { orden: (nombre, args) => s.orden(nombre, args as Args), ahora: () => Date.now(), dormir: (ms) => new Promise((r) => setTimeout(r, ms)) });
    } finally {
        await cerrarNuevas(antes);
    }
}

const hechasMalla = new Set<string>();
/** La prueba más larga (la descarga) tiene 8 min de tope. */
const TOPE_ORDEN_MS = 10 * 60_000;

/** BAN1130M: sondeo de las órdenes hermanas de la malla (mensaje/archivo/llamada), independiente de la serie armada. */
async function sondearOrdenMalla(): Promise<void> {
    if (!bancoDisponible) return;
    let orden: unknown = null;
    try {
        const r = await fetch("/api/banco-llamadas", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { disponible?: boolean; orden?: unknown };
        if (!j.disponible) return;
        orden = j.orden ?? null;
    } catch {
        return;
    }
    const o = leerOrdenMalla(orden);
    if (!o || hechasMalla.has(o.id)) return;
    hechasMalla.add(o.id);
    if (!(await tomarOrden(o.id))) return; // BAN1222F: otra página de la Mac ya la tiene
    marcarTrabajo(`orden:${o.id}`, TOPE_ORDEN_MS); // PSP0102A: una recarga perdería el resultado
    try {
        // PSP1224A · la orden de otra neurona la corre ella; aquí solo se le pide y se espera lo que diga.
        const fin = o.desde && !(await esPropia(o.desde)) ? await delegar(o, o.desde) : await correrAqui(o);
        const linea = fin.linea ?? lineaFinMalla(o, { ok: fin.ok, motivo: fin.motivo, durS: 0 });
        await escribirResultadoPrueba(o.id, { ok: fin.ok, motivo: fin.motivo.slice(0, 120), linea: linea.replace(/[\u0000-\u001f]+/g, " ").slice(0, MAX_LINEA) });
        marcarBanco(linea, o.destino);
        avisar();
    } catch (e) {
        // (BAN1220B) Un fallo de una orden no tumba el sondeo, pero se contesta: sin resultado el conductor
        // solo ve «sin respuesta de la app» y no sabe qué pasó.
        const motivo = `error-${String((e as { name?: unknown })?.name ?? "desconocido").replace(/[^A-Za-z0-9-]/g, "").slice(0, 32) || "desconocido"}`;
        try {
            await escribirResultadoPrueba(o.id, { ok: false, motivo });
            marcarBanco(lineaFinMalla(o, { ok: false, motivo, durS: 0 }), o.destino);
        } catch {
            /* sin disco: el conductor lo dirá */
        }
    } finally {
        terminarTrabajo(`orden:${o.id}`);
    }
}

/** PRU1128A: exportado para tests — crea el ActorBanco con sus dependencias reales (incluye escribirResultado). */
export function crear(): ActorBanco {
    return new ActorBanco({
        ahora: () => Date.now(),
        dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
        leer: async () => {
            const r = await fetch("/api/banco-llamadas", { cache: "no-store" });
            if (!r.ok) return null;
            const j = (await r.json()) as { disponible?: boolean; orden?: unknown; calma?: unknown };
            return j.disponible ? { orden: j.orden ?? null, calma: j.calma ?? null } : null;
        },
        marcar: (detalle, neurona) => {
            if (restaurando && detalle.startsWith("armada ")) {
                detalle = `armada con=${restaurando.con} hasta=${iso(restaurando.hasta)} restantes=${restaurando.restantes} origen=recarga`;
            }
            marcarBanco(detalle, neurona);
        },
        tableta: sesionCon,
        yo: () => {
            try {
                const id = window.localStorage.getItem("starseed.neuron.device-id");
                return id && /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
            } catch {
                return null;
            }
        },
        publicar: (estado) => {
            ultimo = estado;
            avisar();
            void fetch("/api/banco-llamadas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(estado), cache: "no-store" }).catch(() => undefined);
        },
        llave: async () => {
            const f = await import("@/lib/chats-genesis/firma-aparato");
            const spki = await f.spkiDelAparato().catch(() => null);
            const yo = await f.aparatoLocal().catch(() => null);
            return { tiene: spki === undefined ? null : !!spki, codigo: yo?.codigo ?? null };
        },
        local: async (nombre, args) => {
            const { ejecutarEnApp } = await import("@/lib/control-remoto/ejecutores");
            const { uidActual } = await import("@/lib/consumo/usuario");
            return ejecutarEnApp(nombre, args, { cuentaPropia: await uidActual() });
        },
        // PRU1128A: escribir el resultado de una orden prueba-control como <id>.resultado.json
        escribirResultado: async (id: string, resultado: { ok: boolean; motivo: string }) => {
            await escribirResultadoPrueba(id, resultado);
        },
    });
}

/** BAN1115D: el último informe de la app (clave, tableta elegida, si la aceptó, armada) o null si aún no hubo. */
export function ultimoInforme(): EstadoApp | null {
    return ultimo;
}

export function estadoBanco() {
    return actor?.estado() ?? null;
}

/** Lo enciende la persona en la Mac, para UNA tableta. */
export function armarBanco(tableta: string, horas?: number, llamadas?: number): boolean {
    if (!actor) actor = crear();
    const ok = actor.armar(tableta, horas, llamadas);
    // ORD1114Q: si alguien contesta o cuelga a mano EN LA MAC durante la serie, la serie para y lo dice.
    if (ok && !dejarDeVigilar) {
        void import("./a-mano").then((m) => {
            if (dejarDeVigilar || !actor?.estado()) return;
            dejarDeVigilar = m.vigilarLlamadas((que) => {
                actor?.intervencion(que, "mac");
                apagarBanco("a-mano");
            });
        });
    }
    guardar();
    if (ok && !reloj) {
        reloj = setInterval(() => sondear("reloj"), SONDEO_MS);
    }
    if (ok) activarLatido(); // PENA2 (también al recuperar la serie tras una recarga: restaurarBanco llama a armarBanco)
    avisar();
    return ok;
}

/**
 * BAN1115D: la persona eligió (o pidió controlar) una tableta: la app mira si ya la aceptó y publica lo que sabe, armada o no.
 * No arma nada, no acepta nada, no enciende ningún permiso.
 */
export function informarBanco(tableta: string): void {
    if (!actor) actor = crear();
    void actor.comprobar(tableta);
}

export function apagarBanco(motivo = "apagar"): void {
    actor?.apagar(motivo);
    olvidar();
    dejarDeVigilar?.(); // ORD1114Q
    dejarDeVigilar = null;
    if (reloj) clearInterval(reloj);
    reloj = null;
    quitarLatido(); // PENA2
    for (const s of sesiones.values()) void s.cerrar().catch(() => undefined);
    sesiones.clear();
    avisar();
}

/**
 * VEN1115L: al cargar la interfaz, si había una serie armada y no ha caducado, la vuelve a armar con lo que le quedaba
 * (marca `armada … origen=recarga`); si no se puede, lo dice (`apagada motivo=recarga`) y no deja nada guardado.
 */
export function restaurarBanco(): boolean {
    let crudo: string | null = null;
    try {
        crudo = window.localStorage.getItem(CLAVE_ARMADO);
    } catch {
        return false;
    }
    if (crudo === null) return false;
    let g: Guardado | null = null;
    try {
        const j = JSON.parse(crudo) as Partial<Guardado>;
        if (typeof j.con === "string" && typeof j.hasta === "number" && typeof j.restantes === "number" && Number.isFinite(j.hasta) && Number.isFinite(j.restantes)) {
            g = { con: j.con, hasta: j.hasta, restantes: Math.floor(j.restantes) };
        }
    } catch {
        g = null;
    }
    const ahora = Date.now();
    if (!g || g.hasta <= ahora || g.restantes < 1 || g.restantes > 200) {
        olvidar();
        marcarBanco("apagada motivo=recarga", null);
        return false;
    }
    restaurando = g;
    let ok = false;
    try {
        ok = armarBanco(g.con, (g.hasta - ahora) / 3_600_000, g.restantes);
        const a = actor?.estado();
        if (ok && a) {
            a.hasta = g.hasta; // armar() redondea las horas: se deja la caducidad exacta
            a.restantes = g.restantes;
            guardar();
        }
    } finally {
        restaurando = null;
    }
    if (!ok) {
        olvidar();
        marcarBanco("apagada motivo=recarga", null);
    }
    return ok;
}

if (typeof window !== "undefined") {
    restaurarBanco();
    // PRU1128A: iniciar sondeo ligero de prueba-control al montar la app, si el banco está disponible
    void (async () => {
        const disponible = await comprobarBancoDisponible();
        bancoDisponible = disponible;
        if (disponible) {
            if (!actor) actor = crear();
            iniciarSondeoPrueba();
        }
    })();
}
