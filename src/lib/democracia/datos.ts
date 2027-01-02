"use client";

// Acceso a datos de la democracia del OS: solo funciones del servidor (las tablas no se tocan). Contrato: architecture/democracia-en-todo.md
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { senalEsencial } from "@/lib/consumo/guardian";
import { onTableChange } from "@/lib/realtime/realtime";
import { esFaltaDeEsquema } from "@/lib/mensajeria/sesiones-vivas";
import { nuevoComprobante, type Ambito, type NivelVotacion, type TipoVotacion, type Votacion, type Voto } from "./votaciones";
import type { Asamblea, ModoAsistencia } from "./asambleas";
import type { AdjuntoNota, ClaseUso, Recurso } from "./recursos";

export const SIN_ACTIVAR = "Las votaciones, asambleas y recursos nuevos aún no están activados en este servidor.";
export interface Respuesta<T> { dato: T | null; error: string | null }

async function rpc<T>(nombre: string, args: Record<string, unknown>, plazo = 12_000): Promise<Respuesta<T>> {
    try {
        const { data, error } = await createClient().rpc(nombre, args).abortSignal(senalEsencial(plazo));
        if (!error) return { dato: data as T, error: null };
        if (esFaltaDeEsquema(error)) return { dato: null, error: SIN_ACTIVAR };
        // P0001 son las frases escritas a propósito en la migración; lo demás no le dice nada a una persona.
        if (error.code === "P0001") return { dato: null, error: error.message };
        if (error.code === "23514") return { dato: null, error: "Hay un dato que no vale. Los enlaces empiezan por https://." };
        if (error.code === "42501") return { dato: null, error: "Inicia sesión para continuar." };
        return { dato: null, error: "No se pudo completar. Revisa la conexión y prueba otra vez." };
    } catch {
        return { dato: null, error: "No se pudo completar. Revisa la conexión y prueba otra vez." };
    }
}

// ── Votaciones ──
export interface NuevaVotacion {
    titulo: string; detalle?: string; tipo: TipoVotacion; tema?: string; nivel: NivelVotacion; ambito: Ambito; ambito_ref?: string | null;
    opciones?: { texto: string; detalle?: string; enlace?: string; cupo?: number }[]; cierra?: string | null; sugerencias?: boolean;
    resultados?: "siempre" | "al_votar" | "al_cerrar"; quorum?: number; umbral?: number; max_votos?: number; secreta?: boolean; proposal_id?: string;
}
export const crearVotacion = (p: NuevaVotacion) => rpc<string>("votacion_crear", { p });
export const verVotacion = (id: string) => rpc<Votacion>("votacion_ver", { p_id: id });
export const votacionesDe = (ambito: Ambito, ref: string | null, limite = 20) => rpc<string[]>("votaciones_de", { p_ambito: ambito, p_ref: ref, p_limite: limite });
export const votacionesMias = (limite = 12) => rpc<string[]>("votaciones_mias", { p_limite: limite });
export const sugerirOpcion = (id: string, opcion: { texto: string; detalle?: string; enlace?: string }) => rpc<Votacion>("votacion_sugerir", { p_id: id, p_opcion: opcion });
export const cambiarOpcion = (opcion: string, estado: "activa" | "sonando" | "hecha" | "retirada") => rpc<Votacion>("votacion_opcion", { p_opcion: opcion, p_estado: estado });
export const cerrarVotacion = (id: string, anular = false) => rpc<Votacion>("votacion_cerrar", { p_id: id, p_anular: anular });
export const votantesDe = (id: string) => rpc<{ user_id: string; contenido: Voto }[]>("votacion_votantes", { p_id: id });
export const papeletasDe = (id: string) => rpc<{ huella: string; contenido: Voto }[]>("votacion_papeletas", { p_id: id });

const claveComprobante = (id: string) => `starseed.votacion.comprobante.${id}`;
export function comprobanteDe(id: string): string | null {
    try { return localStorage.getItem(claveComprobante(id)); } catch { return null; }
}
export async function votar(v: Votacion, voto: Voto): Promise<Respuesta<Votacion>> {
    if (!v.secreta) return rpc<Votacion>("votacion_votar", { p_id: v.id, p_voto: voto }, 20_000);
    const { codigo, huella } = await nuevoComprobante();
    // Se guarda ANTES de enviar: si se corta la red tras contar el voto, la persona no se queda sin su comprobante.
    try { localStorage.setItem(claveComprobante(v.id), codigo); } catch { /* sin almacenamiento: se enseña igual */ }
    return rpc<Votacion>("votacion_votar", { p_id: v.id, p_voto: voto, p_huella: huella }, 20_000);
}

// ── Una fila viva: se relee cuando el servidor avisa de un cambio; sin cuenta, cada 8 s con la página a la vista ──
function useVivo<T>(tabla: string, id: string | null, leer: (id: string) => Promise<Respuesta<T>>, sondear: (d: T) => boolean) {
    const [dato, setDato] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const turno = useRef(0);
    const recargar = useCallback(async () => {
        if (!id) { setCargando(false); return; }
        const mio = ++turno.current;
        const r = await leer(id);
        if (mio !== turno.current) return; // llegó una lectura o un voto más nuevos
        setCargando(false);
        setError(r.error);
        if (!r.error) setDato(r.dato);
    }, [id, leer]);
    const poner = useCallback((d: T) => { turno.current++; setDato(d); setError(null); }, []);
    useEffect(() => { setDato(null); setCargando(true); void recargar(); }, [recargar]);
    useEffect(() => {
        if (!id) return;
        let t: ReturnType<typeof setTimeout> | undefined;
        const baja = onTableChange(tabla, { filter: `id=eq.${id}`, event: "UPDATE" }, () => { clearTimeout(t); t = setTimeout(() => void recargar(), 250); });
        return () => { clearTimeout(t); baja(); };
    }, [tabla, id, recargar]);
    const aSondear = dato !== null && sondear(dato);
    useEffect(() => {
        if (!aSondear) return;
        const t = setInterval(() => { if (document.visibilityState === "visible") void recargar(); }, 8_000);
        return () => clearInterval(t);
    }, [aSondear, recargar]);
    return { dato, error, cargando, recargar, poner };
}
const sondearVotacion = (v: Votacion) => v.abierta && !v.con_cuenta;
export const useVotacion = (id: string | null) => useVivo<Votacion>("os_votaciones", id, verVotacion, sondearVotacion);

