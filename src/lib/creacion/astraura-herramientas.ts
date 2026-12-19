import { HerramientaCreacion } from "./registro";

export const astrauraHerramientas: Record<string, HerramientaCreacion> = {
  lienzo: {
    id: "lienzo",
    nombre: "Lienzo",
    icono: "palette",
    area: "creacion",
    ventana: true,
    origen: "os",
    visibilidad: "publica",
    permisos: ["leer", "escribir"],
    ajustes: {},
  },
};
