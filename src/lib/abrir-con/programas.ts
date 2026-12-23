// ════════════════════════════════════════════════════════════════════════════
// «Abrir con StarSeed OS» · programas de otros sistemas (ABR1223 ↔ CMP1223A)
// Une la ventana con src/lib/compat: qué se ofrece en este aparato y cómo se le entrega el archivo.
// ════════════════════════════════════════════════════════════════════════════

import { abrirConForma, clasePrograma, formasDeAbrir, sistemaDelAparato } from "@/lib/compat";
import type { FormaDeAbrir as FormaCompat, SistemaCompat } from "@/lib/compat";
import type { ArchivoParaForma, FormaDeAbrir, ResultadoForma } from "./formas";

/** Lo que se espera a la lista de neuronas: sin red, las formas de este aparato salen igual. */
const ESPERA_NEURONAS_MS = 2500;

const SISTEMAS: Record<string, SistemaCompat> = { android: "android", ios: "ios", ipados: "ios", macos: "macos", windows: "windows", linux: "linux" };

/** Las demás neuronas de la cuenta que están encendidas y cuyo sistema se conoce. */
async function neuronasEncendidas(): Promise<Array<{ id: string; nombre: string; sistema: SistemaCompat }>> {
    const { listNeurons } = await import("@/lib/neurons/neurons");
    return (await listNeurons({ fresco: false })).flatMap((n) => {
        const sistema = SISTEMAS[String(n.capabilities?.platform ?? "").toLowerCase()];
        return n.online && !n.isThisDevice && sistema ? [{ id: n.id, nombre: n.name, sistema }] : [];
    });
}

export async function formas(a: ArchivoParaForma): Promise<FormaDeAbrir[]> {
    if (!clasePrograma(a.nombre, a.mime)) return [];
    const neuronas = await Promise.race([
        neuronasEncendidas().catch(() => []),
        new Promise<never[]>((r) => setTimeout(() => r([]), ESPERA_NEURONAS_MS)),
    ]);
    const lista = await formasDeAbrir({ nombre: a.nombre, mime: a.mime, tamano: a.tamano, sistema: sistemaDelAparato(), capacidades: { neuronas } });
    return lista.map(({ capa: _capa, ...f }) => {
        const n = f.motor === "otra-neurona" ? neuronas.find((x) => f.titulo === `En ${x.nombre}`) : undefined;
        return n ? { ...f, lugar: { tipo: "neurona" as const, id: n.id, nombre: n.nombre } } : f;
    });
}

/**
 * El Linux integrado recibe los bytes (la ruta puede estar en una carpeta que la página no lee). Los motores de la app
 * reciben la ruta: el archivo no pasa por la memoria de la página. Un sistema entero nunca se lee aquí.
 */
export async function abrir(f: FormaDeAbrir, a: ArchivoParaForma): Promise<ResultadoForma> {
    const porRuta = f.motor !== "linux-integrado" && !!a.ruta;
    const blob = porRuta || !a.leer ? undefined : await a.leer();
    return abrirConForma(f as FormaCompat, { nombre: a.nombre, ruta: porRuta ? a.ruta : undefined, blob });
}
