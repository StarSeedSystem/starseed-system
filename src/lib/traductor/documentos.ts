/**
 * Traductor de documentos — módulo PURO
 * Convierte .txt/.md/.srt conservando el formato.
 * La traducción se INYECTA (no hay red, ni disco, ni procesos).
 */

export type TraducirTexto = (textos: string[], de: string, a: string) => Promise<string[]>;

export type FormatoDoc = "txt" | "md" | "srt";

export function formatoDe(nombre: string): FormatoDoc | null {
    const ext = nombre.toLowerCase().split(".").pop();
    if (ext === "txt") return "txt";
    if (ext === "md") return "md";
    if (ext === "srt") return "srt";
    return null;
}

function detectarFinDeLinea(texto: string): "\n" | "\r\n" {
    return texto.includes("\r\n") ? "\r\n" : "\n";
}

function dividirPorFinDeLinea(texto: string, finDeLinea: "\n" | "\r\n"): string[] {
    return texto.split(finDeLinea);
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
        const loteSegmentos = segmentos.slice(i, i + lote);
        const traducidos = await traducir(loteSegmentos, de, a);
        if (traducidos.length !== loteSegmentos.length) {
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
    const lote = opciones?.lote ?? 20;
    const finDeLinea = detectarFinDeLinea(contenido);

    if (formato === "txt") {
        return traducirTxt(contenido, finDeLinea, de, a, traducir, lote);
    }
    if (formato === "md") {
        return traducirMd(contenido, finDeLinea, de, a, traducir, lote);
    }
    return traducirSrt(contenido, finDeLinea, de, a, traducir, lote);
}

async function traducirTxt(
    contenido: string,
    finDeLinea: "\n" | "\r\n",
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const lineas = dividirPorFinDeLinea(contenido, finDeLinea);
    const bloques: { texto: string; separador: string }[] = [];
    let actual = "";
    let i = 0;

    while (i < lineas.length) {
        const linea = lineas[i];
        const esUltima = i === lineas.length - 1;

        if (linea === "") {
            if (actual !== "") {
                let separador = finDeLinea + finDeLinea;
                let j = i + 1;
                while (j < lineas.length && lineas[j] === "") {
                    separador += finDeLinea;
                    j++;
                }
                if (j === lineas.length) {
                    separador = separador.slice(0, -finDeLinea.length);
                }
                bloques.push({ texto: actual, separador });
                actual = "";
                i = j;
                continue;
            } else {
                let separador = finDeLinea;
                let j = i + 1;
                while (j < lineas.length && lineas[j] === "") {
                    separador += finDeLinea;
                    j++;
                }
                if (j === lineas.length) {
                    if (bloques.length > 0) {
                        bloques[bloques.length - 1].separador += separador;
                    } else {
                        bloques.push({ texto: "", separador: separador.slice(0, -finDeLinea.length) });
                    }
                } else {
                    bloques.push({ texto: "", separador });
                }
                i = j;
                continue;
            }
        } else {
            actual += (actual ? finDeLinea : "") + linea;
            if (esUltima) {
                bloques.push({ texto: actual, separador: "" });
            }
            i++;
        }
    }

    if (actual !== "" && bloques.length === 0) {
        bloques.push({ texto: actual, separador: "" });
    }

    const segmentos = bloques.filter((b) => b.texto !== "").map((b) => b.texto);
    const traducidos = await traducirEnLotes(segmentos, de, a, traducir, lote);

    let idx = 0;
    const resultado = bloques.map((b) => {
        if (b.texto === "") return b.separador;
        return traducidos[idx++] + b.separador;
    });

    return { contenido: resultado.join(""), segmentos: traducidos.length };
}

function esSoloImagenMd(linea: string): boolean {
    return /^\s*!\[.*\]\(.*\)\s*$/.test(linea);
}

function extraerPrefijoMarcadorMd(linea: string): { prefijo: string; resto: string } | null {
    const match = linea.match(/^(\s*(?:[#>*+-]|\d+\.)\s+)(.*)$/);
    if (!match) return null;
    return { prefijo: match[1], resto: match[2] };
}

function extraerEnlacesMd(texto: string): { inicio: number; fin: number; antes: string; textoVisible: string; url: string; despues: string }[] {
    const enlaces: { inicio: number; fin: number; antes: string; textoVisible: string; url: string; despues: string }[] = [];
    const regex = /(\s*)\[([^\]]+)\]\(([^)]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(texto)) !== null) {
        enlaces.push({
            inicio: match.index,
            fin: match.index + match[0].length,
            antes: match[1],
            textoVisible: match[2],
            url: match[3],
            despues: texto.slice(match.index + match[0].length)
        });
    }
    return enlaces;
}

interface SegmentoMd {
    placeholder: string;
    textoOriginal: string;
    marcadores: { token: string; original: string }[];
}

function protegerCodigoInlineYUrls(texto: string): { protegido: string; marcadores: { token: string; original: string }[] } {
    const marcadores: { token: string; original: string }[] = [];
    let protegido = texto;

    const regexInline = /`([^`]+)`/g;
    let match: RegExpExecArray | null;
    const inlineMatches: RegExpExecArray[] = [];
    while ((match = regexInline.exec(texto)) !== null) {
        inlineMatches.push(match);
    }
    for (const m of inlineMatches.reverse()) {
        const token = `__CODE_${marcadores.length}__`;
        marcadores.push({ token, original: m[0] });
        protegido = protegido.slice(0, m.index) + token + protegido.slice(m.index + m[0].length);
    }

    const regexUrl = /https?:\/\/[^\s)]+/g;
    const urlMatches: RegExpExecArray[] = [];
    while ((match = regexUrl.exec(texto)) !== null) {
        urlMatches.push(match);
    }
    for (const m of urlMatches.reverse()) {
        const token = `__URL_${marcadores.length}__`;
        marcadores.push({ token, original: m[0] });
        protegido = protegido.slice(0, m.index) + token + protegido.slice(m.index + m[0].length);
    }

    return { protegido, marcadores };
}

function restaurarMarcadores(texto: string, marcadores: { token: string; original: string }[]): string {
    let restaurado = texto;
    for (const m of marcadores) {
        restaurado = restaurado.replace(m.token, m.original);
    }
    return restaurado;
}

async function traducirMd(
    contenido: string,
    finDeLinea: "\n" | "\r\n",
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const lineas = dividirPorFinDeLinea(contenido, finDeLinea);
    const segmentos: SegmentoMd[] = [];
    const lineasProcesadas: string[] = [];
    let enBloqueCodigo = false;

    for (let i = 0; i < lineas.length; i++) {
        const linea = lineas[i];
        const fin = i === lineas.length - 1 ? "" : finDeLinea;

        if (!enBloqueCodigo && /^```/.test(linea)) {
            enBloqueCodigo = true;
            lineasProcesadas.push(linea + fin);
            continue;
        }

        if (enBloqueCodigo) {
            lineasProcesadas.push(linea + fin);
            if (/^```/.test(linea)) {
                enBloqueCodigo = false;
            }
            continue;
        }

        if (esSoloImagenMd(linea)) {
            lineasProcesadas.push(linea + fin);
            continue;
        }

        const enlaces = extraerEnlacesMd(linea);
        if (enlaces.length > 0) {
            let lineaProcesada = linea;
            let offset = 0;
            for (const enlace of enlaces) {
                const { protegido, marcadores } = protegerCodigoInlineYUrls(enlace.textoVisible);
                const placeholder = `__TRAD_${segmentos.length}__`;
                segmentos.push({ placeholder, textoOriginal: protegido, marcadores });
                const inicio = enlace.inicio + offset;
                lineaProcesada = lineaProcesada.slice(0, inicio + enlace.antes.length) + placeholder + lineaProcesada.slice(inicio + enlace.antes.length + enlace.textoVisible.length);
                offset += placeholder.length - enlace.textoVisible.length;
            }
            lineasProcesadas.push(lineaProcesada + fin);
            continue;
        }

        const marcadorMatch = extraerPrefijoMarcadorMd(linea);
        if (marcadorMatch) {
            const { protegido, marcadores } = protegerCodigoInlineYUrls(marcadorMatch.resto);
            if (protegido.trim()) {
                const placeholder = `__TRAD_${segmentos.length}__`;
                segmentos.push({ placeholder, textoOriginal: protegido, marcadores });
                lineasProcesadas.push(`${marcadorMatch.prefijo}${placeholder}${fin}`);
            } else {
                lineasProcesadas.push(`${marcadorMatch.prefijo}${fin}`);
            }
            continue;
        }

        const { protegido, marcadores } = protegerCodigoInlineYUrls(linea);
        if (protegido.trim()) {
            const placeholder = `__TRAD_${segmentos.length}__`;
            segmentos.push({ placeholder, textoOriginal: protegido, marcadores });
            lineasProcesadas.push(`${placeholder}${fin}`);
        } else {
            lineasProcesadas.push(fin);
        }
    }

    const textos = segmentos.map((s) => s.textoOriginal);
    const traducidos = await traducirEnLotes(textos, de, a, traducir, lote);

    const resultado = lineasProcesadas.map((l) =>
        l.replace(/__TRAD_(\d+)__/g, (_, num) => {
            const idx = parseInt(num, 10);
            const traducido = traducidos[idx];
            return restaurarMarcadores(traducido, segmentos[idx].marcadores);
        })
    );

    return { contenido: resultado.join(""), segmentos: traducidos.length };
}

function esLineaTiempoSrt(linea: string): boolean {
    return /^\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}$/.test(linea.trim());
}

function esNumeroBloqueSrt(linea: string): boolean {
    return /^\d+$/.test(linea.trim());
}

interface BloqueSrt {
    numero: string;
    tiempo: string;
    lineasTexto: string[];
    finDeLinea: string;
}

async function traducirSrt(
    contenido: string,
    finDeLinea: "\n" | "\r\n",
    de: string,
    a: string,
    traducir: TraducirTexto,
    lote: number
): Promise<{ contenido: string; segmentos: number }> {
    if (!contenido) return { contenido: "", segmentos: 0 };

    const lineas = dividirPorFinDeLinea(contenido, finDeLinea);
    const bloques: BloqueSrt[] = [];
    let bloqueActual: BloqueSrt | null = null;

    for (let i = 0; i < lineas.length; i++) {
        const linea = lineas[i];
        const esUltima = i === lineas.length - 1;
        const fin = esUltima ? "" : finDeLinea;

        if (esNumeroBloqueSrt(linea)) {
            if (bloqueActual) bloques.push(bloqueActual);
            bloqueActual = { numero: linea.trim(), tiempo: "", lineasTexto: [], finDeLinea: fin };
        } else if (esLineaTiempoSrt(linea)) {
            if (bloqueActual) bloqueActual.tiempo = linea.trim() + fin;
        } else if (linea === "") {
            if (bloqueActual) {
                bloques.push(bloqueActual);
                bloqueActual = null;
            }
            bloques.push({ numero: "", tiempo: "", lineasTexto: [""], finDeLinea: fin });
        } else {
            if (bloqueActual) {
                bloqueActual.lineasTexto.push(linea);
            } else {
                bloques.push({ numero: "", tiempo: "", lineasTexto: [linea], finDeLinea: fin });
            }
        }
    }
    if (bloqueActual) bloques.push(bloqueActual);

    const segmentos: string[] = [];
    const bloqueInfo: { indiceSegmento: number; numLineas: number }[] = [];

    for (const bloque of bloques) {
        if (bloque.numero && bloque.tiempo && bloque.lineasTexto.length > 0) {
            bloqueInfo.push({ indiceSegmento: segmentos.length, numLineas: bloque.lineasTexto.length });
            segmentos.push(...bloque.lineasTexto);
        }
    }

    const traducidos = await traducirEnLotes(segmentos, de, a, traducir, lote);

    let idxTrad = 0;
    const resultado: string[] = [];
    for (let bi = 0; bi < bloques.length; bi++) {
        const bloque = bloques[bi];
        const esBloqueConTiempo = bloque.numero && bloque.tiempo;

        if (bloque.numero) {
            resultado.push(bloque.numero + bloque.finDeLinea);
        }
        if (bloque.tiempo) {
            resultado.push(bloque.tiempo);
        }
        if (esBloqueConTiempo) {
            const numLineas = bloque.lineasTexto.length;
            for (let i = 0; i < numLineas; i++) {
                resultado.push(traducidos[idxTrad++] + (i === numLineas - 1 ? bloque.finDeLinea : bloque.finDeLinea));
            }
        } else if (bloque.lineasTexto.length === 1 && bloque.lineasTexto[0] === "") {
            resultado.push(bloque.finDeLinea);
        } else {
            for (let i = 0; i < bloque.lineasTexto.length; i++) {
                resultado.push(traducidos[idxTrad++] + (i === bloque.lineasTexto.length - 1 ? bloque.finDeLinea : bloque.finDeLinea));
            }
        }
    }

    return { contenido: resultado.join(""), segmentos: traducidos.length };
}