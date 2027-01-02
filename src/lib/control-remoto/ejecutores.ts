/**
 * Control entre mis neuronas · lo que hace cada orden YA VALIDADA dentro de la propia app (ORD1114P,
 * fase 1: solo órdenes dirigidas a la app). Reutiliza tal cual las funciones de llamadas que usa la
 * persona con el dedo; nada sale de la app, nada toca permisos del sistema ni los concede.
 *
 * Los módulos de llamadas se cargan a demanda (`import()`): este archivo cuelga del montaje global y
 * no debe arrastrar el motor al grafo común (metagenesis.md, «el layout raíz no carga motores pesados»).
 *
 * BAP1127I · `prueba-control` contesta `{estado:"aceptada", id}` al instante (`mandarOrden` espera 15 s,
 * `canal.ts:27`) y hace la prueba en segundo plano; el fin se avisa por registro, no con una respuesta larga.
 * Hacen falta DOS sesiones aceptadas con el permiso encendido en cada dueño: Mac→origen y origen→destino
 * (`sesion.ts` pasos 2, 4 y 13: permiso, aparato aceptado por clave y sesión viva con latidos). El origen
 * abre la suya hacia el destino por el mismo camino que la pantalla «Controlar» (`crearPantallaDestino`),
 * sin encender permisos ni pedir aceptación a distancia.
 */

import type { Args } from "./niveles";
import {
    validarArgsPruebaControl, finalizarPrueba, neuronaDeDestino, carrilDeVia, disponibilidadDesdePareja, viaReportada,
    ejecutarPruebaCarril, lineaFinPruebaCarril,
    type ArgsPruebaControl, type InformePruebaControl, type MundoPruebaCarril, type ViaPrueba,
} from "./prueba-control";
import { decidirPareja } from "@/lib/malla/matriz-enlaces";
import { comoNeuronaLanas, lanasDeVecina, lanasPropiasYa } from "@/lib/malla/lanas-propias";
import type { MedioDePrueba } from "./medio-estado";
import { fuentePedidaValida, type FuentePedida } from "./fuente-pantalla";
import { HILO_GRUPO_BANCO } from "@/lib/banco-llamadas/ordenes-dentro";
import { fotoEstacionRemota } from "./sintonizar-estacion";

/** Evento que la banda (montada en el layout, con el enrutador de Next) atiende para abrir una ruta. */
export const EVENTO_ABRIR_RUTA = "starseed:control-abrir-ruta";

/**
 * (CTL1201V) El carril pedido se aplica con la elección de medio que ya usa el control; sin traducción no se fuerza nada.
 * CTL1220A: «cuenta» es el canal de la cuenta (servidor en tiempo real), NO «por nodos» (relevo por otra neurona): con la
 * Maggabox en la misma red local nadie hacía de relevo y la orden acababa en `medio-no-disponible`.
 */
export function medioDeVia(via: ViaPrueba): MedioDePrueba {
    switch (via) {
        case "lan-tcp": return "wifi-router";
        case "wifi-direct":
        case "wifi-aware": return "wifi-directo";
        case "ble-gatt":
        case "ble-l2cap": return "bluetooth";
        case "cuenta": return "cuenta";
        case "rele": return "nodos";
        default: return "auto";
    }
}

const ORDENES_PANTALLA = new Set(["pantalla-iniciar", "pantalla-parar", "pantalla-senal", "pantalla-cuadro", "leer-aparato", "gesto", "tecla", "volumen", "brillo", "texto"]);
function esOrdenDePantalla(nombre: string): boolean {
    return ORDENES_PANTALLA.has(nombre);
}

// ── BAP1127I · prueba-control (puro salvo el camino inyectado) ────────────────────────────────

export type MotivoPruebaControl = "ok" | "espera-permiso" | "ocupado" | "duracion" | "argumentos" | `fallo:${string}`;
type VeredictoPrueba = { motivo: "duracion" | "argumentos" | "espera-permiso" | "ocupado" } | { args: ArgsPruebaControl };

