"use client";

/**
 * Llamadas de GRUPO sin internet (GRP1107A · 2026-11-07) — el motor.
 * ══════════════════════════════════════════════════════════════════════════════════
 * Decisiones PURAS en `grupo-malla.ts` (a quién suena, tope, vídeo o solo voz, protocolo).
 * Aquí: el timbre por cada enlace sin internet (`llg.inv`), la respuesta (`llg.res`), el aviso de
 * que quien llama colgó antes (`llg.fin`) y la llamada en sí, que es el `MotorLlamada` de siempre
 * con un canal DIRECTO por cada enlace (`abrirCanalLlamadaPorEnlace`), `iceServers: []` y sin
 * `tema`: ni Supabase ni TURN. Si cada par tiene su enlace, la malla es completa; la pareja que no
 * lo tiene no se ve, y se dice (`paresSinEnlace`).
 *
 * GR-02/03/07 · GRP1223B: quien no tiene enlace WebRTC local entra por el transporte de neurona (Bluetooth, red
 * local nativa): `enlacesGrupoAhora()` junta los dos y cada aparato aporta UN canal de señalización. La voz por
 * datos se elige por par: la presencia de cada canal dice qué par es qué neurona (`neuronaDePar`).
 * Bluetooth: solo voz, máx. 3 aparatos (se avisa).
 *
 * (NEN1222G) Con un nodo de encuentro elegido, cada uno AÑADE el canal del nodo a los de sus enlaces: dos invitados sin
 * enlace entre sí se ven por él. El aviso de parejas solo se calla cuando los dos entraron de verdad en el nodo.
 *
 * La sala (`malla-grupo:<hilo>:<aleatorio>`) la comparten todos: cada canal por enlace filtra por
 * ella. El timbre suena con la tarjeta global de llamadas entrantes (Aceptar / Solo voz /
 * Rechazar); nada se contesta solo. Nunca lanza hacia fuera.
 */

import { MotorLlamada, type OpcionesVozDatos } from "./motor";
import { motivoSinLlamadas, obtenerMedios, pararStream, soportaLlamadas } from "./medios";
import { clavePestana, miIdentidad } from "./identidad";
import { abrirCanalLlamadaPorEnlace } from "./canal-enlace-local";
import { agregarTimbre, leerLlamadas, quitarTimbre, suscribirLlamadas, type TimbreEntrante } from "./store";
import {
    admitirInvitacion,
    avisoParesSinEnlace,
    decidirMediosGrupo,
    ESPERA_INVITACION_MS,
    leerMensajeGrupo,
    MAX_GRUPO_MALLA,
    paresSinEnlace,
    planGrupoMalla,
    salaGrupoMalla,
    textoViaGrupo,
    type EnlaceGrupo,
    type InvitacionGrupo,
    type MensajeGrupo,
    type PlanGrupoMalla,
    type InvitadoGrupo,
} from "./grupo-malla";
import { alRegistrarEnlaceLocal, enlaceLocal, enlacesLocalesVivos, type EnlaceLocalVivo } from "@/lib/malla/registro-enlaces-locales";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import type { ConexionCanal } from "./senalizacion";
import { conNodo, ESPERA_NODO_MS, nodoDeInvitacion, prepararNodoLlamada } from "@/lib/nodos-encuentro/extras-llamada";
import { leerServidorSesion, listarNodos } from "@/lib/nodos-encuentro/nodos";

export interface ResultadoGrupoMalla {
    ok: boolean;
    motivo?: string;
    sala?: string;
}

function aleatorio(): string {
    try {
        return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    } catch {
        return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    }
}

/** Los enlaces vivos sin funciones, con sus medidas, para la decisión pura. */
export function enlacesParaGrupo(vivos: EnlaceLocalVivo[] = enlacesLocalesVivos()): EnlaceGrupo[] {
    return vivos.map((e) => {
        let abierto = false;
        let capacidadKbps: number | null = null;
        let rttMs: number | null = null;
        try {
            abierto = e.abierto();
            capacidadKbps = e.capacidadKbps();
            rttMs = e.rttMs();
        } catch {
            /* sin medidas */
        }
        return { id: e.id, nombre: e.par.nombre || "Aparato vinculado", abierto, ...(e.par.uid ? { uid: e.par.uid } : {}), ...(e.par.neuronDeviceId ? { neurona: e.par.neuronDeviceId } : {}), capacidadKbps, rttMs };
    });
}

