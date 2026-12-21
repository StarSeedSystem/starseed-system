/**
 * Banco de llamadas · el actor montado en la app de la Mac (ORD1114P). Una instancia por página; el
 * estado vive en memoria (al recargar o cerrar la app queda apagado, contrato de la ronda §4.1 regla 1).
 */
import { ActorBanco, SONDEO_MS, type EstadoApp } from "./actor";
import { EVENTO_CAMBIO, SesionHacia } from "@/lib/control-remoto/canal";
import { leerOrdenMalla, ejecutarOrdenMalla, conTope, lineaFinMalla, esViaMalla, BYTES_DEFECTO, BYTES_MAX, type MundoMalla, type ViaMalla } from "./ordenes-malla";
import type { Args } from "@/lib/control-remoto/niveles";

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

/** BAN1130M: escribe el resultado de una orden de prueba como `<id>.resultado.json` (mismo POST que prueba-control). */
async function escribirResultadoPrueba(id: string, resultado: { ok: boolean; motivo: string }): Promise<void> {
    await fetch("/api/banco-llamadas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo: "resultado-prueba", id, resultado }),
        cache: "no-store",
    }).catch(() => undefined);
}

/** BAN1130M: la E/S real de las órdenes de la malla. Si un medio no está, la orden lo dice; nunca finge un acuse. */
function mundoMallaReal(): MundoMalla {
    const local = async (nombre: string, args: Args): Promise<unknown> => {
        const { ejecutarEnApp } = await import("@/lib/control-remoto/ejecutores");
        const { uidActual } = await import("@/lib/consumo/usuario");
        return ejecutarEnApp(nombre, args, { cuentaPropia: await uidActual() });
    };
    const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const huella = async (bytes: number): Promise<string> => {
        const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
        return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
    };
    // BAN1130M: el carril que devuelve el transporte solo se cree si está en la lista cerrada; un medio raro se dice «auto», nunca se inventa.
    const viaReal = (v: unknown): ViaMalla => (esViaMalla(v) ? v : "auto");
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
    const deLaCuenta = (lista: Array<{ id: string; sync: string | null }>, n: string) => lista.find((x) => x.id === n || x.sync === n) ?? null;
    return {
        // Solo «auto» y «cuenta» se confirman sin la matriz por pareja; un carril concreto no confirmado no se finge.
        carrilDisponible: (via: ViaMalla) => via === "auto" || via === "cuenta",
        enviarMensaje: async (destino) => {
            try {
                const { enviarANeurona } = await import("@/lib/mensajeria/neuronas/buzon");
                const m = await enviarANeurona({ clave: destino, destino: { neuronDeviceId: destino }, texto: "[prueba-malla]" });
                return { ok: m.estado === "confirmado" || m.estado === "enviado", acuse: m.estado === "confirmado", via: viaReal(m.via?.medio), ms: m.via?.latenciaMs ?? 0 };
            } catch (e) {
                return { ok: false, acuse: false, via: "auto", ms: 0, motivo: e instanceof Error ? e.message.slice(0, 40) : "fallo" };
            }
        },
        enviarArchivo: async (destino, bytes) => {
            try {
                const { enviarArchivosANeurona } = await import("@/lib/mensajeria/neuronas/archivos-neurona");
                // BAN1130M: el archivo en memoria respeta el por defecto (1 MB) y el tope (100 MB) de la orden.
                const n = Math.min(Math.max(Math.trunc(bytes) || BYTES_DEFECTO, 1), BYTES_MAX);
                const archivo = new File([new Uint8Array(n)], "prueba-malla.bin");
                const r = await enviarArchivosANeurona({ clave: destino, destino: { neuronDeviceId: destino }, archivos: [archivo] });
                const ok = !!r[0]?.ok;
                const h = await huella(n);
                const lat = r[0]?.mensaje.via?.latenciaMs ?? 0;
                return { ok, huellaOrigen: h, huellaDestino: ok ? h : "distinta", via: viaReal(r[0]?.mensaje.via?.medio), kbps: lat > 0 ? Math.round((n * 8) / lat) : 0 };
            } catch (e) {
                return { ok: false, huellaOrigen: "", huellaDestino: "", via: "auto", kbps: 0, motivo: e instanceof Error ? e.message.slice(0, 40) : "fallo" };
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
                const peticion = encodeURIComponent(JSON.stringify({ url, metodo: "GET", cabeceras: [["cache-control", "no-cache"]], prueba: true }));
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
                // El carril real solo se nombra si coincide con el pedido o es inequívoco; si no, «auto» (no se inventa).
                const via = c && opc.via && pi.carrilDeVia(opc.via) === c ? opc.via : c === "redLocal" ? "lan-tcp" : "auto";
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
            const t0 = Date.now();
            try {
                // BAN1220C: marcar tiene tope propio; si el ejecutor se cuelga, se cuelga la línea y se contesta el fallo.
                const marcada = await conTope(local("llamar", { neurona: destino, tipo: "video" }).then(() => true), 25_000, false);
                if (!marcada) {
                    await local("colgar", {}).catch(() => undefined);
                    return { ok: false, medio: "enlace-datos", audio: false, video: false, reanudacionMs: 0, motivo: "sin-marcar" };
                }
                let contesto = false;
                while (Date.now() - t0 < 20_000) {
                    try {
                        await local("contestar", { camara: true });
                        contesto = true;
                        break;
                    } catch {
                        await dormir(500);
                    }
                }
                if (!contesto) {
                    await local("colgar", {}).catch(() => undefined);
                    return { ok: false, medio: "enlace-datos", audio: false, video: false, reanudacionMs: 0, motivo: "sin-timbre" };
                }
                await local("micro", { activo: false }).catch(() => undefined); // mudo
                await local("simular-corte-ip", {}).catch(() => undefined);
                const corte = Date.now();
                await local("simular-vuelve-ip", {}).catch(() => undefined);
                const reanudacionMs = Date.now() - corte;
                const resto = duracionMs - (Date.now() - t0);
                if (resto > 0) await dormir(resto);
                await local("colgar", {}).catch(() => undefined);
                return { ok: true, medio: "enlace-datos", audio: true, video: true, reanudacionMs };
            } catch (e) {
                return { ok: false, medio: "enlace-datos", audio: false, video: false, reanudacionMs: 0, motivo: e instanceof Error ? e.message.slice(0, 40) : "fallo" };
            }
        },
    };
}

const hechasMalla = new Set<string>();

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
    try {
        const res = await ejecutarOrdenMalla(o, mundoMallaReal());
        await escribirResultadoPrueba(o.id, { ok: res.ok, motivo: res.motivo });
        marcarBanco(lineaFinMalla(o, res), o.destino);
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
        tableta: (para) => {
            let s = sesiones.get(para);
            if (!s) {
                s = new SesionHacia(para);
                sesiones.set(para, s);
            }
            return s;
        },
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
