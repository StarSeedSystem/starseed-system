import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ESTADOS_CADENA = [
    "descubierto", "investigado", "prospecto", "borrador", "aprobado",
    "enviado", "respondio", "en conversacion", "colabora",
] as const;

const ESTADOS_LATERALES = ["en pausa", "no interesa", "baja"] as const;

type EstadoVinculo = typeof ESTADOS_CADENA[number] | typeof ESTADOS_LATERALES[number];

const TODOS_ESTADOS = [...ESTADOS_CADENA, ...ESTADOS_LATERALES] as const;

interface Lista {
    id: string;
    nombre:string;
    creada?: string;
    actualizada?: string;
}

interface MensajeRecuerdo {
    texto: string;
    canal: string;
    fecha: string;
}

interface NotaActiva {
    texto: string;
    autor: string;
    proximo_paso: string;
    fecha: string;
}

interface Recuerdo {
    mensajes_enviados: MensajeRecuerdo[];
    mensajes_recibidos: MensajeRecuerdo[];
    resono: { tema: string; cita: string; fecha: string }[];
    temas_evitar: { tema: string; motivo: string; fecha: string }[];
}

interface Vinculo {
    id: string;
    lista: string;
    nombre: string;
    enlace: string;
    estado: EstadoVinculo;
    fecha_creacion: string;
    historial: { estado: EstadoVinculo; fecha: string; quien: string; motivo: string }[];
    notas_activas: NotaActiva[];
    recuerdo: Recuerdo;
}

interface ListaConVinculos {
    lista: Lista;
    vinculos: Vinculo[];
}

function esListaCruda(v: unknown): v is Record<string, Lista> {
    if (!v || typeof v !== "object") return false;
    const obj = v as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
        if (!obj[key] || typeof obj[key] !== "object") return false;
    }
    return true;
}

function esVinculosCrudos(v: unknown): v is Record<string, Record<string, Vinculo>> {
    if (!v || typeof v !== "object") return false;
    const obj = v as Record<string, unknown>;
    for (const listaViniculos of Object.values(obj)) {
        if (!listaViniculos || typeof listaViniculos !== "object") return false;
    }
    return true;
}

async function leerJsonCrudo(ruta: string): Promise<unknown> {
    try {
        const contenido = await readFile(ruta, "utf-8");
        return JSON.parse(contenido);
    } catch {
        return null;
    }
}

async function leerListas(home: string): Promise<ListaConVinculos[]> {
    const rutaListas = path.join(home, ".starseed", "alcance_seguimiento", "listas.json");
    const crudoListas = await leerJsonCrudo(rutaListas);
    const listas: Lista[] = esListaCruda(crudoListas) ? Object.values(crudoListas) : [];

    const rutaVinculos = path.join(home, ".starseed", "alcance_seguimiento", "vinculos.json");
    const crudoVinculos = await leerJsonCrudo(rutaVinculos);

    if (!esVinculosCrudos(crudoVinculos)) {
        return listas.map(l => ({ lista: l, vinculos: [] }));
    }

    const resultado: ListaConVinculos[] = [];
    const clavesListas = listas.map(l => l.id);

    for (const idLista of clavesListas) {
        const claveListaNormalizada = idLista.toLowerCase().replace(/\s+/g, "_");
        const listaCruda = listas.find(l => l.id === idLista);
        const vinculosLista = crudoVinculos[claveListaNormalizada] || {};
        const vinculos: Vinculo[] = Object.values(vinculosLista);
        resultado.push({
            lista: listaCruda || { id: idLista, nombre: idLista },
            vinculos,
        });
    }

    for (const claveLista of Object.keys(crudoVinculos)) {
        if (!clavesListas.some(id => id.toLowerCase().replace(/\s+/g, "_") === claveLista)) {
            const vinculosLista = crudoVinculos[claveLista] || {};
            resultado.push({
                lista: { id: claveLista, nombre: claveLista },
                vinculos: Object.values(vinculosLista),
            });
        }
    }

    return resultado;
}

async function leerListasOrdenadas(home: string): Promise<ListaConVinculos[]> {
    const listas = await leerListas(home);
    return listas.sort((a, b) => a.lista.nombre.localeCompare(b.lista.nombre, "es"));
}

interface ContactoVista {
    id: string;
    lista: string;
    nombre: string;
    enlace: string;
    estado: EstadoVinculo;
    notas: NotaActiva[];
    proximoPaso?: string;
    proximaFecha?: string;
    hayBorradores: boolean;
}

interface PanelContactosVista {
    listas: Array<{ id: string; nombre: string; contactos: ContactoVista[] }>;
    contactosActivos: ContactoVista[];
}