let transporte: Promise<typeof import("@/lib/malla/transporte-universal")> | null = null;
/** El transporte universal, cargado a demanda una sola vez (si falla, el siguiente intento vuelve a probar). */
function cargarTransporte(): Promise<typeof import("@/lib/malla/transporte-universal")> {
    transporte ??= import("@/lib/malla/transporte-universal").catch((e: unknown) => {
        transporte = null;
        throw e;
    });
    return transporte;
}

/** Carriles sin internet del transporte universal por los que se puede llamar a una neurona. */
const TIPOS_NEURONA = new Set<string>(["ble", "nativo"]);

/**
 * GRP1223B · Un enlace «neurona:<id>» por cada neurona con Bluetooth directo o red local nativa abiertos. Con los dos
 * carriles, cuenta como red local (lleva más). `uidPropio`: mi cuenta, si esa neurona es de las mías y el enlace no lo dice. Pura.
 */
export function enlacesNeuronaParaGrupo(disponibles: readonly EnlaceDisponible[], uidPropio: (neurona: string) => string | null = () => null): EnlaceGrupo[] {
    const mejor = new Map<string, EnlaceGrupo>();
    for (const d of disponibles) {
        const neurona = d.alcanza.neuronDeviceId;
        if (!neurona || !d.abierto || !d.admite.mensaje || !TIPOS_NEURONA.has(d.tipo)) continue;
        const id = `neurona:${neurona.toLowerCase()}`;
        const previo = mejor.get(id);
        if (previo && (!previo.esBluetooth || d.tipo === "ble")) continue;
        const uid = d.alcanza.uid ?? uidPropio(neurona) ?? undefined;
        mejor.set(id, {
            id,
            nombre: d.etiqueta || "Aparato vinculado",
            abierto: true,
            neurona,
            ...(uid ? { uid } : {}),
            ...(d.tipo === "ble" ? { esBluetooth: true } : {}),
            capacidadKbps: d.capacidadKbps ?? null,
            rttMs: d.rttMs ?? null,
        });
    }
    return Array.from(mejor.values());
}

/** Mi cuenta, si esa neurona es uno de mis aparatos; null si no lo es. */
async function buscadorUidPropio(): Promise<(neurona: string) => string | null> {
    try {
        const [{ snapshotMallaNeuronas }, yo] = await Promise.all([import("@/lib/network/malla-neuronas"), miIdentidad()]);
        const mias = new Set(snapshotMallaNeuronas().misDispositivos.map((f) => f.neuronId.split("#")[0].toLowerCase()));
        return (n) => (yo?.uid && mias.has(n.toLowerCase()) ? yo.uid : null);
    } catch {
        return () => null;
    }
}

/** Los enlaces de neurona (Bluetooth, red local nativa) de ahora mismo. Nunca lanza. */
export async function enlacesNeuronaAhora(): Promise<EnlaceGrupo[]> {
    try {
        const tu = await cargarTransporte();
        const [disponibles, uidPropio] = await Promise.all([tu.enlacesDisponibles(), buscadorUidPropio()]);
        return enlacesNeuronaParaGrupo(disponibles, uidPropio);
    } catch {
        return [];
    }
}

/** Todos los enlaces sin internet que sirven para una llamada de grupo: los WebRTC locales y los de neurona. */
export async function enlacesGrupoAhora(): Promise<EnlaceGrupo[]> {
    return [...enlacesParaGrupo(), ...(await enlacesNeuronaAhora())];
}

/* ══════════════════════════ Neurona transport para grupo ══════════════════════════ */

/** (GRP1223C) Cuánto se insiste con una invitación que no sale y cada cuánto: un enlace recién abierto tarda en cifrar. */
const INSISTIR_INVITACION_MS = 15_000;
const CADA_INTENTO_MS = 2_000;

/** Envía un mensaje de grupo por el transporte universal a una neurona. Si no sale, dice por qué. */
async function mandarPorNeurona(neurona: string, msg: MensajeGrupo): Promise<{ ok: boolean; motivo?: string }> {
    try {
        const tu = await cargarTransporte();
        const r = await tu.enviarMensaje({ neuronDeviceId: neurona }, "llamada-canal", msg, { esperarAcuseMs: 1500 });
        if (r.ok) return { ok: true };
        const ultimo = r.intentos?.filter((x) => !x.ok).at(-1);
        return { ok: false, motivo: ultimo?.detalle ?? r.motivo };
    } catch {
        return { ok: false };
    }
}

