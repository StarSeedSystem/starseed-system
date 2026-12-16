import {
  type TipoAparato,
  type Via,
  type AccionMando,
  type Boton,
  type Mando,
  validarMando,
  nuevoMando,
} from "./mando-modelo";

function botonIr(id: string, etiqueta: string, protocolo: string, codigo: string): Boton {
  return { id, etiqueta, accion: { tipo: "ir", protocolo, codigo } };
}

function botonComando(id: string, etiqueta: string, texto: string): Boton {
  return { id, etiqueta, accion: { tipo: "comando", texto } };
}

function botonEje(id: string, etiqueta: string, eje: "x" | "y" | "giro" | "velocidad", min: number, max: number): Boton {
  return { id, etiqueta, accion: { tipo: "eje", eje, min, max } };
}

function botonTecla(id: string, etiqueta: string, codigo: string): Boton {
  return { id, etiqueta, accion: { tipo: "tecla", codigo } };
}

const tvBasico = (() => {
  const m = nuevoMando("tv-basico", "TV Básico", "tv");
  m.botones = [
    botonIr("tv-power", "Encender", "NEC", "1"),
    botonIr("tv-mute", "Silenciar", "NEC", "2"),
    botonIr("tv-vol-up", "Volumen +", "NEC", "3"),
    botonIr("tv-vol-down", "Volumen -", "NEC", "4"),
    botonIr("tv-ch-up", "Canal +", "NEC", "5"),
    botonIr("tv-ch-down", "Canal -", "NEC", "6"),
    botonIr("tv-up", "Arriba", "NEC", "7"),
    botonIr("tv-down", "Abajo", "NEC", "8"),
    botonIr("tv-left", "Izquierda", "NEC", "9"),
    botonIr("tv-right", "Derecha", "NEC", "A"),
    botonIr("tv-ok", "Aceptar", "NEC", "B"),
    botonIr("tv-back", "Atrás", "NEC", "C"),
    botonIr("tv-home", "Inicio", "NEC", "D"),
  ];
  return m;
})();

const luces = (() => {
  const m = nuevoMando("luces", "Luces", "luces");
  m.botones = [
    botonComando("luces-on", "Encender", "on"),
    botonComando("luces-off", "Apagar", "off"),
    botonComando("luces-bright-up", "Brillo +", "brightness_up"),
    botonComando("luces-bright-down", "Brillo -", "brightness_down"),
    botonComando("luces-warm", "Color cálido", "warm"),
    botonComando("luces-cool", "Color frío", "cool"),
  ];
  return m;
})();

const impresora = (() => {
  const m = nuevoMando("impresora", "Impresora", "impresora");
  m.botones = [
    botonComando("imp-pause", "Pausar", "pause"),
    botonComando("imp-resume", "Reanudar", "resume"),
    botonComando("imp-cancel", "Cancelar", "cancel"),
  ];
  return m;
})();

const robotBasico = (() => {
  const m = nuevoMando("robot-basico", "Robot Básico", "robot");
  m.botones = [
    botonEje("robot-x", "Eje X", "x", -100, 100),
    botonEje("robot-y", "Eje Y", "y", -100, 100),
    botonEje("robot-giro", "Giro", "giro", -180, 180),
    botonComando("robot-speed-up", "Velocidad +", "speed_up"),
    botonComando("robot-speed-down", "Velocidad -", "speed_down"),
    botonComando("robot-stop", "Parar", "stop"),
    botonComando("robot-go", "Ir", "go"),
  ];
  return m;
})();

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

const teclado = (() => {
  const m = nuevoMando("teclado", "Teclado", "teclado");
  m.botones = generarTeclado();
  return m;
})();

const trackpad = (() => {
  const m = nuevoMando("trackpad", "Trackpad", "trackpad");
  m.botones = [
    botonEje("tp-x", "Eje X", "x", -1, 1),
    botonEje("tp-y", "Eje Y", "y", -1, 1),
    botonTecla("tp-click-left", "Clic izquierdo", "click-left"),
    botonTecla("tp-click-right", "Clic derecho", "click-right"),
    botonTecla("tp-scroll", "Desplazar", "scroll"),
  ];
  return m;
})();

const proyector = (() => {
  const m = nuevoMando("proyector", "Proyector", "proyector");
  m.botones = [
    botonComando("proj-on", "Encender", "on"),
    botonComando("proj-off", "Apagar", "off"),
    botonComando("proj-hdmi1", "HDMI 1", "hdmi1"),
    botonComando("proj-hdmi2", "HDMI 2", "hdmi2"),
  ];
  return m;
})();

export const PLANTILLAS: readonly Mando[] = [
  tvBasico,
  luces,
  impresora,
  robotBasico,
  teclado,
  trackpad,
  proyector,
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

export function plantillaPorAparato(a: TipoAparato): Mando[] {
  const mapa: Record<TipoAparato, string[]> = {
    tv: ["tv-basico"],
    luces: ["luces"],
    impresora: ["impresora"],
    robot: ["robot-basico"],
    teclado: ["teclado"],
    trackpad: ["trackpad"],
    proyector: ["proyector"],
    otro: [],
  };
  return mapa[a].map((id) => PLANTILLAS.find((p) => p.id === id)!).filter(Boolean);
}

export function clonarPlantilla(id: string, nuevoId: string, nombre?: string): Mando | null {
  const original = PLANTILLAS.find((p) => p.id === id);
  if (!original) return null;
  const clonado = nuevoMando(nuevoId, nombre ?? original.nombre, original.aparato);
  clonado.vias = [...original.vias];
  clonado.botones = original.botones.map((b) => ({ ...b }));
  return clonado;
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function buscarBotones(m: Mando, texto: string): Boton[] {
  const t = normalizar(texto);
  return m.botones.filter((b) => normalizar(b.etiqueta).includes(t));
}