/** Lista de ids con su recarga. `clave` cambia cuando cambia lo que se pide. */
export function useIds(leer: () => Promise<Respuesta<string[]>>, clave: string) {
    const [ids, setIds] = useState<string[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const ref = useRef(leer);
    ref.current = leer;
    const recargar = useCallback(async () => {
        const r = await ref.current();
        setError(r.error);
        setIds(r.dato ?? []);
    }, []);
    useEffect(() => { setIds(null); void recargar(); }, [recargar, clave]);
    return { ids, error, recargar };
}

// ── Asambleas ──
export interface NuevaAsamblea {
    titulo: string; motivo?: string; ambito?: Ambito; ambito_ref?: string | null; proposal_id?: string; votacion_id?: string; empieza: string; termina?: string;
    presencial: boolean; lugar?: string; mapa?: string; aforo?: number; video: boolean; enlace_video?: string; orden_dia?: string[];
}
export const convocarAsamblea = (p: NuevaAsamblea) => rpc<{ id: string; avisadas: number }>("asamblea_convocar", { p });
export const verAsamblea = (id: string) => rpc<Asamblea>("asamblea_ver", { p_id: id });
export const asambleasDe = (q: { ambito?: Ambito; ref?: string | null; propuesta?: string; votacion?: string }) =>
    rpc<string[]>("asambleas_de", { p_ambito: q.ambito ?? null, p_ref: q.ref ?? null, p_proposal: q.propuesta ?? null, p_votacion: q.votacion ?? null });
export const responderAsamblea = (id: string, modo: ModoAsistencia) => rpc<Asamblea>("asamblea_responder", { p_id: id, p_modo: modo });
export const cambiarAsamblea = (id: string, p: Partial<{ empieza: string; termina: string; lugar: string; enlace_video: string; acta: string; estado: "celebrada" | "cancelada" }>) => rpc<Asamblea>("asamblea_cambiar", { p_id: id, p });
const noSondear = () => false;
export const useAsamblea = (id: string | null) => useVivo<Asamblea>("os_asambleas", id, verAsamblea, noSondear);

// ── Avisos a personas afectadas ──
export const notificarAfectados = (propuesta: string) => rpc<number>("gov_notificar_afectados", { p_proposal: propuesta });
export const contarAfectados = (scope: string, ref: string | null, entidades: string[]) => rpc<number>("dem_contar_afectados", { p_scope: scope, p_ref: ref, p_entidades: entidades });
export async function leerAvisos(): Promise<Respuesta<{ globales: boolean }>> {
    const { data, error } = await createClient().from("os_avisos_democracia").select("globales").abortSignal(senalEsencial()).maybeSingle();
    if (error) return { dato: null, error: esFaltaDeEsquema(error) ? SIN_ACTIVAR : "No se pudieron leer tus avisos." };
    return { dato: { globales: data?.globales ?? true }, error: null };
}
export async function guardarAvisos(globales: boolean): Promise<string | null> {
    const s = createClient();
    const { data } = await s.auth.getUser();
    if (!data.user) return "Inicia sesión para cambiar tus avisos.";
    const { error } = await s.from("os_avisos_democracia").upsert({ user_id: data.user.id, globales });
    return error ? "No se pudo guardar. Prueba otra vez." : null;
}

// ── Recursos ──
export const recursosDe = (ambito: Ambito, ref: string | null) => rpc<Recurso[]>("recursos_de", { p_ambito: ambito, p_ref: ref });
export const guardarRecurso = (p: Partial<Recurso>) => rpc<string>("recurso_guardar", { p });
export const usarRecurso = (id: string, p: { clase: ClaseUso; cantidad?: number; desde?: string; hasta?: string; nota?: string; persona?: string }) => rpc<string>("recurso_usar", { p_recurso: id, p });
export const resolverUso = (id: string, estado: "activa" | "rechazada" | "terminada" | "cancelada") => rpc<null>("recurso_resolver", { p_uso: id, p_estado: estado });
export const anotarRecurso = (id: string, texto: string, adjuntos: AdjuntoNota[]) => rpc<string>("recurso_anotar", { p_recurso: id, p_texto: texto, p_adjuntos: adjuntos });

// ── Nombres ──
const nombres = new Map<string, string>();
/** Nombre visible de cada cuenta; «Alguien» mientras no se sepa. */
export function useNombres(uids: string[]): (uid: string) => string {
    const [, repintar] = useState(0);
    const clave = [...new Set(uids)].filter((u) => !nombres.has(u)).sort().join(",");
    useEffect(() => {
        if (!clave) return;
        let vivo = true;
        void createClient().from("profiles").select("user_id, display_name, handle").in("user_id", clave.split(",").slice(0, 200)).abortSignal(senalEsencial()).then(({ data }) => {
            for (const p of data ?? []) if (!nombres.has(p.user_id)) nombres.set(p.user_id, p.display_name || p.handle || "Alguien");
            if (vivo) repintar((n) => n + 1);
        });
        return () => { vivo = false; };
    }, [clave]);
    return (uid) => nombres.get(uid) ?? "Alguien";
}