/** (GRP1223C) Manda la invitación e insiste mientras la llamada siga abierta y quede plazo. */
async function invitarPorNeurona(neurona: string, inv: InvitacionGrupo, sigue: () => boolean): Promise<{ ok: boolean; motivo?: string }> {
    const limite = Date.now() + INSISTIR_INVITACION_MS;
    for (;;) {
        const r = await mandarPorNeurona(neurona, inv);
        if (r.ok || !sigue() || Date.now() + CADA_INTENTO_MS > limite) return r;
        await new Promise((listo) => setTimeout(listo, CADA_INTENTO_MS));
        if (!sigue()) return r;
    }
}

/** `true` en cuanto una invitación sale; `false` cuando ninguna salió. */
function algunaSuena(intentos: Array<Promise<{ ok: boolean }>>): Promise<boolean> {
    return new Promise((listo) => {
        for (const i of intentos) void i.then((r) => r.ok && listo(true));
        void Promise.all(intentos).then(() => listo(false));
    });
}

interface NeuronasDeLlamada {
    abrirCanales(sala: string, clave: string): ConexionCanal[];
    vozDatos(parId: string): OpcionesVozDatos | null;
}

/**
 * Señalización y voz por datos hacia cada invitado por neurona. El id de un par es `<uid>:<pestaña>` y no dice de qué
 * aparato es (dos de la misma cuenta comparten uid): lo dice el canal por el que llega su presencia.
 */
async function prepararNeuronas(invitados: InvitadoGrupo[], extrasDeNeurona: typeof import("./acciones").extrasDeNeurona): Promise<NeuronasDeLlamada> {
    const extras = (await Promise.all(invitados.map((i) => extrasDeNeurona(i.neurona, i.nombre)))).filter((x): x is NonNullable<typeof x> => !!x);
    const vozDePar = new Map<string, OpcionesVozDatos>();
    return {
        abrirCanales: (sala, clave) =>
            extras.map((x) => {
                // Un grupo no escala a Wi-Fi directo ni lleva vídeo por datos: son enlaces de uno a uno.
                const voz: OpcionesVozDatos = { ...x.voz, escalarWifi: undefined, estadoWifi: undefined, video: undefined };
                const canal = x.abrirCanal(sala, clave);
                canal.onPresencia((presentes) => {
                    for (const p of presentes) if (p.id !== clave) vozDePar.set(p.id, voz);
                });
                return canal;
            }),
        vozDatos: (parId) => vozDePar.get(parId) ?? null,
    };
}

/** (NEN1222G) ¿Entré en el nodo? Lo dice su canal al quedar dentro, no que se haya pedido. Sin respuesta a tiempo, no. */
function entroEnNodo(canal: ConexionCanal | null): Promise<boolean> {
    if (!canal || canal.suscrito()) return Promise.resolve(!!canal);
    if (canal.estado() === "denegado") return Promise.resolve(false);
    return new Promise((listo) => {
        const bajas: Array<() => void> = [];
        const fin = (si: boolean) => {
            clearTimeout(tope);
            for (const b of bajas) b();
            listo(si);
        };
        const tope = setTimeout(() => fin(false), ESPERA_NODO_MS);
        bajas.push(
            canal.onSuscrito((ok) => ok && fin(true)),
            canal.onEstado((e) => e === "denegado" && fin(false)),
        );
    });
}

const SIN_NEURONAS: NeuronasDeLlamada = { abrirCanales: () => [], vozDatos: () => null };

function mandar(enlaceId: string, m: MensajeGrupo): boolean {
    const e = enlaceLocal(enlaceId);
    if (!e) return false;
    try {
        return e.enviar(JSON.stringify(m));
    } catch {
        return false;
    }
}

/* ══════════════════════════ Llamadas salientes ══════════════════════════ */

interface Saliente {
    sala: string;
    plan: PlanGrupoMalla;
    yo: { uid: string; nombre: string };
    pendientes: Set<string>;
    alcanza: Map<string, { uid: string; nombre: string; alcanza: string[]; nodo?: boolean }>;
    motor: MotorLlamada;
}

const salientes = new Map<string, Saliente>();

/** Quien llama tiene enlace con todos los que contestan; entre ellos, se dice qué parejas no lo tienen. */
function avisarTopologia(s: Saliente): void {
    const aviso = avisoParesSinEnlace(paresSinEnlace(Array.from(s.alcanza.values())));
    if (aviso) s.motor.avisar(aviso);
}

