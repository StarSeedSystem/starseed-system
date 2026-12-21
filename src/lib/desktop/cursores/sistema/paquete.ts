// ════════════════════════════════════════════════════════════════
// StarSeed OS — Paquete del cursor StarSeed para todo el sistema (CUR1221D)
// ----------------------------------------------------------------
// Arma un ZIP listo para instalar en Windows (esquema .inf), macOS
// (capa de Mousecape) o Linux (tema Xcursor con su instalador). Es
// opcional: dentro de StarSeed el cursor vivo sigue siendo el de siempre.
// El dibujo a píxeles se pide a un rasterizador (el del navegador en la app).
// ════════════════════════════════════════════════════════════════

import { anchoDeAlto } from "@/lib/desktop/cursor-starseed";
import { codificarPng } from "@/lib/desktop/cursores/png";
import { CUADROS_PAPEL, MS_POR_CUADRO, NOMBRE_PAPEL, PAPELES, esAnimado, puntaDe, svgEscena, type PapelCursor } from "./escenas";
import {
    apilarCuadros, escribirAni, escribirCape, escribirCur, escribirXcursor, escribirZip,
    type ArchivoZip, type CursorCape, type ImagenCursor,
} from "./escritores";

export type SistemaOperativo = "windows" | "macos" | "linux";

/** Pinta un SVG de `ancho × alto` en la esquina de un lienzo `lado × lado` y devuelve RGBA. */
export type Rasterizador = (svg: string, ancho: number, alto: number, lado: number) => Promise<Uint8Array>;

export const NOMBRE_TEMA = "StarSeed";

const LADOS_CUR = [32, 48, 64, 96, 128];
const LADOS_ANI = [32, 48, 64];
const LADOS_X = [24, 32, 48, 64];
const PUNTOS_MAC = 32;

async function imagen(papel: PapelCursor, cuadro: number, lado: number, rasterizar: Rasterizador): Promise<ImagenCursor> {
    const rgba = await rasterizar(svgEscena(papel, cuadro, lado), anchoDeAlto(lado), lado, lado);
    if (rgba.length !== lado * lado * 4) throw new Error(`El rasterizador devolvió ${rgba.length} bytes para ${lado}×${lado}`);
    const p = puntaDe(papel, lado);
    return { lado, rgba, png: codificarPng(lado, lado, rgba), hx: p.x, hy: p.y };
}

/* ─────────────────────────── Windows ─────────────────────────── */

/** Archivo de cada papel en Windows. */
export const ARCHIVO_WINDOWS: Record<PapelCursor, string> = {
    normal: "normal.cur", ayuda: "ayuda.cur", trabajando: "trabajando.ani", espera: "espera.ani",
    precision: "precision.cur", texto: "texto.cur", no: "no.cur", enlace: "enlace.cur",
};

/** Orden de un esquema de Windows; `null` deja el cursor del sistema. */
export const ORDEN_ESQUEMA_WINDOWS: readonly [string, PapelCursor | null][] = [
    ["Arrow", "normal"], ["Help", "ayuda"], ["AppStarting", "trabajando"], ["Wait", "espera"],
    ["Crosshair", "precision"], ["IBeam", "texto"], ["NWPen", "precision"], ["No", "no"],
    ["SizeNS", null], ["SizeWE", null], ["SizeNWSE", null], ["SizeNESW", null], ["SizeAll", null],
    ["UpArrow", null], ["Hand", "enlace"],
];

