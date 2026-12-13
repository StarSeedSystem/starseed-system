/**
 * POST /api/mando/lanzamientos/pruebas/control (PRB1111V)
 * ─────────────────────────────────────────────────────────────────────────────
 * Lo que Alex pide al director de pruebas desde el panel «Pruebas»: compilar, cancelar, reintentar lo que falló,
 * volver a publicar el manifiesto o pedir arreglo a la dirección. NADA se ejecuta aquí: cada pulsación escribe UNA
 * petición en `pruebas-peticiones/<id>.json` (formato de PRB1111W) y el director la lee en su próxima pasada.
 *
 * ⚠️ Solo desde la Genesis local: `guardianMando` + esta máquina + la propia página (`Sec-Fetch-Site: same-origin`).
 * Si el director no corre (sin estado, parado, ilegible o en pausa), responde 409 con el motivo y NO escribe: una
 * petición que nadie lee es una promesa falsa. Dos pulsaciones seguidas no escriben dos peticiones.
 *
 * CB1212 · LA APROBACIÓN DEL DUEÑO: ninguna compilación de prueba sale sin Maggasukha. Esta ruta es SU puerta: solo
 * se llega con la sesión de MetaGenesis (`guardianMando`: miembro de MetaGenesis o la propia máquina), desde esta Mac
 * y desde la propia página. Por eso una petición `compilar` escrita aquí lleva `aprobada_por_dueno: true` (la pide él
 * y compila directo), y solo desde aquí (o su terminal, o la acción aprobable) se escriben `aprobar-compilacion` y
 * `rechazar-compilacion`, que cierran el grupo de la lista de compilaciones (campo `grupo` = su id).
 */

import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import { leerComprobaciones } from "@/lib/mando/lanzamientos-pruebas-fuentes";
import { cuerpoDePeticion, idDePeticion, leePeticionesDeRonda, peticionPendienteDe, validarControl, vistaDirector } from "@/lib/mando/pruebas-vivas";
import { leerDirectorArchivo, leerPeticiones, rutaPeticiones } from "@/lib/mando/pruebas-vivas-fuentes";
import { esPeticionDeEstaMaquina } from "@/lib/seguridad/misma-maquina";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };
const error = (mensaje: string, status: number) => Response.json({ error: mensaje }, { status, headers: SIN_CACHE });

const ACCIONES_DE_LA_LISTA = ["aprobar-compilacion", "rechazar-compilacion"];
const ID_GRUPO = /^[a-z0-9][a-z0-9-]{2,39}$/;

/** Escribe un archivo de petición con los campos que se le den (tmp + rename). Devuelve el id. */
async function escribirPeticionDelDueno(cuerpo: (id: string, t: string) => Record<string, unknown>): Promise<string> {
    const ahora = Date.now();
    const id = idDePeticion(ahora, Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0"));
    const t = new Date(ahora).toISOString().replace(/\.\d{3}Z$/, "Z");
    const carpeta = rutaPeticiones();
    await mkdir(carpeta, { recursive: true });
    const destino = path.join(carpeta, `${id}.json`);
    const tmp = `${destino}.tmp`;
    await writeFile(tmp, JSON.stringify(cuerpo(id, t), null, 2) + "\n", "utf8");
    await rename(tmp, destino);
    return id;
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    if (!esPeticionDeEstaMaquina(peticion) || peticion.headers.get("sec-fetch-site") !== "same-origin") {
        return error("Solo se pide al director de pruebas desde Genesis en esta Mac.", 403);
    }
    let cuerpo: unknown;
    try {
        cuerpo = await peticion.json();
    } catch {
        return error("Cuerpo JSON inválido.", 400);
    }
    // CB1212: el sí o el no del dueño a la lista de compilaciones (se atiende antes de `validarControl`: no es una acción vieja)
    const pedida = typeof cuerpo === "object" && cuerpo !== null ? (cuerpo as { accion?: unknown; grupo?: unknown }) : {};
    const deLista = typeof pedida.accion === "string" && ACCIONES_DE_LA_LISTA.includes(pedida.accion) ? pedida.accion : null;
    let grupo: string | null = null;
    if (deLista && pedida.grupo !== undefined && pedida.grupo !== null) {
        if (typeof pedida.grupo !== "string" || !ID_GRUPO.test(pedida.grupo)) return error("Grupo de compilaciones no válido.", 400);
        grupo = pedida.grupo;
    }
    const validada = deLista ? null : validarControl(cuerpo);
    if (validada && "error" in validada) return error(validada.error, 400);
    const p = validada && !("error" in validada) ? validada : null;
    const accion = deLista ?? p?.accion ?? "";

    const director = await leerDirectorArchivo();
    const vista = vistaDirector(director, Date.now());
    // RON1112C: las de la ronda de aparatos las atiende el director aun en pausa (proteger la Mac no lanza nada).
    const deRonda = accion === "ronda-iniciar" || accion === "ronda-terminar";
    if (!(deRonda ? leePeticionesDeRonda(vista) : vista.leePeticiones)) return error(vista.texto, 409);

    if (p && p.accion === "pedir-arreglo") {
        const archivo = await leerComprobaciones();
        const prueba = archivo.pruebas[String(p.prueba)];
        if (p.comprobacion && !prueba?.comprobaciones.some((c) => c.id === p.comprobacion)) {
            return error(`No existe la comprobación ${p.comprobacion} de la prueba.${p.prueba}.`, 404);
        }
    }
    const previas = await leerPeticiones(director);
    // RON1112C: terminar una ronda ya terminada, o iniciar otra mientras la anterior espera, son dos pulsaciones para lo mismo.
    const repetida = peticionPendienteDe(accion, previas);
    if (repetida) return error(`Ya hay una petición «${accion}» sin atender (${repetida.id}): el director aún no la ha leído.`, 409);

    try {
        const id = await escribirPeticionDelDueno((nuevoId, t) => {
            if (deLista) return { formato: 1, id: nuevoId, accion: deLista, quien: "alex", t, aprobada_por_dueno: true, ...(grupo ? { grupo } : {}) };
            const base = cuerpoDePeticion(p!, nuevoId, t);
            // Lo pide Maggasukha desde su sesión de MetaGenesis: vale como aprobada y compila directo (CB1212).
            return p!.accion === "compilar" ? { ...base, aprobada_por_dueno: true, origen: "metagenesis" } : base;
        });
        return Response.json({ ok: true, id, accion }, { headers: SIN_CACHE });
    } catch {
        return error("No se pudo escribir la petición.", 500);
    }
}