/**
 * Llama a un grupo sin servidor: suena por cada enlace del plan y entra en la sala. `plan`: el de
 * `planLlamadaChat`/`planGrupoMalla` (si falta, se calcula con los enlaces de ahora).
 */
export async function empezarLlamadaGrupoMalla(o: {
    hiloId: string;
    tipoChat: "dm" | "grupo";
    tipo: "audio" | "video";
    titulo: string;
    miembros: string[];
    plan?: PlanGrupoMalla;
}): Promise<ResultadoGrupoMalla> {
    try {
        const acciones = await import("./acciones");
        if (acciones.hayLlamadaEnCurso()) return { ok: false, motivo: "Ya estás en una llamada. Cuelga antes de empezar otra." };
        if (!soportaLlamadas()) return { ok: false, motivo: (await motivoSinLlamadas()).motivo };
        const yo = await miIdentidad();
        if (!yo?.uid) return { ok: false, motivo: "Sin cuenta en este aparato no se puede llamar a un grupo." };
        const plan = o.plan ?? planGrupoMalla({ miembros: o.miembros, miUid: yo.uid, enlaces: await enlacesGrupoAhora(), pedido: o.tipo });
        if (!plan.ok) return { ok: false, motivo: plan.aviso ? plan.aviso[0].toUpperCase() + plan.aviso.slice(1) : "No hay enlaces sin internet con este grupo." };

        // Separar invitados por tipo de enlace: local vs neurona
        const invitadosLocal = plan.invitados.filter((i) => i.enlaceId.startsWith("local:"));
        const invitadosNeurona = plan.invitados.filter((i) => i.enlaceId.startsWith("neurona:"));
        const enlaces = invitadosLocal.map((i) => enlaceLocal(i.enlaceId)).filter((e): e is EnlaceLocalVivo => !!e && safeAbierto(e));

        const [medios, nodo] = await Promise.all([obtenerMedios({ audio: true, video: plan.video }), prepararNodoLlamada(leerServidorSesion("llamada"), listarNodos())]);
        if (!medios.stream) return { ok: false, motivo: medios.error ?? "No se pudo usar el micrófono." };
        if (nodo?.soloNodo && !nodo.invitacion) {
            pararStream(medios.stream);
            return { ok: false, motivo: nodo.texto };
        }
        const sala = salaGrupoMalla(o.hiloId, aleatorio());
        const miembros = Array.from(new Set([...o.miembros, yo.uid]));

        const neuronas = invitadosNeurona.length ? await prepararNeuronas(invitadosNeurona, acciones.extrasDeNeurona) : SIN_NEURONAS;
        const canalesDirectos = () => [
            ...enlaces.slice(0, MAX_GRUPO_MALLA - 1).map((e) => abrirCanalLlamadaPorEnlace(e, sala, clavePestana(yo.base))),
            ...neuronas.abrirCanales(sala, clavePestana(yo.base)),
        ];

        const motor = new MotorLlamada({
            sesionId: sala,
            yo,
            colgarAlQuedarSolo: false,
            ...conNodo({ iceServers: [], hayTurn: false, tema: null, canalesDirectos }, nodo, sala, clavePestana(yo.base)),
            ...(invitadosNeurona.length ? { vozDatos: neuronas.vozDatos } : {}),
        });
        await motor.prepararMedios({ audio: true, video: plan.video, stream: medios.stream });
        const avisos = [nodo?.invitacion ? null : nodo?.texto, plan.motivoMedios, medios.aviso, ...plan.avisos].filter(Boolean);
        if (avisos.length) motor.avisar(avisos.join(" "));
        const s: Saliente = {
            sala,
            plan,
            yo: { uid: yo.uid, nombre: yo.nombre },
            pendientes: new Set(plan.invitados.map((i) => i.enlaceId)),
            alcanza: new Map(),
            motor,
        };
        salientes.set(sala, s);
        acciones.activarLlamada({
            sesionId: sala,
            tipo: plan.video ? "video" : "audio",
            hiloId: hiloDeChat(o.hiloId),
            titulo: o.titulo || "Llamada de grupo",
            mensajeId: null,
            adjunto: null,
            esCreador: true,
            token: null,
            unoAUno: false,
            motor,
            minimizada: false,
            via: nodo?.invitacion ? textoViaGrupo(plan.invitados.length + 1, plan.video, nodo.invitacion.n) : plan.texto,
        });
        if (!motor.entrar()) {
            salientes.delete(sala);
            pararStream(medios.stream);
            return { ok: false, motivo: "No se pudo abrir la llamada por los enlaces sin internet." };
        }
        const inv: InvitacionGrupo = {
            t: "llg.inv",
            v: 1,
            s: sala,
            h: o.hiloId,
            tc: o.tipoChat,
            tipo: o.tipo,
            video: plan.video,
            de: { uid: yo.uid, nombre: yo.nombre },
            miembros,
            ...(o.titulo ? { titulo: o.titulo.slice(0, 80) } : {}),
            ...(nodo?.invitacion ? { nodo: nodo.invitacion } : {}),
            ts: Date.now(),
        };
        // Si cuelgo antes de que contesten, que deje de sonar en los demás.
        let viva = true;
        const baja = motor.suscribir(async (e) => {
            if (e.fase !== "terminada" && e.fase !== "error" && e.fase !== "llena") return;
            viva = false;
            baja();
            const fin = { t: "llg.fin" as const, v: 1 as const, s: sala, de: { uid: yo.uid as string } };
            for (const id of s.pendientes) {
                if (id.startsWith("local:")) mandar(id, fin);
                else if (id.startsWith("neurona:")) {
                    const invitado = plan.invitados.find((i) => i.enlaceId === id);
                    if (invitado?.neurona) await mandarPorNeurona(invitado.neurona, fin);
                }
            }
            salientes.delete(sala);
        });
        // Enviar por enlaces locales
        let sonando = 0;
        for (const i of invitadosLocal) if (mandar(i.enlaceId, inv)) sonando += 1;
        // Por neurona: basta con que suene en una para seguir; con las demás se insiste por detrás.
        const intentos = invitadosNeurona.flatMap((i) => (i.neurona ? [invitarPorNeurona(i.neurona, inv, () => viva)] : []));
        const suena = sonando > 0 || (await algunaSuena(intentos));
        if (!viva) return { ok: false, motivo: "Se colgó antes de que sonara.", sala };
        if (!suena) {
            const detalle = (await Promise.all(intentos)).find((r) => r.motivo)?.motivo;
            const motivo = `No salió la invitación por ningún enlace sin internet${detalle ? `: ${detalle}` : ""}.`;
            s.pendientes.clear();
            motor.colgar(motivo);
            return { ok: false, motivo, sala };
        }
        return { ok: true, sala };
    } catch {
        return { ok: false, motivo: "No se pudo llamar al grupo por la malla." };
    }
}

