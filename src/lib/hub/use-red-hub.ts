"use client";

/** useRedHub — lee las peticiones de la red y pide los cambios a la base. Sin sondeo: al entrar, al volver a la pestaña y tras cada cambio. */
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { uidActual } from "@/lib/consumo/usuario";
import type { EstadoAyuda, EstadoRed, RedHub } from "./red-ayudas";

const RELEER_MS = 60_000;
/** La base todavía no tiene estas funciones (migración sin aplicar). */
const SIN_FUNCION = /PGRST202|42883/;

export function enFrase(m: string): string {
    if (!m || /fetch|network|JWT|permission denied|schema cache|violates/i.test(m)) return "No se pudo hablar con la red. Prueba en un momento.";
    return `${m[0].toUpperCase()}${m.slice(1)}.`;
}

async function pedir<T>(funcion: string, datos: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await createClient().rpc(funcion, datos);
    if (error) throw Object.assign(new Error(enFrase(error.message)), { codigo: error.code });
    return data as T;
}

export function useRedHub() {
    const [red, setRed] = useState<EstadoRed>({ estado: "cargando" });
    const vivo = useRef(true);
    const leida = useRef(0);
    const turno = useRef(0);

    const releer = useCallback(async () => {
        const mio = ++turno.current;
        leida.current = Date.now();
        let nuevo: EstadoRed;
        try {
            nuevo = (await uidActual()) ? { estado: "lista", red: await pedir<RedHub>("hub_ver") } : { estado: "sin-servicio" };
        } catch (e) {
            const { codigo, message } = e as Error & { codigo?: string };
            nuevo = SIN_FUNCION.test(codigo ?? "") ? { estado: "sin-servicio" } : { estado: "error", motivo: message };
        }
        // Una lectura vieja no pisa a otra más nueva, y un fallo suelto no borra lo que ya se veía.
        if (vivo.current && mio === turno.current) setRed((v) => (nuevo.estado === "error" && v.estado === "lista" ? v : nuevo));
    }, []);

    useEffect(() => {
        vivo.current = true;
        void releer();
        const alVolver = () => { if (!document.hidden && Date.now() - leida.current > RELEER_MS) void releer(); };
        document.addEventListener("visibilitychange", alVolver);
        const { data } = createClient().auth.onAuthStateChange((suceso) => {
            if (suceso === "SIGNED_OUT") { turno.current++; setRed({ estado: "sin-servicio" }); }
            else if (suceso === "SIGNED_IN" && Date.now() - leida.current > 5_000) void releer();
        });
        return () => {
            vivo.current = false;
            document.removeEventListener("visibilitychange", alVolver);
            data.subscription.unsubscribe();
        };
    }, [releer]);

    const hacer = useCallback(async <T,>(funcion: string, datos: Record<string, unknown>): Promise<T> => {
        try { return await pedir<T>(funcion, datos); } finally { void releer(); }
    }, [releer]);

    return {
        red: red.estado === "lista" ? red.red : null,
        estado: red,
        releer,
        publicar: (id: string, firma: string, datos: Record<string, unknown>) => hacer<void>("hub_publicar", { p_id: id, p_firma: firma, p_datos: datos }),
        cerrar: (id: string) => hacer<void>("hub_cerrar", { p_id: id }),
        ayudar: (id: string, firma: string, papel: string, terminada: boolean) => hacer<EstadoAyuda>("hub_ayudar", { p_id: id, p_firma: firma, p_papel: papel, p_terminada: terminada }),
        confirmar: (ayuda: string, si: boolean) => hacer<EstadoAyuda>("hub_confirmar", { p_ayuda: ayuda, p_si: si }),
    };
}
