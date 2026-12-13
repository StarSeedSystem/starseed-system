/**
 * Puerta de dueño para la capa privada «Producción StarSeed» (BIB1213-A1)
 * ─────────────────────────────────────────────────────────────────────────────
 * Solo el dueño configurado en STARSEED_CAPA_PRODUCCION_DUENOS puede acceder.
 * En desarrollo y en despliegue local no se exige dueño.
 *
 * Solo servidor (usa `@/utils/supabase/server` y `@/lib/aurora/voz-starseed/puerta-local`).
 */

import { createClient } from "@/utils/supabase/server";
import { esDespliegueLocal } from "@/lib/aurora/voz-starseed/puerta-local";
import { NextResponse } from "next/server";

export async function exigirDuenoCapaProduccion(
    req: Request,
    deps?: { obtenerUsuarioId?: () => Promise<string | null> },
): Promise<Response | null> {
    // En desarrollo no se exige dueño
    if (process.env.NODE_ENV !== "production") return null;

    // En despliegue local (la Mac) no se exige dueño
    if (esDespliegueLocal(req)) return null;

    // Obtener el id de usuario
    let usuarioId: string | null = null;
    if (deps?.obtenerUsuarioId) {
        usuarioId = await deps.obtenerUsuarioId();
    } else {
        try {
            const supabase = await createClient();
            const { data, error } = await supabase.auth.getUser();
            if (!error && data.user) {
                usuarioId = data.user.id;
            }
        } catch {
            // Cualquier error = sin usuario
            usuarioId = null;
        }
    }

    // Sin usuario → 401
    if (!usuarioId) {
        return NextResponse.json(
            { error: "Inicia sesión para ver tu capa privada" },
            { status: 401, headers: { "Cache-Control": "no-store" } },
        );
    }

    // Leer la lista de dueños desde la variable de entorno
    const duenosRaw = process.env.STARSEED_CAPA_PRODUCCION_DUENOS ?? "";
    const duenos = duenosRaw
        .split(",")
        .map((id) => id.trim())
        .filter((id) => id.length > 0);

    // Si la lista está vacía o el usuario no está en ella → 403
    if (duenos.length === 0 || !duenos.includes(usuarioId)) {
        return NextResponse.json(
            { error: "Esta capa es privada" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
        );
    }

    // Es dueño → pasa
    return null;
}