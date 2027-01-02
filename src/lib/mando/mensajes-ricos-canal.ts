export type ContextoEntregaCanal = {
    proyecto: string
    paso: string
    parte: string
    plan: string
    estado: string
    resumen: string
    version: string
}

export type EstadoNodoSincronia = {
    nodo: string
    estado: string
    detalle?: string
}

export type PermisosCapaCanal = {
    capa: string
    visibilidad: string
    acceso: string
    propietario: string
    ruta_raiz: string
}

export type RespuestaArchivoCanal = {
    mensaje_id?: string
    archivo?: string
    version?: string
    accion?: string
}

export type AdjuntoRicoCanal = {
    nombre: string
    formato: string
    categoria_media?: string
    mime?: string
    tamano?: number
    ruta_capa?: string
    url_biblioteca?: string
    url_visor?: string
    url_preview?: string
    url_drive?: string
    extracto?: string
    herramientas_abiertas?: boolean
    version?: string
    versiones?: string[]
}

export type EnlaceDetectadoCanal = {
    url: string
    tipo: "externo" | "interno"
    dominio?: string
}

export function extraerEnlacesMensaje(texto: string): EnlaceDetectadoCanal[] {
    const enlaces: EnlaceDetectadoCanal[] = []
    const urlExternaRegex = /https?:\/\/[^\s<>"»)\]]+/g

    const matchesExternos = texto.match(urlExternaRegex) || []
    for (const match of matchesExternos) {
        const dominio = match.replace(/^https?:\/\//, "").split("/")[0]
        enlaces.push({ url: match, tipo: "externo", dominio })
    }

    const sinExternos = texto.replace(urlExternaRegex, " ")
    const urlInternaRegex = /(?<!\w)\/[^\s]+/g
    const matchesInternos = sinExternos.match(urlInternaRegex) || []
    for (const match of matchesInternos) {
        enlaces.push({ url: match, tipo: "interno" })
    }

    return enlaces
}

export function clasificarCategoriaMedia(nombre: string, formato: string): string {
    const lowerNombre = nombre.toLowerCase()
    const lowerFormato = formato.toLowerCase()

    if (
        lowerFormato === "image" ||
        lowerFormato === "jpg" ||
        lowerFormato === "png" ||
        lowerFormato === "gif" ||
        lowerFormato === "svg" ||
        lowerNombre.includes("foto") ||
        lowerNombre.includes("imagen") ||
        lowerNombre.includes("photo")
    ) {
        return "imagen"
    }

    if (
        lowerFormato === "video" ||
        lowerFormato === "mp4" ||
        lowerFormato === "avi" ||
        lowerFormato === "mov" ||
        lowerNombre.includes("video") ||
        lowerNombre.includes("clip")
    ) {
        return "video"
    }

    if (
        lowerFormato === "audio" ||
        lowerFormato === "mp3" ||
        lowerFormato === "wav" ||
        lowerFormato === "ogg" ||
        lowerNombre.includes("audio") ||
        lowerNombre.includes("musica") ||
        lowerNombre.includes("musica")
    ) {
        return "audio"
    }

    if (
        lowerFormato === "pdf" ||
        lowerFormato === "doc" ||
        lowerFormato === "docx" ||
        lowerNombre.includes("documento") ||
        lowerNombre.includes("pdf")
    ) {
        return "documento"
    }

    return "otro"
}

export function urlPreviewSeguroArchivo(adjunto: AdjuntoRicoCanal): string | undefined {
    if (adjunto.url_preview) {
        return adjunto.url_preview
    }
    if (adjunto.url_visor) {
        return adjunto.url_visor
    }
    if (adjunto.url_biblioteca) {
        return `/library${adjunto.url_biblioteca}`
    }
    return undefined
}