/** Una llamada desde la pestaña «Neuronas» (`cerebro-<sección>`) no cuelga de ningún chat. */
function hiloDeChat(hiloId: string): string | null {
    return hiloId.startsWith("cerebro-") ? null : hiloId;
}

function safeAbierto(e: EnlaceLocalVivo): boolean {
    try {
        return e.abierto();
    } catch {
        return false;
    }
}

/* ══════════════════════════ Entrar o rechazar ══════════════════════════ */

/**
 * Con quien llama se habla por el MISMO camino por el que sonó: si el timbre vino por neurona, su enlace local se aparta (y
 * al revés), porque quien llama solo tiene abierto ese canal. Además ese enlace va el primero, para que siempre quepa. Pura.
 */
export function enlacesParaContestar(enlaces: EnlaceGrupo[], enlaceTimbre: string): EnlaceGrupo[] {
    const origen = enlaces.find((e) => e.id === enlaceTimbre);
    if (!origen) return enlaces;
    const neurona = origen.neurona?.toLowerCase();
    const porNeurona = origen.id.startsWith("neurona:");
    const mismoAparato = (e: EnlaceGrupo) =>
        neurona ? e.neurona?.toLowerCase() === neurona || (porNeurona && !e.neurona && e.uid === origen.uid) : false;
    const resto = enlaces.filter((e) => e !== origen && !mismoAparato(e));
    return [{ ...origen, rttMs: 0 }, ...resto];
}