export interface CaminoControlPrueba {
    permisoEncendido: boolean;
    llamadaEnCurso: boolean;
    id(): string;
    abrir(destino: string, fuente: FuentePedida): Promise<{ ok: boolean; cuadros: number; latenciaMs: number; motivo?: string }>;
    esperar(ms: number): Promise<void>;
    /**
     * (DIR1128I) Lo medido AL FINAL de la espera. Sin esto el informe usaba la instantánea de la apertura
     * (casi siempre 0 cuadros → «sin-cuadros»).
     * (PRU1129A) `desde` es el total acumulado al principio de la ventana de medida: devuelve la diferencia
     * final − principio, no la foto de la ventana de calidad de ese instante (que a 1 cuadro/s está vacía).
     */
    medir?(desde?: number): { cuadros: number; latenciaMs: number };
    cerrar(): Promise<void>;
    anotar(linea: string): void;
    enSegundoPlano(tarea: () => Promise<void>): void;
    /** (CTL1201V) Transportes por carril; con esto la prueba mide los tres flujos y dice el carril REAL de cada uno. */
    mundoCarril?: MundoPruebaCarril;
}

/** Decide SIN abrir nada. El validador de PRU1126A manda; después permiso y llamada, en ese orden. */
export function veredictoPruebaControl(args: Args, camino: CaminoControlPrueba): VeredictoPrueba {
    const base = {
        destino: typeof args.destino === "string" ? args.destino : "",
        fuente: typeof args.fuente === "string" ? args.fuente : "",
        nivel: typeof args.nivel === "string" ? args.nivel : undefined,
        via: typeof args.via === "string" ? args.via : undefined,
    };
    const duracionMs = typeof args.duracionMs === "number" ? args.duracionMs : Number.NaN;
    const validas = validarArgsPruebaControl({ ...base, duracionMs });
    if (!validas) {
        const sinDuracion = validarArgsPruebaControl({ ...base, duracionMs: 30_000 });
        return { motivo: sinDuracion ? "duracion" : "argumentos" };
    }
    if (!camino.permisoEncendido) return { motivo: "espera-permiso" };
    if (camino.llamadaEnCurso) return { motivo: "ocupado" };
    return { args: validas };
}

/** Las tres líneas del registro: solo 8 hex de destino, nunca huella completa ni IP. */
export function lineasPruebaControl(id: string, destino: string, durS: number, motivo: MotivoPruebaControl, informe?: InformePruebaControl) {
    const d8 = destino.slice(0, 8);
    const dur = Math.max(0, Math.floor(durS));
    const estado = motivo === "ok" ? "ok" : motivo.startsWith("fallo:") ? "fallo" : "sin-dato";
    const datos = informe ? ` cuadros=${informe.cuadros} latencia=${informe.latenciaMs} informe=${informe.duracionMs}` : "";
    return {
        inicio: `prueba-control inicio id=${id} destino=${d8} dur=${dur} resultado=${motivo}`,
        fin: `prueba-control fin id=${id} destino=${d8} dur=${dur} resultado=${motivo}`,
        avisoFin: `prueba-fin id=${id} resultado=${estado} motivo=${motivo} destino=${d8} dur=${dur}${datos}`,
    };
}

/** (CTL1128L) Plazo para el PRIMER cuadro: en Linux la captura puede tardar unos 18 s en arrancar y eso no es un fallo. */
export const PRIMER_CUADRO_MAX_MS = 30_000;
const PASO_PRIMER_CUADRO_MS = 500;

/** Espera, sin reloj propio (suma de pasos), a que llegue el primer cuadro. Devuelve lo esperado; `llego` dice si hubo cuadro. */
export async function esperarPrimerCuadro(camino: Pick<CaminoControlPrueba, "esperar" | "medir">, yaHay: number): Promise<{ llego: boolean; esperadoMs: number }> {
    if (yaHay > 0) return { llego: true, esperadoMs: 0 };
    if (!camino.medir) return { llego: false, esperadoMs: 0 };
    let esperado = 0;
    while (esperado < PRIMER_CUADRO_MAX_MS) {
        await camino.esperar(PASO_PRIMER_CUADRO_MS);
        esperado += PASO_PRIMER_CUADRO_MS;
        // PRU1129A: se mira el acumulado desde `yaHay`, no la ventana de calidad de ese instante.
        if (camino.medir(yaHay).cuadros > 0) return { llego: true, esperadoMs: esperado };
    }
    return { llego: false, esperadoMs: esperado };
}