export function infWindows(): string {
    const ruta = (p: PapelCursor | null) => (p ? `%10%\\%CUR_DIR%\\${ARCHIVO_WINDOWS[p]}` : "");
    const lineas = [
        "; StarSeed OS — esquema de cursores «El ojo que señala».",
        "; Instalar: clic derecho en este archivo › Instalar (o «Mostrar más opciones» › Instalar).",
        "; Después: Configuración › Bluetooth y dispositivos › Mouse › Configuración adicional del mouse › Punteros › Esquema «StarSeed».",
        "",
        "[Version]",
        'signature="$CHICAGO$"',
        "",
        "[DefaultInstall]",
        "CopyFiles = Scheme.Cur",
        "AddReg    = Scheme.Reg, Wreg",
        "",
        "[DestinationDirs]",
        'Scheme.Cur = 10,"%CUR_DIR%"',
        "",
        "[Scheme.Reg]",
        `HKCU,"Control Panel\\Cursors\\Schemes","%SCHEME_NAME%",,"${ORDEN_ESQUEMA_WINDOWS.map(([, p]) => ruta(p)).join(",")}"`,
        "",
        "[Wreg]",
        'HKCU,"Control Panel\\Cursors",,0x00020000,"%SCHEME_NAME%"',
        ...ORDEN_ESQUEMA_WINDOWS.filter(([, p]) => p).map(([clave, p]) => `HKCU,"Control Panel\\Cursors",${clave},0x00020000,"${ruta(p)}"`),
        "",
        "[Scheme.Cur]",
        ...PAPELES.map((p) => ARCHIVO_WINDOWS[p]),
        "",
        "[Strings]",
        'CUR_DIR     = "Cursors\\StarSeed"',
        `SCHEME_NAME = "${NOMBRE_TEMA}"`,
        "",
    ];
    return lineas.join("\r\n");
}

async function archivosWindows(rasterizar: Rasterizador): Promise<ArchivoZip[]> {
    const salida: ArchivoZip[] = [];
    for (const papel of PAPELES) {
        let datos: Uint8Array;
        if (esAnimado(papel)) {
            const cuadros: Uint8Array[] = [];
            for (let c = 0; c < CUADROS_PAPEL[papel]; c++) {
                const imgs: ImagenCursor[] = [];
                for (const lado of LADOS_ANI) imgs.push(await imagen(papel, c, lado, rasterizar));
                cuadros.push(escribirCur(imgs));
            }
            datos = escribirAni(cuadros, (MS_POR_CUADRO * 60) / 1000);
        } else {
            const imgs: ImagenCursor[] = [];
            for (const lado of LADOS_CUR) imgs.push(await imagen(papel, 0, lado, rasterizar));
            datos = escribirCur(imgs);
        }
        salida.push({ ruta: `${NOMBRE_TEMA}/${ARCHIVO_WINDOWS[papel]}`, datos });
    }
    salida.push({ ruta: `${NOMBRE_TEMA}/instalar.inf`, datos: infWindows() });
    salida.push({ ruta: `${NOMBRE_TEMA}/LEEME.txt`, datos: leeme("windows") });
    return salida;
}

/* ─────────────────────────── Linux ─────────────────────────── */

/** Nombres Xcursor de cada papel: el primero es el archivo; el resto, enlaces. */
export const NOMBRES_X: Record<PapelCursor, string[]> = {
    normal: ["default", "left_ptr", "arrow", "top_left_arrow"],
    ayuda: ["help", "question_arrow", "whats_this", "left_ptr_help"],
    trabajando: ["progress", "left_ptr_watch", "half-busy"],
    espera: ["wait", "watch"],
    precision: ["crosshair", "cross", "tcross", "pencil", "draft"],
    texto: ["text", "xterm", "ibeam"],
    no: ["not-allowed", "crossed_circle", "forbidden", "no-drop", "circle"],
    enlace: ["pointer", "hand1", "hand2", "pointing_hand"],
};

export function instaladorLinux(): string {
    const enlaces = PAPELES.flatMap((p) => NOMBRES_X[p].slice(1).map((n) => `ln -sf ${NOMBRES_X[p][0]} ${n}`));
    return [
        "#!/bin/sh",
        "# StarSeed OS — instala el tema de cursor «StarSeed» para tu usuario.",
        "# Uso: sh instalar.sh   (no necesita permisos de administrador)",
        "set -e",
        'ORIGEN="$(cd "$(dirname "$0")" && pwd)"',
        'DESTINO="${XDG_DATA_HOME:-$HOME/.local/share}/icons/StarSeed"',
        'mkdir -p "$DESTINO/cursors"',
        'cp "$ORIGEN/index.theme" "$DESTINO/"',
        'cp "$ORIGEN"/cursors/* "$DESTINO/cursors/"',
        'cd "$DESTINO/cursors"',
        ...enlaces,
        "if command -v gsettings >/dev/null 2>&1; then gsettings set org.gnome.desktop.interface cursor-theme StarSeed || true; fi",
        "if command -v plasma-apply-cursortheme >/dev/null 2>&1; then plasma-apply-cursortheme StarSeed || true; fi",
        'echo "Listo: tema de cursor StarSeed instalado en $DESTINO."',
        'echo "Si no cambia solo, elígelo en Configuración › Apariencia › Cursor, o cierra e inicia sesión."',
        "",
    ].join("\n");
}