/** Entra en la sala de un timbre de grupo por la malla (botón «Aceptar» o «Solo voz»). */
export async function unirseAGrupoMalla(t: TimbreEntrante, opciones: { camara?: boolean } = {}): Promise<ResultadoGrupoMalla> {
    if (!t.malla) return { ok: false, motivo: "Esa llamada no es por la malla." };
    const malla = t.malla;
    try {
        const acciones = await import("./acciones");
        if (acciones.hayLlamadaEnCurso()) return { ok: false, motivo: "Ya estás en otra llamada. Cuelga antes de unirte a esta." };
        if (!soportaLlamadas()) return { ok: false, motivo: (await motivoSinLlamadas()).motivo };
        const yo = await miIdentidad();
        if (!yo?.uid) return { ok: false, motivo: "Sin cuenta en este aparato no se puede entrar." };
        // Mis enlaces con aparatos de los miembros de ESTA llamada (por cada uno, un canal directo).
        const decision = planGrupoMalla({ miembros: malla.miembros, miUid: yo.uid, enlaces: enlacesParaContestar(await enlacesGrupoAhora(), malla.enlaceId), pedido: malla.video && opciones.camara !== false ? "video" : "audio" });

        // Separar por tipo de enlace
        const invitadosLocal = decision.invitados.filter((i) => i.enlaceId.startsWith("local:"));
        const invitadosNeurona = decision.invitados.filter((i) => i.enlaceId.startsWith("neurona:"));
        const enlaces = invitadosLocal.map((i) => enlaceLocal(i.enlaceId)).filter((e): e is EnlaceLocalVivo => !!e && safeAbierto(e));

        const esNeurona = malla.enlaceId.startsWith("neurona:");
        if (esNeurona) {
            if (!invitadosNeurona.some((i) => i.enlaceId === malla.enlaceId)) return { ok: false, motivo: "El enlace con quien llama se ha cerrado." };
        } else if (!enlaces.some((e) => e.id === malla.enlaceId)) {
            const original = enlaceLocal(malla.enlaceId);
            if (!original || !safeAbierto(original)) return { ok: false, motivo: "El enlace con quien llama se ha cerrado." };
            enlaces.unshift(original);
        }

        const aparatos = Math.min(MAX_GRUPO_MALLA, decision.invitados.length + 1);
        const medios0 = decidirMediosGrupo(malla.video && opciones.camara !== false ? "video" : "audio", aparatos, decision.invitados);
        const [medios, nodo] = await Promise.all([obtenerMedios({ audio: true, video: medios0.video }), nodoDeInvitacion(t.nodo)]);
        if (!medios.stream && !medios.error) return { ok: false, motivo: "No se pudo usar el micrófono." };
        if (nodo?.soloNodo && !nodo.invitacion) {
            if (medios.stream) pararStream(medios.stream);
            await rechazarGrupoMalla(t, "su aparato no llega al nodo de esta llamada");
            return { ok: false, motivo: nodo.texto };
        }
        const sala = t.sesionId;

        const neuronas = invitadosNeurona.length ? await prepararNeuronas(invitadosNeurona, acciones.extrasDeNeurona) : SIN_NEURONAS;
        const canalesDirectos = () => [
            ...enlaces.slice(0, MAX_GRUPO_MALLA - 1).map((e) => abrirCanalLlamadaPorEnlace(e, sala, clavePestana(yo.base))),
            ...neuronas.abrirCanales(sala, clavePestana(yo.base)),
        ];

        // Se guarda el canal del nodo para poder decir, con su respuesta, si entré en él.
        let canalNodo: ConexionCanal | null = null;
        const conCanal = nodo?.invitacion ? { ...nodo, canal: (id: string, clave: string) => (canalNodo = nodo.canal(id, clave)) } : null;
        const motor = new MotorLlamada({
            sesionId: sala,
            yo,
            colgarAlQuedarSolo: false,
            ...conNodo({ iceServers: [], hayTurn: false, tema: null, canalesDirectos }, conCanal, sala, clavePestana(yo.base)),
            ...(invitadosNeurona.length ? { vozDatos: neuronas.vozDatos } : {}),
        });
        if (medios.stream) await motor.prepararMedios({ audio: true, video: medios0.video, stream: medios.stream });
        else {
            const r = await motor.prepararMedios({ audio: true, video: false });
            if (!r.audio && r.error) motor.avisar(`${r.error} Entras sin micrófono: puedes escuchar y activarlo luego.`);
        }
        const avisos = [nodo?.invitacion ? null : nodo?.texto, medios0.motivo, medios.aviso, ...medios0.avisos].filter(Boolean);
        if (avisos.length) motor.avisar(avisos.join(" "));
        acciones.activarLlamada({
            sesionId: sala,
            tipo: medios0.video ? "video" : "audio",
            hiloId: hiloDeChat(t.hiloId),
            titulo: t.tituloHilo ?? t.llamante.nombre,
            mensajeId: null,
            adjunto: null,
            esCreador: false,
            token: null,
            unoAUno: false,
            motor,
            minimizada: false,
            via: textoViaGrupo(aparatos, medios0.video, nodo?.invitacion?.n),
        });
        motor.entrar();

        // Responder al timbre: por enlace local O por neurona (no los dos)
        const alcanza = Array.from(new Set(decision.invitados.map((i) => i.uid)));
        const enNodo = await entroEnNodo(canalNodo);
        const res: MensajeGrupo = { t: "llg.res", v: 1, s: sala, si: true, de: { uid: yo.uid, nombre: yo.nombre }, alcanza, ...(enNodo ? { nodo: true as const } : {}) };
        if (esNeurona) {
            const invitado = decision.invitados.find((i) => i.enlaceId === malla.enlaceId);
            if (invitado?.neurona) await mandarPorNeurona(invitado.neurona, res);
        } else {
            mandar(malla.enlaceId, res);
        }
        return { ok: true, sala };
    } catch {
        return { ok: false, motivo: "No se pudo entrar en la llamada por la malla." };
    }
}