async function leerVistaContactos(
    home: string = path.join(os.homedir(), ".starseed"),
): Promise<PanelContactosVista> {
    const allListas = await leerListasOrdenadas(home);

    const contactos: ContactoVista[] = [];
    const contactosActivos: ContactoVista[] = [];

    for (const { lista, vinculos } of allListas) {
        const contactosEnLista: ContactoVista[] = [];

        for (const v of vinculos) {
            const notasRecientes = v.notas_activas
                .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
                .slice(0, 3);

            const proximaNota = notasRecientes.find(n => n.proximo_paso?.trim());
            const proximaFecha = proximaNota?.fecha;

            const hayBorradores = v.historial.some(h => h.motivo === "aprobacion" && v.estado === "aprobado");

            const contactoVista: ContactoVista = {
                id: v.id,
                lista: v.lista,
                nombre: v.nombre,
                enlace: v.enlace,
                estado: v.estado,
                notas: notasRecientes,
                proximoPaso: proximaNota?.proximo_paso,
                proximaFecha,
                hayBorradores,
            };

            contactosEnLista.push(contactoVista);
            contactos.push(contactoVista);

            if (!["baja", "no interesa"].includes(v.estado)) {
                contactosActivos.push(contactoVista);
            }
        }

        contactosEnLista.sort((a, b) => {
            const idxA = TODOS_ESTADOS.indexOf(a.state || a.estado);
            const idxB = TODOS_ESTADOS.indexOf(b.state || b.estado);
            return idxA - idxB;
        });
    }

    contactosActivos.sort((a, b) => {
        const idxA = TODOS_ESTADOS.indexOf(a.state || a.estado);
        const idxB = TODOS_ESTADOS.indexOf(b.state || b.estado);
        if (idxA !== idxB) return idxA - idxB;
        return a.nombre.localeCompare(b.nombre, "es");
    });

    return {
        listas: allListas.map(({ lista, vinculos }) => ({
            id: lista.id,
            nombre: lista.nombre,
            contactos: vinculos.map(v => ({
                id: v.id,
                lista: v.lista,
                nombre: v.nombre,
                enlace: v.enlace,
                estado: v.estado,
                notas: v.notas_activas
                    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
                    .slice(0, 3),
                proximoPaso: v.notas_activas
                    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
                    .find(n => n.proximo_paso?.trim())?.proximo_paso,
                proximaFecha: v.notas_activas
                    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
                    .find(n => n.proximo_paso?.trim())?.fecha,
                hayBorradores: v.historial.some(h => h.motivo === "aprobacion" && v.estado === "aprobado"),
            })),
        })),
        contactosActivos,
    };
}

async function leerListaNombre(home: string, idLista: string): Promise<Lista | null> {
    const rutaListas = path.join(home, ".starseed", "alcance_seguimiento", "listas.json");
    const crudoListas = await leerJsonCrudo(rutaListas);
    const claveNormalizada = idLista.toLowerCase().replace(/\s+/g, "_");

    if (esListaCruda(crudoListas)) {
        for (const lista of Object.values(crudoListas)) {
            if (lista.id.toLowerCase().replace(/\s+/g, "_") === claveNormalizada) {
                return lista;
            }
        }
    }
    return null;
}

async function leerVinculosLista(
    home: string,
    idLista: string,
    filtrarEstado?: string,
): Promise<Vinculo[]> {
    const rutaVinculos = path.join(home, ".starseed", "alcance_seguimiento", "vinculos.json");
    const crudoVinculos = await leerJsonCrudo(rutaVinculos);

    if (!esVinculosCrudos(crudoVinculos)) return [];

    const claveListaNormalizada = idLista.toLowerCase().replace(/\s+/g, "_");
    const vinculosLista = crudoVinculos[claveListaNormalizada] || {};
    let vinculos = Object.values(vinculosLista);

    if (filtrarEstado) {
        vinculos = vinculos.filter(v => v && v.estado === filtrarEstado);
    }

    return vinculos;
}

interface BorradoresVista {
    id: string;
    titulo: string;
    destinatario: string;
    asunto: string;
    cuerpo: string;
    estado: string;
    aprobado: boolean;
    huella_aprobada: string;
}

async function leerBorradoresPendientes(
    home: string = path.join(os.homedir(), ".starseed"),
): Promise<BorradoresVista[]> {
    const rutaPendientes = path.join(home, ".starseed", "alcance", "pendientes.json");
    const crudo = await leerJsonCrudo(rutaPendientes);

    if (!Array.isArray(crudo)) return [];

    const borradores: BorradoresVista[] = [];

    for (const item of crudo) {
        if (!item || typeof item !== "object") continue;
        const obj = item as Record<string, unknown>;

        if (obj?.aprobado && !obj?.enviado) {
            borradores.push({
                id: typeof obj.id === "string" ? obj.id : "",
                titulo: typeof obj.titulo === "string" ? obj.titulo : "",
                destinatario: typeof obj.destino?.["destinatario"] === "string" ? obj.destino["destinatario"] : "",
                asunto: typeof obj.titulo === "string" ? obj.titulo : "",
                cuerpo: typeof obj.cuerpo === "string" ? obj.cuerpo : "",
                estado: obj.estado === "aprobada" ? "aprobado" : "pendiente",
                aprobado: obj.aprobada === true,
                huella_aprobada: typeof obj.huella === "string" ? obj.huella : "",
            });
        }
    }

    return borradores;
}

export {
    leerVistaContactos,
    leerListasOrdenadas,
    leerListaNombre,
    leerVinculosLista,
    leerBorradoresPendientes,
    type Lista,
    type ListaConVinculos,
    type Vinculo,
    type EstadoVinculo,
    type ContactoVista,
    type PanelContactosVista,
    type BorradoresVista,
};