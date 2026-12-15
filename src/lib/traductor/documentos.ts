export type TraducirTexto = (textos: string[], de: string, a: string) => Promise<string[]>;

export type FormatoDoc = "txt" | "md" | "srt";

export function formatoDe(nombre: string): FormatoDoc | null {
    const ext = nombre.toLowerCase().split(".").pop();
    if (ext === "txt") return "txt";
    if (ext === "md" || ext === "markdown") return "md";
    if (ext === "srt") return "srt";
    return null;
}

function detectarSaltoLinea(contenido: string): "\n" | "\r\n" {
    return contenido.includes("\r\n") ? "\r\n" : "\n";
}

async function traducirEnLotes(
    segmentos: string[],
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<string[]> {
    const resultados: string[] = [];
    for (let i = 0; i < segmentos.length; i += lote) {
        const loteActual = segmentos.slice(i, i + lote);
        const traducidos = await traducir(loteActual, de, a);
        if (traducidos.length !== loteActual.length) {
            throw new Error("La traducción devolvió un número distinto de segmentos");
        }
        resultados.push(...traducidos);
    }
    return resultados;
}

export async function traducirDocumento(
    contenido: string,
    formato: FormatoDoc,
    de: string,
    a: string,
    traducir: TraducirTexto,
    opciones?: { lote?: number }
): Promise<{ contenido: string; segmentos: number }> {
    const salto = detectarSaltoLinea(contenido);
    const lote = opciones?.lote ?? 20;

    if (formato === "txt") {
        return traducirTxt(contenido, salto, de, a, traducir, lote);
    }
    if (formato === "md") {
        return traducirMd(contenido, salto, de, a, traducir, lote);
    }
    return traducirSrt(contenido, salto, de, a, traducir, lote);
}

function dividirParrafos(contenido: string, salto: string): { parrafos: string[]; separadores: string[] } {
    const regex = new RegExp(`(${salto}${salto})`);
    const partes = contenido.split(regex);
    const parrafos: string[] = [];
    const separadores: string[] = [];

    for (let i = 0; i < partes.length; i++) {
        if (i % 2 === 0) {
            parrafos.push(partes[i]);
        } else {
            separadores.push(partes[i]);
        }
    }

    return { parrafos, separadores };
}

async function traducirTxt(
    contenido: string,
    salto: string,
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const { parrafos, separadores } = dividirParrafos(contenido, salto);
    const traducidos = await traducirEnLotes(parrafos, de, a, traducir, lote);

    let resultado = "";
    for (let i = 0; i < traducidos.length; i++) {
        resultado += traducidos[i];
        if (i < separadores.length) {
            resultado += separadores[i];
        }
    }

    return { contenido: resultado, segmentos: parrafos.length };
}

const MARCADES_INICIO_LINEA = /^(#{1,6}\s|[-*+]\s|>\s|\d+\.\s)/;

function esMarcadorMd(linea: string): boolean {
    return MARCADES_INICIO_LINEA.test(linea);
}

function extraerMarcador(linea: string): { marcador: string; resto: string } {
    const match = linea.match(MARCADES_INICIO_LINEA);
    if (!match) return { marcador: "", resto: linea };
    return { marcador: match[0], resto: linea.slice(match[0].length) };
}

const URL_REGEX = /https?:\/\/[^\s)]+/g;
const ENLACE_REGEX = /\[([^\]]+)\]\(([^)]+)\)/g;
const CODIGO_INLINE_REGEX = /`([^`]+)`/g;
const IMAGEN_SOLA_REGEX = /^!\[[^\]]*\]\([^)]+\)$/;

interface MetadatoMd {
    tipo: "traducir" | "codigo" | "imagen";
    indice?: number;
    lineaOriginal?: string;
    marcador?: string;
    urls?: string[];
    enlaces?: Array<{ texto: string; url: string }>;
    codigoInline?: string[];
}

async function traducirMd(
    contenido: string,
    salto: string,
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const lineas = contenido.split(salto);
    const segmentos: string[] = [];
    const metadatos: MetadatoMd[] = [];

    let enBloqueCodigo = false;
    let bufferBloqueCodigo = "";

    for (let i = 0; i < lineas.length; i++) {
        const linea = lineas[i];

        if (linea.startsWith("```")) {
            if (!enBloqueCodigo) {
                enBloqueCodigo = true;
                bufferBloqueCodigo = linea + salto;
                metadatos.push({ tipo: "codigo", lineaOriginal: linea + salto });
            } else {
                bufferBloqueCodigo += linea + salto;
                enBloqueCodigo = false;
                metadatos[metadatos.length - 1] = {
                    tipo: "codigo",
                    lineaOriginal: bufferBloqueCodigo,
                };
                bufferBloqueCodigo = "";
            }
            continue;
        }

        if (enBloqueCodigo) {
            bufferBloqueCodigo += linea + salto;
            continue;
        }

        if (IMAGEN_SOLA_REGEX.test(linea.trim())) {
            metadatos.push({ tipo: "imagen", lineaOriginal: linea });
            continue;
        }

        let lineaProcesada = linea;
        const urls: string[] = [];
        const enlaces: Array<{ texto: string; url: string }> = [];
        const codigoInline: string[] = [];

        lineaProcesada = lineaProcesada.replace(ENLACE_REGEX, (match, texto, url) => {
            enlaces.push({ texto, url });
            return `__ENLACE_${enlaces.length - 1}__`;
        });

        lineaProcesada = lineaProcesada.replace(URL_REGEX, (match) => {
            urls.push(match);
            return `__URL_${urls.length - 1}__`;
        });

        lineaProcesada = lineaProcesada.replace(CODIGO_INLINE_REGEX, (match, codigo) => {
            codigoInline.push(codigo);
            return `__CODE_${codigoInline.length - 1}__`;
        });

        if (esMarcadorMd(lineaProcesada)) {
            const { marcador, resto } = extraerMarcador(lineaProcesada);
            if (resto.trim()) {
                const idx = segmentos.length;
                segmentos.push(resto);
                metadatos.push({
                    tipo: "traducir",
                    indice: idx,
                    lineaOriginal: linea,
                    marcador,
                    urls,
                    enlaces,
                    codigoInline,
                });
            } else {
                metadatos.push({
                    tipo: "traducir",
                    indice: -1,
                    lineaOriginal: linea,
                    marcador,
                    urls,
                    enlaces,
                    codigoInline,
                });
            }
        } else if (lineaProcesada.trim()) {
            const idx = segmentos.length;
            segmentos.push(lineaProcesada);
            metadatos.push({
                tipo: "traducir",
                indice: idx,
                lineaOriginal: linea,
                marcador: "",
                urls,
                enlaces,
                codigoInline,
            });
        } else {
            metadatos.push({
                tipo: "traducir",
                indice: -1,
                lineaOriginal: linea,
                marcador: "",
                urls,
                enlaces,
                codigoInline,
            });
        }
    }

    const traducidos = await traducirEnLotes(segmentos, de, a, traducir, lote);

    let resultado = "";
    let idxTraducido = 0;

    for (let m = 0; m < metadatos.length; m++) {
        const meta = metadatos[m];
        if (meta.tipo === "codigo" && meta.lineaOriginal) {
            resultado += meta.lineaOriginal;
        } else if (meta.tipo === "imagen" && meta.lineaOriginal) {
            resultado += meta.lineaOriginal;
        } else if (meta.tipo === "traducir") {
            if (meta.indice === -1) {
                resultado += meta.lineaOriginal || "";
            } else {
                let lineaTraducida = traducidos[idxTraducido++];
                lineaTraducida = lineaTraducida
                    .replace(/__URL_(\d+)__/g, (_, n) => meta.urls?.[parseInt(n, 10)] ?? "")
                    .replace(/__ENLACE_(\d+)__/g, (_, n) => {
                        const e = meta.enlaces?.[parseInt(n, 10)];
                        return e ? `[${e.texto}](${e.url})` : "";
                    })
                    .replace(/__CODE_(\d+)__/g, (_, n) => `\`${meta.codigoInline?.[parseInt(n, 10)]}\``);
                resultado += (meta.marcador ?? "") + lineaTraducida;
            }
        }
        if (m !== metadatos.length - 1) {
            resultado += salto;
        }
    }

    return { contenido: resultado, segmentos: segmentos.length };
}