/** Contesta al instante; el rechazo sale como `Error` con motivo corto (lo que `sesion.ts` reenvía). */
export async function ejecutarPruebaControlCon(args: Args, camino: CaminoControlPrueba): Promise<{ estado: "aceptada"; id: string }> {
    const id = camino.id();
    const destino = typeof args.destino === "string" ? args.destino : "";
    const durS = typeof args.duracionMs === "number" && Number.isFinite(args.duracionMs) ? args.duracionMs / 1000 : 0;
    const v = veredictoPruebaControl(args, camino);
    if ("motivo" in v) {
        const lineas = lineasPruebaControl(id, destino, durS, v.motivo);
        camino.anotar(lineas.inicio);
        camino.anotar(lineas.fin);
        camino.anotar(lineas.avisoFin);
        throw new Error(v.motivo);
    }
    camino.anotar(lineasPruebaControl(id, v.args.destino, durS, "ok").inicio);
    if (camino.mundoCarril) {
        const mundo = camino.mundoCarril;
        camino.enSegundoPlano(async () => {
            let fin: MotivoPruebaControl = "ok";
            try {
                const r = await ejecutarPruebaCarril({ via: viaReportada(v.args.via), duracionMs: v.args.duracionMs }, mundo);
                fin = r.ok ? "ok" : (`fallo:${r.motivo}` as MotivoPruebaControl);
                camino.anotar(lineasPruebaControl(id, v.args.destino, durS, fin).fin);
                camino.anotar(lineaFinPruebaCarril(id, v.args.destino, durS, r));
            } catch (e) {
                fin = `fallo:${e instanceof Error ? e.message.slice(0, 40) : "excepcion"}`;
                camino.anotar(lineasPruebaControl(id, v.args.destino, durS, fin).fin);
            } finally {
                await camino.cerrar().catch(() => undefined);
            }
        });
        return { estado: "aceptada", id };
    }
    camino.enSegundoPlano(async () => {
        let fin: MotivoPruebaControl = "ok";
        let informe: InformePruebaControl | null = null;
        let fps: number | undefined;
        try {
            const r = await camino.abrir(v.args.destino, fuentePedidaValida(v.args.fuente));
            if (!r.ok) {
                fin = `fallo:${r.motivo ?? "sin-sesion"}`;
            } else {
                // La otra neurona puede estar iniciando la captura: se espera el primer cuadro antes de contar la ventana de medida.
                const primero = await esperarPrimerCuadro(camino, r.cuadros);
                if (primero.esperadoMs > 0) camino.anotar(`prueba-control id=${id} primer-cuadro llego=${primero.llego ? "si" : "no"} espera_ms=${primero.esperadoMs}`);
                await camino.esperar(v.args.duracionMs);
                // PRU1129A: el total recibido durante TODA la prueba (final − lo que ya había al abrir).
                const medido = camino.medir?.(r.cuadros) ?? r;
                informe = finalizarPrueba({ cuadros: medido.cuadros, latenciaMs: medido.latenciaMs, retardoMs: 0 });
                if (!informe.ok) fin = `fallo:${informe.motivo}`;
                if (camino.medir) {
                    const ventanaMs = primero.esperadoMs + v.args.duracionMs;
                    if (ventanaMs > 0) fps = Math.round((medido.cuadros / (ventanaMs / 1000)) * 10) / 10;
                }
            }
        } catch (e) {
            fin = `fallo:${e instanceof Error ? e.message.slice(0, 40) : "excepcion"}`;
        } finally {
            await camino.cerrar().catch(() => undefined);
            const lineas = lineasPruebaControl(id, v.args.destino, durS, fin, informe ?? undefined);
            camino.anotar(lineas.fin);
            camino.anotar(typeof fps === "number" ? `${lineas.avisoFin} fps=${fps}` : lineas.avisoFin);
        }
    });
    return { estado: "aceptada", id };
}