async function archivosLinux(rasterizar: Rasterizador): Promise<ArchivoZip[]> {
    const salida: ArchivoZip[] = [];
    for (const papel of PAPELES) {
        const cuadros: { imagen: ImagenCursor; msRetraso: number }[] = [];
        for (const lado of LADOS_X) {
            for (let c = 0; c < CUADROS_PAPEL[papel]; c++) {
                cuadros.push({ imagen: await imagen(papel, c, lado, rasterizar), msRetraso: esAnimado(papel) ? MS_POR_CUADRO : 0 });
            }
        }
        salida.push({ ruta: `${NOMBRE_TEMA}/cursors/${NOMBRES_X[papel][0]}`, datos: escribirXcursor(cuadros) });
    }
    salida.push({ ruta: `${NOMBRE_TEMA}/index.theme`, datos: "[Icon Theme]\nName=StarSeed\nComment=El ojo que señala — cursor de StarSeed OS\nInherits=Adwaita\n" });
    salida.push({ ruta: `${NOMBRE_TEMA}/instalar.sh`, datos: instaladorLinux() });
    salida.push({ ruta: `${NOMBRE_TEMA}/LEEME.txt`, datos: leeme("linux") });
    return salida;
}

/* ─────────────────────────── macOS ─────────────────────────── */

/**
 * Identificadores de Mousecape por papel. Desde macOS 26 la flecha y el texto
 * también se registran como ArrowS e IBeamS (Mousecape, issue #287).
 */
export const IDS_MAC: Record<PapelCursor, string[]> = {
    normal: ["com.apple.coregraphics.Arrow", "com.apple.coregraphics.ArrowS", "com.apple.coregraphics.ArrowCtx"],
    ayuda: ["com.apple.cursor.40"],
    trabajando: ["com.apple.cursor.4"],
    espera: ["com.apple.coregraphics.Wait"],
    precision: ["com.apple.cursor.7"],
    texto: ["com.apple.coregraphics.IBeam", "com.apple.coregraphics.IBeamS"],
    no: ["com.apple.cursor.3"],
    enlace: ["com.apple.cursor.13"],
};

async function archivosMac(rasterizar: Rasterizador): Promise<ArchivoZip[]> {
    const cursores: CursorCape[] = [];
    for (const papel of PAPELES) {
        const total = CUADROS_PAPEL[papel];
        const representaciones: Uint8Array[] = [];
        for (const escala of [1, 2]) {
            const lado = PUNTOS_MAC * escala;
            const cuadros: Uint8Array[] = [];
            for (let c = 0; c < total; c++) cuadros.push((await imagen(papel, c, lado, rasterizar)).rgba);
            representaciones.push(codificarPng(lado, lado * total, apilarCuadros(cuadros)));
        }
        const p = puntaDe(papel, PUNTOS_MAC);
        cursores.push({ ids: IDS_MAC[papel], puntos: PUNTOS_MAC, hx: p.x, hy: p.y, cuadros: total, segundosPorCuadro: MS_POR_CUADRO / 1000, representaciones });
    }
    const cape = escribirCape({ nombre: "StarSeed", autor: "StarSeed OS", identificador: "os.starseed.cursor", cursores });
    return [
        { ruta: `${NOMBRE_TEMA}/StarSeed.cape`, datos: cape },
        { ruta: `${NOMBRE_TEMA}/LEEME.txt`, datos: leeme("macos") },
    ];
}

/* ─────────────────────────── Ayuda ─────────────────────────── */