/** Dice «no» por el enlace por el que llegó la invitación. */
export async function rechazarGrupoMalla(t: TimbreEntrante, motivo?: string): Promise<void> {
    if (!t.malla) return;
    const malla = t.malla;
    const yo = await miIdentidad().catch(() => null);
    const msg = {
        t: "llg.res" as const,
        v: 1 as const,
        s: t.sesionId,
        si: false,
        de: { uid: yo?.uid ?? "anon", nombre: yo?.nombre ?? "Alguien" },
        alcanza: [],
        ...(motivo ? { motivo } : {}),
    };
    if (malla.enlaceId.startsWith("neurona:")) {
        const suya = (await enlacesNeuronaAhora()).find((e) => e.id === malla.enlaceId)?.neurona;
        await mandarPorNeurona(suya ?? malla.enlaceId.slice("neurona:".length), msg);
    } else {
        mandar(malla.enlaceId, msg);
    }
}

/* ══════════════════════════ Recepción ══════════════════════════ */

const caducidades = new Map<string, ReturnType<typeof setTimeout>>();

/** Origen de un mensaje de grupo: enlace local o neurona. */
type OrigenGrupo = { tipo: "local"; enlace: EnlaceLocalVivo; enlaceId: string } | { tipo: "neurona"; neurona: string; uid: string; enlaceId: string };

/** De qué neurona y de qué cuenta es el enlace por el que llegó un mensaje (nunca lo que diga el propio mensaje). */
async function origenNeurona(enlaceId: string): Promise<OrigenGrupo | null> {
    try {
        const tu = await cargarTransporte();
        const alcanza = (await tu.enlacesDisponibles()).find((e) => e.id === enlaceId)?.alcanza;
        if (!alcanza?.neuronDeviceId) return null;
        const uid = alcanza.uid ?? (await buscadorUidPropio())(alcanza.neuronDeviceId) ?? null;
        // Sin saber de quién es ese aparato no se admite nada: el mensaje podría venir en nombre de otro.
        if (!uid) return null;
        return { tipo: "neurona", neurona: alcanza.neuronDeviceId, enlaceId: `neurona:${alcanza.neuronDeviceId.toLowerCase()}`, uid };
    } catch {
        return null;
    }
}