/** ¿Hay una simulación de corte IP en curso? (solo para el estado y el registro; nunca cuenta como real) */
let corteIpSimulado = false;

interface MotorMinimo {
    estado(): { micro?: boolean; camara?: boolean; contestada?: boolean; inicio?: number | null };
    alternarMicro(): Promise<string | null>;
    alternarCamara(): Promise<string | null>;
    forzarCarril(flujo: "voz" | "video", carril: "ble-l2cap" | null): void;
    metricasPares?(): unknown;
}

async function llamadas() {
    const store = await import("@/lib/llamadas/store");
    return store.leerLlamadas();
}

function motorActivo(e: Awaited<ReturnType<typeof llamadas>>): MotorMinimo | null {
    return (e.activa?.motor as unknown as MotorMinimo | undefined) ?? null;
}

/** Ejecuta una acción de la lista cerrada. `cuentaPropia` sirve para contestar solo timbres de la misma cuenta. */
export async function ejecutarEnApp(
    nombre: string,
    args: Args,
    ctx: { cuentaPropia: string | null; sobre?: unknown; sesion?: { token: string; nivel: string } },
): Promise<unknown> {
    // PAN1115J: pantalla y entrada las lleva `pantalla-origen` (la página no ejecuta la entrada: la entrega a Rust/Kotlin).
    if (esOrdenDePantalla(nombre)) {
        const { origenGlobal } = await import("./pantalla-origen");
        return origenGlobal().ejecutar(nombre, args, ctx);
    }
    switch (nombre) {
        case "leer-estado":
            return leerEstadoApp();
        case "llamar": {
            const e = await llamadas();
            if (e.activa) throw new Error("otra-llamada");
            const { conversacionDeNeurona } = await import("@/lib/mensajeria/neuronas/agrupar");
            const { llamarANeurona } = await import("@/lib/mensajeria/neuronas/llamadas-neurona");
            const conversacion = conversacionDeNeurona({ id: String(args.neurona), name: "Neurona" });
            const marcada = (await import("@/lib/banco-llamadas/a-mano")).vigiaMano.empezar("llamar", Date.now()); // ORD1114Q
            try {
                return await llamarANeurona({ conversacion, tipo: args.tipo === "audio" ? "audio" : "video" } as Parameters<typeof llamarANeurona>[0]);
            } finally {
                marcada(Date.now());
            }
        }
        case "contestar": {
            const e = await llamadas();
            if (e.activa) throw new Error("otra-llamada");
            const cuenta = ctx.cuentaPropia;
            const t = [...e.timbres].filter((x) => !cuenta || x.llamante.uid === cuenta).sort((a, b) => b.llegada - a.llegada)[0];
            if (!t) throw new Error("sin-timbre");
            if (await mediosNegados(args.camara === true)) throw new Error("falta-permiso");
            const { aceptarTimbre } = await import("@/lib/llamadas/acciones");
            const b = args.banco as { esc: string; serie: string; n: number } | undefined;
            // PSP0101C · con la marca del banco y la ventana oculta se contesta con medios de prueba: WebKit no abre la
            // cámara hasta que se ve (el 01-01 la Mac contestó 70 s tarde, a una llamada ya colgada).
            const mb = b ? await import("@/lib/llamadas/medios-banco") : null;
            const contestada = (await import("@/lib/banco-llamadas/a-mano")).vigiaMano.empezar("contestar", Date.now()); // ORD1114Q
            mb?.permitirMediosSinteticos(30_000);
            try {
                await aceptarTimbre(t, { camara: args.camara === true });
            } finally {
                mb?.cerrarMediosSinteticos();
                contestada(Date.now());
            }
            if (!t.malla && (await llamadas()).activa?.sesionId !== t.sesionId) throw new Error("no-contestada");
            if (b) {
                const { anotarLlamada } = await import("@/lib/llamadas/voz-datos/diagnostico");
                anotarLlamada("banco", null, `contesta esc=${b.esc} serie=${b.serie} n=${b.n} camara=${args.camara === true ? "si" : "no"}`);
            }
            return { contestada: t.sesionId };
        }
        case "colgar": {
            const e = await llamadas();
            if (!e.activa) throw new Error("sin-llamada");
            const { colgarLlamada } = await import("@/lib/llamadas/acciones");
            (await import("@/lib/banco-llamadas/a-mano")).vigiaMano.esperar("colgar", Date.now()); // ORD1114Q
            colgarLlamada("orden");
            return { colgada: true };
        }
        case "micro":
        case "camara": {
            const m = motorActivo(await llamadas());
            if (!m) throw new Error("sin-llamada");
            const ahora = nombre === "micro" ? !!m.estado().micro : !!m.estado().camara;
            if (ahora !== args.activo) {
                const err = nombre === "micro" ? await m.alternarMicro() : await m.alternarCamara();
                if (err) throw new Error("falta-permiso");
            }
            return { [nombre]: args.activo };
        }
        case "puntero": {
            // CUR1221E: el cursor de otra neurona, solo dentro de StarSeed (y si este aparato lo acepta).
            const { recibirPuntero } = await import("@/lib/desktop/cursor-paso/recibir");
            return recibirPuntero(args);
        }
        case "abrir-ruta": {
            if (typeof window === "undefined") throw new Error("sin-ventana");
            window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_RUTA, { detail: { ruta: String(args.ruta) } }));
            return { ruta: args.ruta };
        }
        case "sintonizar-estacion": {
            // EST1222A · el enlace ya viene validado (niveles.ts); su clave no se devuelve ni se anota.
            const { estacionGlobal } = await import("@/lib/estaciones/estacion-global");
            const r = await estacionGlobal().sintonizar(String(args.enlace));
            if (!r.ok) throw new Error("no-sintoniza");
            return fotoEstacionRemota(estacionGlobal().sesionActual()?.foto() ?? null);
        }
        case "leer-estacion": {
            const { estacionGlobal } = await import("@/lib/estaciones/estacion-global");
            return fotoEstacionRemota(estacionGlobal().sesionActual()?.foto() ?? null);
        }
        case "leer-permisos":
        case "leer-vpn":
        case "leer-bateria":
        case "leer-medios": {
            const { LECTURAS } = await import("./lecturas-pruebas");
            return LECTURAS[nombre.slice("leer-".length) as keyof typeof LECTURAS]();
        }
        case "prueba-malla":
        case "leer-prueba": {
            const { pruebasRemotas } = await import("@/lib/banco-llamadas/prueba-remota-real");
            const p = await pruebasRemotas();
            return nombre === "prueba-malla" ? p.aceptar(args.orden) : p.leer(String(args.id));
        }
        case "salir-estacion": {
            const { estacionGlobal } = await import("@/lib/estaciones/estacion-global");
            estacionGlobal().salir();
            return { fuera: true };
        }
        case "simular-corte-ip":
        case "simular-vuelve-ip": {
            const m = motorActivo(await llamadas());
            if (!m) throw new Error("sin-llamada");
            const corta = nombre === "simular-corte-ip";
            // SIMULACIÓN: fuerza voz y vídeo al Bluetooth (o vuelve a la elección automática). La radio,
            // los sockets y los eventos de red del sistema NO cambian: nunca cuenta como la prueba real.
            m.forzarCarril("voz", corta ? "ble-l2cap" : null);
            m.forzarCarril("video", corta ? "ble-l2cap" : null);
            corteIpSimulado = corta;
            const { anotarLlamada } = await import("@/lib/llamadas/voz-datos/diagnostico");
            anotarLlamada("banco", null, `simulacion ${corta ? "corte-ip" : "vuelve-ip"} medio_real=no`);
            return { simulacion: true, corteIp: corta };
        }
        case "prueba-control": {
            const [{ leerPermisoLocal, nonceNuevo, sincronizarPermisoNativo }, e] = await Promise.all([import("./canal"), llamadas()]);
            // CTL1220A: el permiso concedido vive en el interruptor NATIVO; la copia web (localStorage) se pierde (relevo
            // caliente, cambio de origen) y la prueba decía «espera-permiso» con el permiso encendido. Se reconcilia ANTES de
            // leerlo (solo lee el nativo: no pide diálogo ni enciende nada; si de verdad está apagado, sigue apagado).
            await sincronizarPermisoNativo();
            let pantalla: import("./pantalla-destino").PantallaDestino | null = null;
            const anotar = (linea: string): void => {
                void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => m.anotarLlamada("banco", null, linea)).catch(() => undefined);
            };
            // (DIR1128I) La pantalla se abre hacia la NEURONA: el destino llega como su id o como la huella de uno de sus aparatos.
            const resolverNeurona = async (destino: string): Promise<string | null> => {
                let neurona = neuronaDeDestino(destino, []);
                if (!neurona) {
                    const { listNeurons } = await import("@/lib/neurons/neurons");
                    neurona = neuronaDeDestino(destino, await listNeurons().catch(() => []));
                }
                return neurona;
            };
            // (CTL1201V) El carril que dice la matriz de enlaces de la PAREJA; sin datos ciertos no se da por disponible.
            const viaPedida = viaReportada(typeof args.via === "string" ? args.via : undefined);
            const destinoCrudo = typeof args.destino === "string" ? args.destino : "";
            const neuronaDestino = carrilDeVia(viaPedida) !== null ? await resolverNeurona(destinoCrudo) : null;
            const vecina = neuronaDestino ?? destinoCrudo;
            const decision = lanasDeVecina(vecina)
                ? decidirPareja(comoNeuronaLanas("yo", lanasPropiasYa()), comoNeuronaLanas(vecina, lanasDeVecina(vecina)!), { mismaRed: true })
                : null;
            const disponibleEnPareja = decision ? disponibilidadDesdePareja(decision) : (via: ViaPrueba) => carrilDeVia(via) === null;
            // El carril REAL de un flujo, tal como lo dice el medio medido (nunca el pedido).
            const carrilReal = (medio: string | null | undefined): ViaPrueba => {
                if (medio === "red-local") return "lan-tcp";
                if (medio === "wifi-directo") return "wifi-direct";
                if (medio === "bluetooth") return "ble-gatt";
                return "auto";
            };
            const carrilDePantalla = (s: import("./pantalla-destino").InstantaneaPantalla): ViaPrueba =>
                carrilReal(s.calidad?.medio ?? s.enlace?.split(":").pop() ?? null);
            const durMs = typeof args.duracionMs === "number" && Number.isFinite(args.duracionMs) ? args.duracionMs : 0;
            // CTL1220A: el medio se fuerza SOLO en memoria y SOLO mientras dura la prueba; lo guardado por la persona no se toca.
            let deshacerForzado: (() => void) | null = null;
            const mundoCarril: MundoPruebaCarril = {
                carrilDisponible: (via) => disponibleEnPareja(via),
                video: async () => {
                    const neurona = neuronaDestino ?? await resolverNeurona(destinoCrudo);
                    if (!neurona) return { ok: false, via: "auto", cuadros: 0, latenciaMs: 0, motivo: "destino-desconocido" };
                    const medio = medioDeVia(viaPedida);
                    if (medio !== "auto" && !deshacerForzado) {
                        const { forzarMedioDePrueba } = await import("./medio-estado");
                        deshacerForzado = forzarMedioDePrueba(neurona, medio);
                    }
                    const { crearPantallaDestino } = await import("./pantalla-destino");
                    pantalla = crearPantallaDestino(neurona, { fuente: fuentePedidaValida(typeof args.fuente === "string" ? args.fuente : "auto") });
                    await pantalla.iniciar();
                    const inicio = pantalla.instantanea();
                    const desde = inicio.cuadrosRecibidos ?? 0;
                    const t0 = Date.now();
                    while (Date.now() - t0 < durMs) await new Promise((r) => setTimeout(r, 250));
                    const s = pantalla.instantanea();
                    const ok = s.estado === "conectando" || s.estado === "en-vivo" || s.estado === "pausa-local";
                    return { ok, via: carrilDePantalla(s), cuadros: Math.max(0, (s.cuadrosRecibidos ?? 0) - desde), latenciaMs: s.calidad?.rttMs ?? s.latenciaMs ?? 0, ...(ok ? {} : { motivo: s.motivo ?? "sin-sesion" }) };
                },
                entrada: async () => {
                    const s = pantalla?.instantanea();
                    if (!s) return { ok: false, via: "auto", motivo: "sin-sesion" };
                    const medio = (await import("./medio-estado")).instantaneaMedio(neuronaDestino ?? vecina);
                    const viva = s.estado === "en-vivo" || s.estado === "pausa-local";
                    return { ok: viva, via: carrilReal(medio.entrada.medio), ...(viva ? {} : { motivo: s.motivo ?? "sin-sesion" }) };
                },
                ordenes: async () => {
                    const neurona = neuronaDestino ?? await resolverNeurona(destinoCrudo);
                    if (!neurona) return { ok: false, via: "auto", motivo: "destino-desconocido" };
                    try {
                        const { SesionHacia } = await import("./canal");
                        const r = await new SesionHacia(neurona).orden("leer-estado", {});
                        const m = await import("./medio-estado");
                        // CTL1220A: si la orden salió por el canal de la cuenta, su carril real es «cuenta» (no la red por debajo).
                        const via = r.ok && m.enlaceUltimaOrden(neurona)?.startsWith("cuenta:") ? "cuenta" : carrilReal(m.instantaneaMedio(neurona).ordenes.medio);
                        return { ok: r.ok, via, ...(r.ok ? {} : { motivo: r.motivo }) };
                    } catch (err) {
                        return { ok: false, via: "auto", motivo: err instanceof Error ? err.message.slice(0, 40) : "fallo" };
                    }
                },
            };
            const camino: CaminoControlPrueba = {
                permisoEncendido: leerPermisoLocal().encendido,
                llamadaEnCurso: !!e.activa,
                id: () => nonceNuevo().slice(0, 16),
                anotar,
                mundoCarril,
                abrir: async (destino, fuente) => {
                    const neurona = await resolverNeurona(destino);
                    if (!neurona) return { ok: false, cuadros: 0, latenciaMs: 0, motivo: "destino-desconocido" };
                    const { crearPantallaDestino } = await import("./pantalla-destino");
                    pantalla = crearPantallaDestino(neurona, { fuente });
                    await pantalla.iniciar();
                    const s = pantalla.instantanea();
                    // PRU1129A: el principio de la ventana es el acumulado al abrir, no la foto de calidad de ese instante.
                    return { ok: s.estado === "conectando" || s.estado === "en-vivo" || s.estado === "pausa-local", cuadros: s.cuadrosRecibidos ?? s.calidad?.cuadrosEnVentana ?? 0, latenciaMs: s.calidad?.rttMs ?? 0, motivo: s.motivo };
                },
                esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
                medir: (desde = 0) => {
                    const s = pantalla?.instantanea();
                    const total = s?.cuadrosRecibidos ?? 0;
                    return { cuadros: Math.max(0, total - desde), latenciaMs: s?.calidad?.rttMs ?? 0 };
                },
                cerrar: async () => {
                    try {
                        await pantalla?.cerrar("prueba-control-fin", true);
                    } finally {
                        deshacerForzado?.();
                        deshacerForzado = null;
                    }
                },
                enSegundoPlano: (tarea) => { void tarea(); },
            };
            return ejecutarPruebaControlCon(args, camino);
        }
        case "terminal-ejecutar": {
            // TRM1125B: la web no ejecuta nada; pide a Rust, que decide con el permiso del aparato (apagado por defecto).
            const orden = ordenDeTerminal(String(args.comando), (args.args ?? {}) as Args);
            if (orden === null) throw new Error("argumentos");
            const [{ puenteNativo }, { ejecutarTerminal, resumenResultado }] = await Promise.all([import("@/lib/nativa/puente"), import("@/lib/nativa/terminal-cliente")]);
            const r = await ejecutarTerminal(puenteNativo().llamar, orden, { nivel: "usuario" }); // administrador: solo por el ayudante (TRM1125C)
            if (!r.ok) throw new Error(r.motivo);
            return { ...r.valor, resumen: resumenResultado(r.valor) };
        }
        case "terminal-cerrar": {
            const [{ puenteNativo }, { cancelarTerminal }] = await Promise.all([import("@/lib/nativa/puente"), import("@/lib/nativa/terminal-cliente")]);
            const r = await cancelarTerminal(puenteNativo().llamar);
            if (!r.ok) throw new Error(r.motivo);
            return { cerrada: true };
        }
        default:
            throw new Error("accion-desconocida");
    }
}