function parsearSrt(contenido: string, salto: string): Array<{ numero: string; tiempo: string; texto: string[] }> {
    const bloques: Array<{ numero: string; tiempo: string; texto: string[] }> = [];
    const lineas = contenido.split(salto);
    let i = 0;

    while (i < lineas.length) {
        const linea = lineas[i].trim();
        if (!linea) {
            i++;
            continue;
        }

        const numero = linea;
        i++;
        if (i >= lineas.length) break;

        const tiempo = lineas[i].trim();
        i++;

        const texto: string[] = [];
        while (i < lineas.length && lineas[i].trim() !== "") {
            texto.push(lineas[i]);
            i++;
        }

        bloques.push({ numero, tiempo, texto });
        i++;
    }

    return bloques;
}

async function traducirSrt(
    contenido: string,
    salto: string,
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const bloques = parsearSrt(contenido, salto);
    const segmentos: string[] = [];
    const metadatos: Array<{ tipo: "numero" | "tiempo" | "texto"; indiceBloque: number; indiceLinea?: number }> = [];

    for (let i = 0; i < bloques.length; i++) {
        const bloque = bloques[i];
        metadatos.push({ tipo: "numero", indiceBloque: i });
        metadatos.push({ tipo: "tiempo", indiceBloque: i });

        for (let j = 0; j < bloque.texto.length; j++) {
            segmentos.push(bloque.texto[j]);
            metadatos.push({ tipo: "texto", indiceBloque: i, indiceLinea: j });
        }
    }

    const traducidos = await traducirEnLotes(segmentos, de, a, traducir, lote);

    let resultado = "";
    let idxTraducido = 0;

    for (let i = 0; i < bloques.length; i++) {
        const bloque = bloques[i];

        resultado += bloque.numero + salto;
        resultado += bloque.tiempo + salto;

        for (let j = 0; j < bloque.texto.length; j++) {
            resultado += traducidos[idxTraducido++] + salto;
        }

        if (i < bloques.length - 1) {
            resultado += salto;
        }
    }

    return { contenido: resultado, segmentos: segmentos.length };
}