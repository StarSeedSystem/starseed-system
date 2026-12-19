import "server-only";

import { NextResponse } from "next/server";
import { guardianMando } from "@/lib/mando/guardian";
import { esPeticionDeEstaMaquina } from "@/lib/seguridad/misma-maquina";
import {
    leerTablaPruebas,
    escribirEventoTabla,
} from "@/lib/pruebas/tabla-pruebas-servidor";
import type { EventoTabla, AccionTabla, Prueba, EstadoPrueba, ResultadoPrueba } from "@/lib/pruebas/tabla-pruebas-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };
const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status, headers: SIN_CACHE });

function accionValida(cuerpo: unknown): AccionTabla | { error: string } {
    const o = cuerpo as Record<string, unknown>;
    const tipo = typeof o.tipo === "string" ? o.tipo : "";

    if (tipo === "registrar") {
        const prueba = o.prueba as Record<string, unknown>;
        if (!prueba || typeof prueba.id !== "string" || typeof prueba.titulo !== "string" ||
            typeof prueba.tipo !== "string" || typeof prueba.area !== "string" ||
            typeof prueba.plataforma !== "string" || typeof prueba.version !== "string" ||
            typeof prueba.estado !== "string" || typeof prueba.resultado !== "string" ||
            typeof prueba.registradaPor !== "string") {
            return { error: "Faltan campos obligatorios en la prueba." };
        }
        return { tipo: "registrar", prueba: prueba as Omit<Prueba, "fecha"> };
    }

    if (tipo === "cambiar-estado") {
        if (typeof o.id !== "string" || typeof o.estado !== "string") {
            return { error: "Faltan id o estado." };
        }
        const estadosValidos = ["pendiente", "en-curso", "superada", "fallida", "bloqueada"];
        if (!estadosValidos.includes(o.estado)) return { error: "Estado no válido." };
        const resultado = typeof o.resultado === "string" ? o.resultado : undefined;
        if (resultado && !["bien", "falla", "pendiente"].includes(resultado)) {
            return { error: "Resultado no válido." };
        }
        return { tipo: "cambiar-estado", id: o.id, estado: o.estado as EstadoPrueba, resultado: resultado as ResultadoPrueba | undefined };
    }

    if (tipo === "anotar") {
        if (typeof o.id !== "string" || typeof o.nota !== "string" || !o.nota.trim()) {
            return { error: "Faltan id o nota." };
        }
        if (o.nota.length > 500) return { error: "La nota es demasiado larga (500 caracteres como mucho)." };
        return { tipo: "anotar", id: o.id, nota: o.nota.trim() };
    }

    if (tipo === "aprobar" || tipo === "desaprobar") {
        if (typeof o.id !== "string") return { error: "Falta id." };
        return { tipo, id: o.id };
    }

    return { error: "Acción no válida." };
}

async function esDuenoDeSesion(peticion: Request): Promise<boolean> {
    const veto = await guardianMando(peticion);
    if (veto) return false;
    return esPeticionDeEstaMaquina(peticion) && peticion.headers.get("sec-fetch-site") === "same-origin";
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    try {
        const pruebas = await leerTablaPruebas();
        return NextResponse.json({ pruebas }, { headers: SIN_CACHE });
    } catch {
        return error("No se pudo leer la tabla de pruebas.", 500);
    }
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    if (!esPeticionDeEstaMaquina(peticion) || peticion.headers.get("sec-fetch-site") !== "same-origin") {
        return error("Solo se accede a la tabla de pruebas desde Genesis en esta Mac.", 403);
    }

    let cuerpo: unknown;
    try {
        cuerpo = await peticion.json();
    } catch {
        return error("Cuerpo JSON inválido.", 400);
    }

    const validada = accionValida(cuerpo);
    if ("error" in validada) return error(validada.error, 400);

    const accion = validada;
    const ahora = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const quien = "alex";

    const duenazo = accion.tipo === "aprobar" || accion.tipo === "desaprobar";
    if (duenazo && !(await esDuenoDeSesion(peticion))) {
        return error("Solo el dueño desde su sesión puede aprobar/desaprobar.", 403);
    }

    const evento: EventoTabla = {
        accion,
        t: ahora,
        quien,
        guardianMando: duenazo,
    };

    try {
        await escribirEventoTabla(evento);
        const pruebas = await leerTablaPruebas();
        const prueba = pruebas.find((p) => p.id === (accion.tipo === "registrar" ? accion.prueba.id : accion.id));
        return NextResponse.json({ ok: true, prueba }, { headers: SIN_CACHE });
    } catch {
        return error("No se pudo escribir el evento.", 500);
    }
}