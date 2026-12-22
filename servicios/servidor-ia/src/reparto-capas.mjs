/**
 * Reparto de las capas de UN modelo entre nodos propios (RPC de llama.cpp). Funciones puras.
 * Contrato: architecture/reparto-modelos-malla-1222.md §4.
 */

/** Los mismos márgenes que `src/lib/recursos-ia/reparto.ts`: aire para el sistema, caché y contexto. */
const FACTOR_CARGA = 1.1;
const EXTRA_GB = 0.4;
export const memoriaPrestable = (libreGb) => Math.max(0, libreGb * 0.9 - 0.3);

/** Capas del modelo leyendo la cabecera de un GGUF (basta el principio del archivo); null si no se encuentra. */
export function capasDeGguf(buf) {
    if (buf.length < 24 || buf.toString("latin1", 0, 4) !== "GGUF") return null;
    const FIJOS = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
    let p = 8 + 8; // magia, versión y número de tensores
    const n64 = () => { const v = Number(buf.readBigUInt64LE(p)); p += 8; return v; };
    const texto = () => { const n = n64(); p += n; return buf.toString("utf8", p - n, p); };
    const saltar = (tipo) => {
        if (tipo === 8) return void texto();
        if (tipo === 9) {
            const de = buf.readUInt32LE(p);
            p += 4;
            const n = n64();
            if (FIJOS[de]) p += n * FIJOS[de];
            else for (let i = 0; i < n; i++) saltar(de);
            return;
        }
        if (!FIJOS[tipo]) throw new RangeError("tipo desconocido");
        p += FIJOS[tipo];
    };
    try {
        for (let quedan = n64(); quedan > 0; quedan--) {
            const clave = texto();
            const tipo = buf.readUInt32LE(p);
            p += 4;
            if (clave.endsWith(".block_count") && (tipo === 4 || tipo === 5)) return buf.readUInt32LE(p);
            saltar(tipo);
        }
    } catch {
        // La cabecera no cabía en el trozo leído, o el archivo está cortado.
    }
    return null;
}

/**
 * Cuántas capas procesa cada nodo. El principal se queda todas las que pueda y solo entran los
 * ayudantes que hacen falta, primero los de más memoria: cada nodo de más añade una espera por palabra.
 * `ayudantes`: [{ id, libreGb }]. Devuelve `{ error }` si ni juntos caben.
 */
export function repartirCapas({ capas, modeloGb, principalLibreGb, ayudantes }) {
    const total = capas + 1; // la salida cuenta como una capa más
    const porCapa = (modeloGb * FACTOR_CARGA) / total;
    const caben = (libreGb) => Math.max(0, Math.floor((memoriaPrestable(libreGb) - EXTRA_GB) / porCapa));
    const propias = Math.min(total, caben(principalLibreGb));
    let faltan = total - propias;
    const partes = [];
    for (const a of [...ayudantes].sort((x, y) => y.libreGb - x.libreGb || x.id.localeCompare(y.id))) {
        if (faltan <= 0) break;
        const suyas = Math.min(faltan, caben(a.libreGb));
        if (suyas < 1) continue;
        partes.push({ id: a.id, capas: suyas });
        faltan -= suyas;
    }
    if (faltan > 0) return { error: `faltan ${(faltan * porCapa).toFixed(1)} GB de memoria entre todos los nodos` };
    return { propias, partes };
}

/**
 * Argumentos de `llama-server`. `puertos` son los extremos locales de cada túnel: el RPC no tiene
 * contraseña, así que nunca se abre a la red.
 *
 * Sin GPU en el principal, sus capas son las que NO se descargan: `--tensor-split` solo nombra a los
 * ayudantes. Con GPU, la suya va detrás de las remotas y también entra en el reparto.
 */
export function argumentos({ archivo, reparto, puertos, principalConGpu = false, puerto = 8796, contexto = 4096 }) {
    const { propias, partes } = reparto;
    const args = ["--model", archivo, "--host", "127.0.0.1", "--port", String(puerto), "--ctx-size", String(contexto), "--fit", "off", "--cors-origins", "localhost"];
    if (!partes.length) return [...args, "--gpu-layers", principalConGpu ? "all" : "0"];
    const cuentas = partes.map((p) => p.capas);
    if (principalConGpu) cuentas.push(propias);
    return [
        ...args,
        "--rpc", partes.map((p) => `127.0.0.1:${puertos[p.id]}`).join(","),
        "--gpu-layers", String(cuentas.reduce((s, n) => s + n, 0)),
        "--tensor-split", cuentas.join(","),
    ];
}
