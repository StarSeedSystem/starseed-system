/**
 * Aprobar un traslado o una limpieza del revisor de almacenamiento (POT1223G) — SOLO servidor.
 * `revisor_almacenamiento.py` propone y ejecuta; aquí se anota el sí como lo lee `aprobacion_valida`, se llama a
 * `aplicar <id>` y se retira ese sí: el id es la huella de la ruta y se repite. Del navegador nunca llega una ruta.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { raizDelProyecto } from "./raiz";

type Objeto = Record<string, unknown>;
export type Palabra = "TRASLADAR" | "BORRAR";
export interface FichaAlmacen {
    id: string; nombre: string; gb: number; motivo: string; destino: string | null; confirmacion: Palabra;
}
export interface ResultadoAlmacen { id: string; nombre: string; aplicado: boolean; detalle: string }
export type Aprobacion = { ok: true; fin: Promise<ResultadoAlmacen> } | { ok: false; status: number; error: string };

/** El revisor propone una vez al día: lo que pasa de dos días ya no describe el disco. */
export const CADUCA_MS = 48 * 3600_000;
const ORIGEN = "genesis-pantalla";
const archivo = (nombre: string) => path.join(homedir(), ".starseed", nombre);
const esObjeto = (v: unknown): v is Objeto => typeof v === "object" && v !== null && !Array.isArray(v);

let enMarcha: string | null = null, ultimo: ResultadoAlmacen | null = null;

/** Como `nombre_claro` del revisor: el último tramo; si es solo un número (2026/09), con los de encima. */
export function nombreClaro(ruta: string): string {
    const partes = ruta.replace(/\/+$/, "").split("/").filter(Boolean);
    const fijo = partes.findLastIndex((p) => !/^\d+$/.test(p));
    return partes.slice(Math.max(fijo === partes.length - 1 ? fijo : fijo - 1, 0)).join("/");
}

/** El texto del revisor hasta la primera ruta, más el aviso de lo que se quedó por parecer una clave. */
export function sinRutas(detalle: string): string {
    const resto = detalle.match(/\(se quedan[^)]*\)/)?.[0] ?? "";
    return `${detalle.split(/['"(]*~?\//)[0].replace(/(\sa)?[\s:]+$/, "")} ${resto}`.trim();
}

function ficha(c: unknown): FichaAlmacen | null {
    if (!esObjeto(c) || typeof c.id !== "string" || typeof c.ruta !== "string" || typeof c.accion !== "string") return null;
    const confirmacion = c.accion === "borrar" ? "BORRAR" : /^trasladar:(maggabox|usb)$/.test(c.accion) ? "TRASLADAR" : null;
    if (!confirmacion || !existsSync(c.ruta)) return null; // lo ya movido o borrado no se vuelve a ofrecer
    const destino = typeof c.destino === "string" && c.destino ? c.destino : c.accion.endsWith("usb") ? "USB" : "Maggabox";
    return {
        id: c.id, nombre: nombreClaro(c.ruta), gb: Number(c.gb) || 0, motivo: sinRutas(String(c.porque ?? "")),
        destino: confirmacion === "BORRAR" ? null : sinRutas(destino), confirmacion,
    };
}

/** La propuesta para la pantalla: sin rutas del disco. `vigente` es falso si falta o tiene más de dos días. */
export async function leerPropuesta(ahora = Date.now()) {
    const datos: unknown = await readFile(archivo("almacen-propuesta.json"), "utf8").then(JSON.parse).catch(() => null);
    const p = esObjeto(datos) ? datos : {};
    const generadoMs = (Number(p.generado_en) || 0) * 1000;
    const candidatos = (Array.isArray(p.candidatos) ? p.candidatos : []).map(ficha).filter((f): f is FichaAlmacen => f !== null);
    return {
        generadoEn: generadoMs ? new Date(generadoMs).toISOString() : null,
        vigente: generadoMs > 0 && ahora - generadoMs <= CADUCA_MS,
        libreGb: typeof p.libre_gb === "number" ? p.libre_gb : null, candidatos, enMarcha, ultimo,
    };
}

