/**
 * Partes de avance y libro de notas del canal de diseño (PAV1205 · 2026-12-05).
 * Módulo puro: sin `window`, sin red, sin disco. Las señales del navegador las pasa quien llama.
 * Contrato: archivos JSON con {proyecto, paso, parte, estado, que_es, contexto, proposito,
 * datos_tecnicos[], ubicaciones[], opciones[], notas[]}.
 */

export interface Opcion {
    id: string;
    nombre: string;
    que: string;
}

export interface Parte {
    proyecto: string;
    paso: string;
    parte?: string;
    estado?: string;
    que_es?: string;
    contexto?: string;
    proposito?: string;
    datos_tecnicos?: string[];
    ubicaciones?: { medio: string; enlace: string; que?: string }[];
    opciones?: Opcion[];
    notas?: string[];
}

export interface RegistroParte {
    t: string;
    proyecto: string;
    paso: string;
    parte?: string;
    estado?: string;
    texto: string;
}

export interface NotaRegistro {
    t: string;
    proyecto: string;
    paso: string;
    tipo: string;
    texto: string;
    autor?: string;
    opciones?: { id: string; nombre: string; que: string }[];
    eleccion?: string;
}

/**
 * Formatea un mensaje de parte para mostrar en el canal de diseño.
 */
export function textoParte(p: Parte): string {
    const pasoStr = p.paso ? ` · ${p.paso}` : "";
    const parteStr = p.parte ? ` · ${p.parte}` : "";
    const estadoMap: Record<string, string> = {
        aprobado: "✅ Aprobado y entregado",
        revision: "🟡 En revisión (aún no es material de producción)",
        proceso: "🛠 En proceso",
        elegir: "🔀 Opciones para elegir",
    };
    const estadoSig = estadoMap[p.estado || "proceso"] || (p.estado || "");
    const lineas: string[] = ["📦 " + p.proyecto + pasoStr + parteStr, estadoSig];

    const etiquetasClaves: [string, keyof Parte][] = [
        ["Qué es", "que_es"],
        ["Contexto", "contexto"],
        ["Para qué se usa", "proposito"],
    ];

    for (const [etiqueta, clave] of etiquetasClaves) {
        if (p[clave]) {
            lineas.push(etiqueta + ": " + p[clave]);
        }
    }

    if (p.datos_tecnicos) {
        lineas.push("Datos técnicos:");
        lineas.push(...p.datos_tecnicos.map((d) => "• " + d));
    }

    if (p.ubicaciones) {
        const bibliotecas: string[] = [];
        const drives: string[] = [];
        for (const u of p.ubicaciones) {
            if (u.medio.startsWith("biblioteca") || u.enlace.startsWith("/library?")) {
                bibliotecas.push(u.enlace);
            } else {
                drives.push(u.enlace);
            }
        }
        if (bibliotecas.length) {
            lineas.push("Dónde está: Biblioteca: " + bibliotecas.join(", "));
        }
        if (drives.length) {
            lineas.push("Dónde está: Drive: " + drives.join(", "));
        }
    }

    if (p.opciones) {
        lineas.push("Opciones:");
        lineas.push(...p.opciones.map((o) => "• " + o.id + ") " + o.nombre + " — " + o.que));
    }

    if (p.notas) {
        lineas.push("Notas de dirección:");
        lineas.push(...p.notas.map((x) => "• " + x));
    }

    lineas.push(
        "Para elegir, corregir o anotar, responde aquí: «" +
            p.proyecto.split(" ")[0] +
            " " +
            (p.paso || "").split(" ")[0] +
            " …».",
    );

    return lineas.join("\n");
}

/**
 * Detecta si un mensaje de texto contiene una elección de parte.
 * Patrón: "#proyecto #paso: elijo X" o "proyecto paso: elijo X"
 */
export function detectarEleccion(texto: string): { proyecto: string; paso: string; eleccion: string } | null {
    const textoLimpio = (texto || "").trim();
    if (!textoLimpio) return null;

    // Remover # inicial
    const sinHashInicial = textoLimpio.replace(/^#/, "");

    // Patrón: proyecto opcionalmente con #, paso opcionalmente con #, luego "elijo X"
    const patron = /^#?\w+(?:\s+#?\w+)*\s+#?(\d+):\s*elijo\s+(.+)$/i;
    const match = sinHashInicial.match(patron);
    if (!match) return null;

    const eleccion = match[2].trim();
    const paso = match[1];

    // Extraer proyecto: todo antes del paso
    const partesPrevias = sinHashInicial.split(/\s+#?\d+:/);
    const proyecto = partesPrevias[0] ? partesPrevias[0].replace(/^#/, "").trim() : "desconocido";

    return { proyecto, paso, eleccion };
}

/**
 * Crea un registro de parte listo para publicar en el libro de notas.
 */
export function crearRegistroParte(p: Parte, ahora?: Date): RegistroParte {
    const t = ahora ? ahora.toISOString() : new Date().toISOString();
    const pasoStr = p.paso || "";
    const parteStr = p.parte ? " · " + p.parte : "";
    const texto = p.proyecto + " " + pasoStr + parteStr;

    return {
        t,
        proyecto: p.proyecto,
        paso: p.paso || "",
        parte: p.parte,
        estado: p.estado,
        texto,
    };
}

/**
 * Valida que un opción tenga los campos obligatorios.
 */
export function esOpcionValida(o: unknown): o is Opcion {
    return (
        typeof o === "object" &&
        o !== null &&
        typeof (o as Opcion).id === "string" &&
        typeof (o as Opcion).nombre === "string" &&
        typeof (o as Opcion).que === "string"
    );
}

/**
 * Filtra un array para dejar solo las opciones válidas.
 */
export function filtrarOpciones(valores: unknown[]): Opcion[] {
    return valores.filter(esOpcionValida);
}

/**
 * Lee las notas del libro de notas del canal de diseño, filtradas por proyecto y paso.
 * Devuelve un array vacío en el cliente (sin acceso a disco); la lectura real se hace
 * vía API o en el servidor.
 */
export function notas(_proyecto?: string, _paso?: string, _n = 40): NotaRegistro[] {
    return [];
}