/** La orden de una línea para Rust a partir de un comando tipado; null si algún argumento no es un token simple (nada de shell). */
export function ordenDeTerminal(comando: string, args: Args): string | null {
    const partes = [comando];
    for (const [k, v] of Object.entries(args)) {
        if (v === true) partes.push(`--${k}`);
        else if (v === false || v === "" || v === undefined) continue;
        else if ((typeof v === "string" || typeof v === "number") && /^[\w./:@-]+$/.test(String(v))) partes.push(`--${k}`, String(v));
        else return null;
    }
    return partes.join(" ");
}

/**
 * ¿El sistema ya NEGÓ cámara o micrófono a esta página? Solo lee (`navigator.permissions.query`, que no
 * abre ningún diálogo); nunca pide ni concede nada. Si no se puede leer, decide el sistema al abrir la
 * pista, igual que cuando contesta la persona con el dedo.
 */
async function mediosNegados(conCamara: boolean): Promise<boolean> {
    try {
        const p = (globalThis as { navigator?: { permissions?: { query(d: { name: string }): Promise<{ state: string }> } } }).navigator?.permissions;
        if (!p) return false;
        const nombres = conCamara ? ["microphone", "camera"] : ["microphone"];
        for (const n of nombres) {
            const r = await p.query({ name: n }).catch(() => null);
            if (r?.state === "denied") return true;
        }
        return false;
    } catch {
        return false;
    }
}

