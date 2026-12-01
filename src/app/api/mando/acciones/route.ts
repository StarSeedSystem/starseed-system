import { guardianMando } from "@/lib/mando/guardian";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import type { DatosHiggsfield, PropuestaHiggsfield } from "@/lib/mando/acciones-alex";

export const runtime = "nodejs";

const ejecutarArchivo = promisify(execFile);

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

function texto(v: unknown): string {
    return typeof v === "string" ? v : "";
}

function numero(v: unknown): number | null {
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function carpetaHiggsfield(): string {
    const base =
        process.env.STARSEED_PRODUCCION_DIR ?? join(os.homedir(), ".starseed", "produccion");
    return join(base, "higgsfield");
}

function leerJsonSeguro(ruta: string): unknown {
    try {
        return JSON.parse(readFileSync(ruta, "utf-8")) as unknown;
    } catch {
        return null;
    }
}

/** `gasto.jsonl` (una línea por gasto) o un JSON con la lista entera. */
function leerGastos(ruta: string): Record<string, unknown>[] {
    try {
        const entero = JSON.parse(readFileSync(ruta, "utf-8")) as unknown;
        if (Array.isArray(entero)) return entero.filter(esObjeto);
    } catch {
        /* no es un JSON entero: se prueba línea a línea */
    }
    try {
        return readFileSync(ruta, "utf-8")
            .split("\n")
            .map((linea) => linea.trim())
            .filter(Boolean)
            .map((linea) => {
                try {
                    return JSON.parse(linea) as unknown;
                } catch {
                    return null;
                }
            })
            .filter(esObjeto);
    } catch {
        return [];
    }
}

/** Las etapas del `paquete.json` pueden venir como objeto «0», «1»… o como lista. */
function etapasComoLista(crudo: unknown): Record<string, unknown>[] {
    if (Array.isArray(crudo)) return crudo.filter(esObjeto);
    if (!esObjeto(crudo)) return [];
    return Object.entries(crudo)
        .filter(([, valor]) => esObjeto(valor))
        .map(([clave, valor]) => {
            const numeroEtapa = Number(clave);
            return {
                etapa: Number.isFinite(numeroEtapa) ? numeroEtapa : clave,
                ...(valor as Record<string, unknown>),
            };
        })
        .sort((a, b) => {
            const na = Number(a.etapa);
            const nb = Number(b.etapa);
            if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
            return String(a.etapa).localeCompare(String(b.etapa));
        });
}

function normalizarPaquete(crudo: Record<string, unknown>): Record<string, unknown> {
    return {
        proyecto: texto(crudo.proyecto) || texto(crudo.clave) || "Sin proyecto",
        etapa: crudo.etapa,
        estado: crudo.estado,
        etapas: etapasComoLista(crudo.etapas),
    };
}

function paquetesDeArchivo(crudo: unknown): Record<string, unknown>[] {
    if (Array.isArray(crudo)) return crudo.filter(esObjeto).map(normalizarPaquete);
    if (!esObjeto(crudo)) return [];
    if (Array.isArray(crudo.paquetes)) return crudo.paquetes.filter(esObjeto).map(normalizarPaquete);
    if ("etapas" in crudo || "proyecto" in crudo) return [normalizarPaquete(crudo)];
    return Object.entries(crudo)
        .filter(([, valor]) => esObjeto(valor))
        .map(([clave, valor]) => normalizarPaquete({ clave, ...(valor as Record<string, unknown>) }));
}

function leerPaquetes(carpeta: string): Record<string, unknown>[] {
    const salida: Record<string, unknown>[] = [];
    for (const ruta of [
        join(carpeta, "paquetes.json"),
        join(carpeta, "paquete.json"),
        join(dirname(carpeta), "paquetes.json"),
    ]) {
        const crudo = leerJsonSeguro(ruta);
        if (crudo !== null) salida.push(...paquetesDeArchivo(crudo));
    }
    try {
        for (const nombre of readdirSync(join(dirname(carpeta), "paquetes"))) {
            if (!nombre.endsWith(".json")) continue;
            const crudo = leerJsonSeguro(join(dirname(carpeta), "paquetes", nombre));
            if (crudo !== null) salida.push(...paquetesDeArchivo(crudo));
        }
    } catch {
        /* no hay carpeta de paquetes */
    }
    const vistos = new Set<string>();
    return salida.filter((paquete) => {
        const proyecto = texto(paquete.proyecto);
        if (!proyecto || vistos.has(proyecto)) return false;
        vistos.add(proyecto);
        return true;
    });
}

function leerPropuestas(carpeta: string): PropuestaHiggsfield[] {
    const crudo = leerJsonSeguro(join(carpeta, "propuestas.json"));
    const lista = Array.isArray(crudo)
        ? crudo
        : esObjeto(crudo) && Array.isArray(crudo.propuestas)
          ? crudo.propuestas
          : [];
    const aprobacionesCrudo = leerJsonSeguro(join(carpeta, "aprobaciones.json"));
    const aprobaciones = esObjeto(aprobacionesCrudo) ? aprobacionesCrudo : {};
    const vistas = new Set<string>();
    const salida: PropuestaHiggsfield[] = [];
    for (const item of lista) {
        if (!esObjeto(item)) continue;
        const id = texto(item.id);
        if (!id) continue;
        const aprobacion = aprobaciones[id];
        const estadoAprobacion = esObjeto(aprobacion) ? texto(aprobacion.estado).toLowerCase() : "";
        if (estadoAprobacion === "aprobada" || estadoAprobacion === "rechazada") continue;
        const clave = [
            texto(item.proyecto),
            texto(item.pieza),
            texto(item.modelo),
            texto(item.prompt),
        ].join("|");
        if (vistas.has(clave)) continue;
        vistas.add(clave);
        salida.push({
            id: id.replace(/^higgsfield-/, ""),
            accionId: id.startsWith("higgsfield-") ? id : `higgsfield-${id}`,
            proyecto: texto(item.proyecto) || "Sin proyecto",
            pieza: texto(item.pieza) || "Pieza sin nombre",
            modelo: texto(item.modelo) || "modelo sin definir",
            tomas: numero(item.tomas) ?? 1,
            fecha: texto(item.fecha) || texto(item.creado),
            creditos: numero(item.creditos_estimados) ?? numero(item.creditos) ?? 0,
            motivo: texto(item.motivo) || texto(item.por_que),
            prompt: texto(item.prompt) || undefined,
            fotograma:
                texto(item.fotograma_blender) ||
                texto(item.fotograma_inicio) ||
                texto(item.fotograma_fin) ||
                undefined,
            etapa: texto(item.etapa_paquete) || texto(item.etapa) || undefined,
        });
    }
    return salida;
}

function leerDatosHiggsfield(): DatosHiggsfield {
    const carpeta = carpetaHiggsfield();
    const cuentaCrudo = leerJsonSeguro(join(carpeta, "cuenta.json"));
    const catalogoCrudo = leerJsonSeguro(join(carpeta, "catalogo.json"));
    const sugerenciasCrudo = leerJsonSeguro(join(carpeta, "sugerencias.json"));
    const sugerencias = Array.isArray(sugerenciasCrudo)
        ? sugerenciasCrudo.filter(esObjeto)
        : esObjeto(sugerenciasCrudo) && Array.isArray(sugerenciasCrudo.sugerencias)
          ? sugerenciasCrudo.sugerencias.filter(esObjeto)
          : [];
    const propuestas = leerPropuestas(carpeta);
    return {
        ...(esObjeto(cuentaCrudo) ? { cuenta: cuentaCrudo as DatosHiggsfield["cuenta"] } : {}),
        gastos: leerGastos(join(carpeta, "gasto.jsonl")) as DatosHiggsfield["gastos"],
        paquetes: leerPaquetes(carpeta) as DatosHiggsfield["paquetes"],
        ...(esObjeto(catalogoCrudo) ? { catalogo: catalogoCrudo as DatosHiggsfield["catalogo"] } : {}),
        ...(sugerencias.length
            ? { sugerencias: sugerencias as unknown as DatosHiggsfield["sugerencias"] }
            : {}),
        ...(propuestas.length ? { propuestas } : {}),
    };
}

export async function GET(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    const raiz = process.env.STARSEED_ROOT ?? "/Users/alex/Documents/starseed-os-main";
    const ruta = join(raiz, "starseed_memory_root", "mando", "acciones-de-alex.json");
    const higgsfield = leerDatosHiggsfield();

    if (!existsSync(ruta)) {
        return Response.json({ generado: new Date().toISOString(), acciones: [], higgsfield });
    }

    try {
        const contenido = readFileSync(ruta, "utf-8");
        const datos = JSON.parse(contenido) as unknown;
        return Response.json({ ...(esObjeto(datos) ? datos : {}), higgsfield });
    } catch {
        return Response.json({ generado: new Date().toISOString(), acciones: [], higgsfield });
    }
}

export async function POST(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    const cuerpo: unknown = await req.json().catch(() => null);
    const entrada = cuerpo as { accion?: unknown; id?: unknown; motivo?: unknown } | null;
    const accion = typeof entrada?.accion === "string" ? entrada.accion : "";
    const id = typeof entrada?.id === "string" ? entrada.id.trim() : "";

    if (!id || !["verificar", "aprobar", "rechazar"].includes(accion)) {
        return Response.json({ error: "Acción o identificador no válidos" }, { status: 400 });
    }

    const raiz = process.env.STARSEED_ROOT ?? "/Users/alex/Documents/starseed-os-main";
    const guion = join(raiz, "scripts", "puente", "acciones-de-alex.py");
    const args =
        accion === "aprobar"
            ? [guion, "--aprobar", id]
            : accion === "rechazar"
              ? [
                    guion,
                    "--rechazar",
                    id,
                    ...(typeof entrada?.motivo === "string" && entrada.motivo.trim()
                        ? ["--motivo", entrada.motivo.trim().slice(0, 240)]
                        : []),
                ]
              : [guion, "--verificar", id];

    try {
        // El guion vuelve a medir o resolver la realidad; duplicar aquí esa lógica recrearía el desfase.
        const { stdout } = await ejecutarArchivo("python3", args, {
            cwd: raiz,
            encoding: "utf8",
            timeout: 30_000,
        });
        return new Response(stdout, { headers: { "content-type": "application/json; charset=utf-8" } });
    } catch {
        return Response.json({ error: "No se pudo procesar la acción" }, { status: 500 });
    }
}