/** Cambia la lista de aprobadas respetando la forma del archivo (lista, `aprobadas` o `aprobaciones`) y lo escrito a mano. */
async function cambiarAprobadas(cambio: (lista: unknown[]) => unknown[]): Promise<void> {
    const ruta = archivo("almacen-aprobadas.json");
    const datos: unknown = existsSync(ruta) ? JSON.parse(await readFile(ruta, "utf8")) : []; // ilegible: lanza, no se pisa
    const lleno = (v: unknown) => Array.isArray(v) && v.length > 0;
    const clave = esObjeto(datos) && !lleno(datos.aprobadas) && lleno(datos.aprobaciones) ? "aprobaciones" : "aprobadas";
    const previa = esObjeto(datos) ? datos[clave] : datos;
    const lista = cambio(Array.isArray(previa) ? previa : []);
    await writeFile(`${ruta}.pantalla.tmp`, JSON.stringify(esObjeto(datos) ? { ...datos, [clave]: lista } : lista, null, 1), { mode: 0o600 });
    await rename(`${ruta}.pantalla.tmp`, ruta);
}

/** Corre el revisor en su propia sesión y sin tope: cortarlo (o reiniciar Genesis) a mitad dejaría una copia a medias. */
function ejecutar(id: string): Promise<{ aplicado: boolean; detalle: string }> {
    return new Promise((resolver) => {
        const guion = path.join(raizDelProyecto(), "scripts", "puente", "revisor_almacenamiento.py");
        const hijo = spawn("python3", [guion, "aplicar", id], { detached: true, stdio: ["ignore", "pipe", "ignore"] });
        let salida = "";
        hijo.stdout.on("data", (trozo: Buffer) => { salida += trozo.toString("utf8"); });
        hijo.on("error", () => resolver({ aplicado: false, detalle: "no se pudo arrancar el revisor de almacenamiento" }));
        hijo.on("close", () => {
            try {
                const r = JSON.parse(salida.trim().split("\n").pop() ?? "") as Objeto;
                resolver({ aplicado: r.aplicado === true, detalle: sinRutas(String(r.detalle ?? r.motivo ?? "")) });
            } catch {
                resolver({ aplicado: false, detalle: "el revisor de almacenamiento falló sin dar un resultado" });
            }
        });
    });
}

/** Valida contra la propuesta vigente, anota el sí, ejecuta y lo retira pase lo que pase. De una en una. */
export async function aprobar(id: string, confirmacion: unknown): Promise<Aprobacion> {
    const no = (status: number, error: string): Aprobacion => ({ ok: false, status, error });
    const propuesta = await leerPropuesta();
    if (!propuesta.vigente) return no(409, "No hay una propuesta reciente: espera a la próxima revisión del almacenamiento.");
    const f = propuesta.candidatos.find((c) => c.id === id);
    if (!f) return no(404, "Eso ya no está en la propuesta vigente.");
    if (confirmacion !== f.confirmacion) return no(400, `Para confirmar, escribe ${f.confirmacion}.`);
    if (enMarcha) return no(409, "Ya hay un traslado o una limpieza en marcha: espera a que termine.");
    enMarcha = id;
    const quitar = (lista: unknown[]) => lista.filter((a) => !esObjeto(a) || (a.id !== id && a.origen !== ORIGEN));
    try { // quitar también limpia los síes de pantalla que dejó un Genesis reiniciado a mitad
        await cambiarAprobadas((l) => [...quitar(l), { id, aprobado_por: "alex", en: Date.now() / 1000, origen: ORIGEN }]);
    } catch {
        enMarcha = null;
        return no(500, "No se pudo anotar la aprobación; no se ha movido ni borrado nada.");
    }
    return { ok: true, fin: ejecutar(id).then(async (r) => {
        const retirada = await cambiarAprobadas(quitar).then(() => "", () => " · no se pudo retirar la aprobación");
        enMarcha = null;
        return (ultimo = { id, nombre: f.nombre, aplicado: r.aplicado, detalle: r.detalle + retirada });
    }) };
}