/** El estado que lee «leer-estado»: ruta, llamada y sus números, enlaces y su medio, versión y build. */
export async function leerEstadoApp(): Promise<Record<string, unknown>> {
    const e = await llamadas();
    const m = motorActivo(e);
    const est = m?.estado();
    let enlaces: Array<{ tipo: string; via: string }> = [];
    try {
        const t = await import("@/lib/malla/transporte-universal");
        enlaces = (await t.enlacesDisponibles()).slice(0, 12).map((x) => ({ tipo: String(x.tipo), via: t.etiquetaDeVia(x) }));
    } catch {
        enlaces = [];
    }
    const { OS_VERSION } = await import("@/lib/version/os-release");
    const { etiquetaBuild } = await import("@/lib/pwa/build-corriendo");
    return {
        ruta: typeof window !== "undefined" ? window.location.pathname : null,
        llamada: e.activa
            ? {
                  tipo: e.activa.tipo,
                  prueba: e.activa.sesionId.includes(HILO_GRUPO_BANCO), // PSP0102J
                  contestada: !!est?.contestada,
                  inicio: est?.inicio ?? null,
                  micro: !!est?.micro,
                  camara: !!est?.camara,
                  numeros: m?.metricasPares?.() ?? null,
                  corteIpSimulado,
              }
            : null,
        timbres: e.timbres.length,
        enlaces,
        version: OS_VERSION,
        web: etiquetaBuild(),
        leido: new Date().toISOString(),
    };
}