async function recibir(origen: OrigenGrupo, data: unknown): Promise<void> {
    const msg = leerMensajeGrupo(data, Date.now());
    if (!msg) return;
    if (msg.t === "llg.inv") {
        const yo = await miIdentidad().catch(() => null);
        const { activa, timbres } = leerLlamadas();
        if (activa?.sesionId === msg.s || timbres.some((x) => x.sesionId === msg.s)) return;
        const uidEnlace = origen.tipo === "local" ? origen.enlace.par.uid : origen.uid;
        const admitida = admitirInvitacion(msg, { miUid: yo?.uid ?? null, uidEnlace, enLlamada: !!activa && !activa.motor.cerrada });
        if (!admitida.ok) {
            if (admitida.motivo === "ya estás en otra llamada") {
                const res = { t: "llg.res" as const, v: 1 as const, s: msg.s, si: false, de: { uid: yo?.uid ?? "anon", nombre: yo?.nombre ?? "Alguien" }, alcanza: [], motivo: "está en otra llamada" };
                if (origen.tipo === "local") mandar(origen.enlace.id, res);
                else await mandarPorNeurona(origen.neurona, res);
            }
            return;
        }
        agregarTimbre({
            sesionId: msg.s,
            tipo: msg.tipo,
            hiloId: msg.h,
            tipoHilo: msg.tc,
            tituloHilo: msg.titulo ?? null,
            mensajeId: "",
            llamante: { uid: msg.de.uid, nombre: msg.de.nombre, avatar: null },
            silenciado: false,
            llegada: Date.now(),
            malla: { enlaceId: origen.enlaceId, miembros: msg.miembros, video: msg.video },
            ...(msg.nodo ? { nodo: msg.nodo } : {}),
        });
        const previa = caducidades.get(msg.s);
        if (previa) clearTimeout(previa);
        caducidades.set(
            msg.s,
            setTimeout(() => {
                caducidades.delete(msg.s);
                quitarTimbre(msg.s);
            }, ESPERA_INVITACION_MS),
        );
        return;
    }
    if (msg.t === "llg.fin") {
        const t = leerLlamadas().timbres.find((x) => x.sesionId === msg.s);
        if (t?.malla?.enlaceId === origen.enlaceId && t.llamante.uid === msg.de.uid) quitarTimbre(msg.s);
        return;
    }
    // llg.res: solo la llamada que salió de aquí, y solo por un enlace al que sonó.
    const s = salientes.get(msg.s);
    if (!s || !s.plan.invitados.some((i) => i.enlaceId === origen.enlaceId)) return;
    const uidOrigen = origen.tipo === "local" ? origen.enlace.par.uid : origen.uid;
    if (uidOrigen && uidOrigen !== msg.de.uid) return;
    s.pendientes.delete(origen.enlaceId);
    if (msg.si) {
        s.alcanza.set(origen.enlaceId, { uid: msg.de.uid, nombre: msg.de.nombre, alcanza: msg.alcanza, nodo: msg.nodo });
        avisarTopologia(s);
        return;
    }
    s.motor.avisar(`${msg.de.nombre} no puede atender ahora${msg.motivo ? ` (${msg.motivo})` : ""}.`);
    const contestada = s.motor.estado().contestada;
    if (!s.pendientes.size && !s.alcanza.size && !contestada) s.motor.colgar("Nadie del grupo puede atender ahora.");
}

let escuchando = false;
const bajasEnlace = new Map<string, () => void>();
let bajaNeurona: (() => void) | null = null;

/**
 * Escucha las invitaciones de grupo en cada enlace sin internet (los que hay y los que se abran)
 * y por el transporte universal de neuronas. Idempotente; devuelve la baja.
 */
export function iniciarGrupoMalla(): () => void {
    if (escuchando) return () => undefined;
    escuchando = true;
    const bajaAlta = alRegistrarEnlaceLocal((e) => {
        if (bajasEnlace.has(e.id)) return;
        try {
            bajasEnlace.set(e.id, e.alMensaje((d) => void recibir({ tipo: "local", enlace: e, enlaceId: e.id }, d)));
        } catch {
            /* enlace sin canal */
        }
    });
    // Escuchar también por el transporte universal (neurona: Bluetooth, red local nativa…)
    void cargarTransporte().then((tu) => {
        bajaNeurona = tu.alRecibirMensaje("llamada-canal", (m) => {
            // Por el mismo canal viaja la señalización `llc.*` (canal-enlace-transporte): aquí solo el timbre.
            if (!m.origen?.enlaceId || !leerMensajeGrupo(m.cuerpo, Date.now())) return;
            void origenNeurona(m.origen.enlaceId).then((o) => (o ? recibir(o, m.cuerpo) : undefined));
        });
    }).catch(() => undefined);

    // Un timbre que se va (aceptado, rechazado o caducado) deja de vigilar su caducidad.
    const bajaStore = suscribirLlamadas(() => {
        const vivos = new Set(leerLlamadas().timbres.map((t) => t.sesionId));
        for (const [s, tm] of caducidades) {
            if (!vivos.has(s)) {
                clearTimeout(tm);
                caducidades.delete(s);
            }
        }
    });
    return () => {
        escuchando = false;
        bajaAlta();
        bajaStore();
        if (bajaNeurona) {
            try {
                bajaNeurona();
            } catch {
                /* noop */
            }
            bajaNeurona = null;
        }
        for (const b of bajasEnlace.values()) {
            try {
                b();
            } catch {
                /* noop */
            }
        }
        bajasEnlace.clear();
        for (const tm of caducidades.values()) clearTimeout(tm);
        caducidades.clear();
    };
}

/** Solo pruebas. */
export function __estadoGrupoMalla(): { salientes: string[]; escuchando: boolean } {
    return { salientes: Array.from(salientes.keys()), escuchando };
}
