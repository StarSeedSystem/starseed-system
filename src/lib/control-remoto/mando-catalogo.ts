import {
  type MandoTipo,
  type Boton,
  type TipoBoton,
  validarMando,
  nuevoMando,
} from "./mando-modelo";

export type TipoAparato =
  | "tv"
  | "luces"
  | "impresora"
  | "robot"
  | "teclado"
  | "trackpad";

function botonIr(id: string, etiqueta: string, codigo: string): Boton {
  return { id, etiqueta, tipo: "ir", protocolo: "nec", codigo };
}

function botonComando(id: string, etiqueta: string): Boton {
  return { id, etiqueta, tipo: "comando" };
}

function botonEje(id: string, etiqueta: string, eje: "x" | "y"): Boton {
  return { id, etiqueta, tipo: "eje", eje };
}

function botonTecla(id: string, etiqueta: string, tecla: string): Boton {
  return { id, etiqueta, tipo: "tecla", tecla };
}

const tvBasico = nuevoMando("tv-basico", "TV Básico", [
  botonIr("tv-power", "Encender", "0x1"),
  botonIr("tv-mute", "Silenciar", "0x2"),
  botonIr("tv-vol-up", "Volumen +", "0x3"),
  botonIr("tv-vol-down", "Volumen -", "0x4"),
  botonIr("tv-ch-up", "Canal +", "0x5"),
  botonIr("tv-ch-down", "Canal -", "0x6"),
  botonIr("tv-up", "Arriba", "0x7"),
  botonIr("tv-down", "Abajo", "0x8"),
  botonIr("tv-left", "Izquierda", "0x9"),
  botonIr("tv-right", "Derecha", "0xA"),
  botonIr("tv-ok", "Aceptar", "0xB"),
  botonIr("tv-back", "Atrás", "0xC"),
  botonIr("tv-home", "Inicio", "0xD"),
]);

const luces = nuevoMando("luces", "Luces", [
  botonComando("luces-on", "Encender"),
  botonComando("luces-off", "Apagar"),
  botonComando("luces-bright-up", "Brillo +"),
  botonComando("luces-bright-down", "Brillo -"),
  botonComando("luces-warm", "Color cálido"),
  botonComando("luces-cool", "Color frío"),
]);

const impresora = nuevoMando("impresora", "Impresora", [
  botonComando("imp-pause", "Pausar"),
  botonComando("imp-resume", "Reanudar"),
  botonComando("imp-cancel", "Cancelar"),
]);

const robotBasico = nuevoMando("robot-basico", "Robot Básico", [
  botonEje("robot-x", "Eje X", "x"),
  botonEje("robot-y", "Eje Y", "y"),
  botonEje("robot-giro", "Giro", "x"),
  botonComando("robot-speed-up", "Velocidad +"),
  botonComando("robot-speed-down", "Velocidad -"),
  botonComando("robot-stop", "Parar"),
  botonComando("robot-go", "Ir"),
]);

function generarTeclado(): Boton[] {
  const botones: Boton[] = [];
  for (let i = 65; i <= 90; i++) {
    const letra = String.fromCharCode(i);
    botones.push(botonTecla(`key-${letra.toLowerCase()}`, letra, letra.toLowerCase()));
  }
  for (let i = 0; i <= 9; i++) {
    botones.push(botonTecla(`key-${i}`, String(i), String(i)));
  }
  botones.push(
    botonTecla("key-enter", "Enter", "Enter"),
    botonTecla("key-escape", "Esc", "Escape"),
    botonTecla("key-tab", "Tab", "Tab"),
    botonTecla("key-backspace", "Retroceso", "Backspace"),
  );
  return botones;
}

const teclado = nuevoMando("teclado", "Teclado", generarTeclado());

const trackpad = nuevoMando("trackpad", "Trackpad", [
  botonEje("tp-x", "Eje X", "x"),
  botonEje("tp-y", "Eje Y", "y"),
  botonTecla("tp-click-left", "Clic izquierdo", "click-left"),
  botonTecla("tp-click-right", "Clic derecho", "click-right"),
  botonTecla("tp-scroll", "Desplazar", "scroll"),
]);

export const PLANTILLAS: readonly MandoTipo[] = [
  tvBasico,
  luces,
  impresora,
  robotBasico,
  teclado,
  trackpad,
] as const;

for (const p of PLANTILLAS) {
  const v = validarMando(p);
  if (!v.ok) {
    throw new Error(`Plantilla inválida ${p.id}: ${v.errores.join(", ")}`);
  }
}

const ids = new Set(PLANTILLAS.map((p) => p.id));
if (ids.size !== PLANTILLAS.length) {
  throw new Error("IDs de plantillas duplicados");
}

export function plantillaPorAparato(a: TipoAparato): MandoTipo[] {
  const mapa: Record<TipoAparato, string[]> = {
    tv: ["tv-basico"],
    luces: ["luces"],
    impresora: ["impresora"],
    robot: ["robot-basico"],
    teclado: ["teclado"],
    trackpad: ["trackpad"],
  };
  return mapa[a].map((id) => PLANTILLAS.find((p) => p.id === id)!).filter(Boolean);
}

export function clonarPlantilla(id: string, nuevoId: string, nombre?: string): MandoTipo | null {
  const original = PLANTILLAS.find((p) => p.id === id);
  if (!original) return null;
  const botonesClonados = original.botones.map((b) => ({ ...b }));
  return nuevoMando(nuevoId, nombre ?? original.nombre, botonesClonados);
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function buscarBotones(m: MandoTipo, texto: string): Boton[] {
  const t = normalizar(texto);
  return m.botones.filter((b) => normalizar(b.etiqueta).includes(t));
}