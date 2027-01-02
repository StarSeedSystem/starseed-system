/**
 * Bots de Astraura · qué va a hacer una acción, en palabras (BOT0102 · architecture/astraura-bots.md §6.2).
 * Lo lee la persona ANTES de confirmar: si no se entiende, confirmar no vale nada. `nombres` traduce ids a los
 * títulos que ella conoce; un id sin nombre se enseña tal cual. PURO: sin React, sin red, sin reloj.
 */
import type { AccionBot } from "./acciones";

export interface DescripcionAccion {
  /** Una frase: «Enviar un mensaje a «Grupo del huerto»». */
  titulo: string;
  /** Lo que entra o cambia, entero: nada se recorta aquí. */
  detalle: string[];
}

const objeto = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const valor = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v));
const pares = (v: unknown): string[] => Object.entries(objeto(v)).map(([k, x]) => `${k}: ${valor(x)}`);

function operacion(bruta: unknown, nombres: Readonly<Record<string, string>>): string {
  const o = objeto(bruta);
  const cual = typeof o.id === "string" ? `«${nombres[o.id] ?? o.id}»` : "";
  const que = [o.titulo, o.texto, o.url].filter((x) => typeof x === "string").join(" · ");
  const sitio = o.x !== undefined || o.y !== undefined ? ` en (${valor(o.x ?? "igual")}, ${valor(o.y ?? "igual")})` : "";
  return [valor(o.op ?? "operación"), cual, que].filter(Boolean).join(" ") + sitio;
}

/** Los textos de una interfaz propuesta, en orden: lo que se va a leer en pantalla. */
function textosDeBloques(bloques: unknown): string[] {
  return (Array.isArray(bloques) ? bloques : []).flatMap((b) => {
    const p = objeto(objeto(b).props);
    const propios = [p.titulo, p.subtitulo, p.contenido, ...(Array.isArray(p.elementos) ? p.elementos : []), p.ruta];
    return [...propios.filter((x): x is string => typeof x === "string"), ...textosDeBloques(objeto(b).hijos)];
  });
}

export function describirAccion(a: AccionBot, nombres: Readonly<Record<string, string>> = {}): DescripcionAccion {
  const g = a.args;
  const n = (v: unknown): string => `«${nombres[String(v)] ?? String(v)}»`;
  const d = (titulo: string, detalle: string[] = []): DescripcionAccion => ({ titulo, detalle });
  switch (a.tipo) {
    case "navegar": return d(`Ir a ${String(g.ruta)}`);
    case "abrir-app": return d(`Abrir ${n(g.app)}`);
    case "capa-pantalla": return d("Poner una capa sobre la pantalla", typeof g.texto === "string" ? [g.texto] : []);
    case "widget.añadir": return d(`Añadir el widget ${n(g.tipo)} al tablero ${n(g.tablero)}`, pares(g.ajustes));
    case "widget.mover": return d(`Mover el widget ${n(g.id)}`, [`A la columna ${valor(g.x)}, fila ${valor(g.y)}`]);
    case "widget.quitar": return d(`Quitar el widget ${n(g.id)}`);
    case "dashboard.editar": return d(`Cambiar el tablero ${n(g.tablero)}`, pares(g.cambios));
    case "escritorio.organizar": return d(`Organizar el escritorio ${n(g.escritorio)}`, pares(g.disposicion));
    case "pizarra.operar": return d(`Cambiar la pizarra ${n(g.pizarra)}`,
      (Array.isArray(g.operaciones) ? g.operaciones : [g.operaciones]).map((o) => operacion(o, nombres)));
    case "pagina.editar": return d(`Cambiar tu página ${n(g.pagina)}`, pares(g.cambios));
    case "ajuste.proponer": return d(`Cambiar la apariencia (${String(g.campo)})`, pares(g.valor));
    case "ui.proponer": return d(`Enseñarte una interfaz nueva: ${n(objeto(g.uiSpec).titulo ?? "sin título")}`, [g.motivo, ...textosDeBloques(objeto(g.uiSpec).bloques)].filter((x): x is string => typeof x === "string"));
    case "mensaje.enviar": return d(`Enviar un mensaje a ${n(g.canal)}`, [String(g.texto)]);
    case "publicacion.borrador": return d(`Publicar en ${n(g.destino ?? "la red")}`, [String(g.texto)]);
    case "tarea.crear": return d(`Crear la tarea «${String(g.titulo)}»`, Array.isArray(g.criterios) ? g.criterios.map(valor) : pares(g.criterios));
    case "memoria.recordar": return d(`Guardar un recuerdo (${String(g.alcance)})`, [String(g.texto)]);
    case "notificar": return d("Mostrarte un aviso", [String(g.texto)]);
    case "imagen.generar": return d("Crear una imagen", [String(g.prompt)]);
    case "codigo.proponer": return d(`Guardar una propuesta de código para ${String(g.destino)}`, ["No se ejecuta: queda para revisarla."]);
    case "computadora.ejecutar": return d("Ejecutar una orden en la computadora del bot", [String(g.orden)]);
    default: return d(`Hacer «${a.tipo}»`, pares(g));
  }
}