export function leeme(so: SistemaOperativo): string {
    const papeles = PAPELES.map((p) => `  · ${NOMBRE_PAPEL[p]}${esAnimado(p) ? " (animado: el ojo parpadea y gira su órbita)" : ""}`).join("\n");
    const pasos: Record<SistemaOperativo, string> = {
        windows: [
            "1. Descomprime este ZIP.",
            "2. Clic derecho en «instalar.inf» › Instalar (en Windows 11: «Mostrar más opciones» › Instalar). Windows pedirá permiso de administrador porque copia los cursores a C:\\Windows\\Cursors\\StarSeed.",
            "3. Abre Configuración › Bluetooth y dispositivos › Mouse › Configuración adicional del mouse › pestaña Punteros, elige el esquema «StarSeed» y pulsa Aceptar.",
            "Para volver al de siempre: en esa misma pestaña elige «Windows predeterminado».",
        ].join("\n"),
        macos: [
            "macOS no deja cambiar el cursor sin una app aparte. Usamos Mousecape (libre y gratuita).",
            "1. Instala Mousecape desde https://github.com/alexzielenski/Mousecape/releases (en macOS 26 o más nuevo usa una versión con soporte para Tahoe).",
            "2. Ábrelo, menú Mousecape › Install Helper Tool (así se mantiene al reiniciar).",
            "3. Haz doble clic en «StarSeed.cape» para añadirla, selecciónala y pulsa Aplicar.",
            "Para volver al de siempre: en Mousecape, menú Capes › Reset to Default.",
        ].join("\n"),
        linux: [
            "1. Descomprime este ZIP.",
            "2. En una terminal, dentro de la carpeta «StarSeed»: sh instalar.sh",
            "   Lo instala solo para tu usuario en ~/.local/share/icons/StarSeed y lo activa en GNOME y KDE.",
            "3. En otros escritorios, elige «StarSeed» en la configuración de apariencia o del cursor.",
            "Para volver al de siempre: elige otro tema de cursor (por ejemplo Adwaita).",
        ].join("\n"),
    };
    return [
        "Cursor StarSeed «El ojo que señala» — para usarlo fuera de StarSeed OS",
        "",
        pasos[so],
        "",
        "Incluye:",
        papeles,
        "",
        "Los cambios de tamaño de ventana se quedan con los cursores del sistema.",
        "",
    ].join("\n").replace(/\n/g, so === "windows" ? "\r\n" : "\n");
}

/* ─────────────────────────── Entrada ─────────────────────────── */

export const NOMBRE_ARCHIVO: Record<SistemaOperativo, string> = {
    windows: "cursor-starseed-windows.zip",
    macos: "cursor-starseed-macos.zip",
    linux: "cursor-starseed-linux.zip",
};

export async function armarPaquete(so: SistemaOperativo, rasterizar: Rasterizador): Promise<{ nombre: string; bytes: Uint8Array }> {
    const archivos = so === "windows" ? await archivosWindows(rasterizar)
        : so === "macos" ? await archivosMac(rasterizar)
            : await archivosLinux(rasterizar);
    return { nombre: NOMBRE_ARCHIVO[so], bytes: escribirZip(archivos) };
}

/** El sistema del aparato, para ofrecer primero su paquete. */
export function sistemaDe(agente: string): SistemaOperativo | null {
    if (/Windows/i.test(agente)) return "windows";
    if (/Mac OS X|Macintosh/i.test(agente) && !/iPhone|iPad/i.test(agente)) return "macos";
    if (/Linux|X11|CrOS/i.test(agente) && !/Android/i.test(agente)) return "linux";
    return null;
}

/** Rasterizador del navegador: <img> con el SVG y un lienzo. */
export const rasterizarEnNavegador: Rasterizador = async (svg, ancho, alto, lado) => {
    const img = new Image(ancho, alto);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = lado;
    lienzo.height = lado;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("Este navegador no deja dibujar en un lienzo");
    ctx.drawImage(img, 0, 0, ancho, alto);
    return new Uint8Array(ctx.getImageData(0, 0, lado, lado).data.buffer.slice(0));
};
