// (LNX1128A) Integración de escritorio de StarSeed OS en Linux, lógica pura.
// Contrato: esta tarea. Sin Node ni Tauri: se prueba en cualquier sistema.
// ---------------------------------------------------------------------------
// Decide, sin tocar el disco:
//   · qué `.desktop` se escribe (nombre, icono, Exec real, clase WM) respetando
//     lo que la persona haya editado: solo completa lo que falta o corrige una
//     ruta que ya no existe;
//   · dónde van los iconos del paquete (`hicolor/<tamaño>/apps/starseed-os.png`);
//   · si tras actualizar la app vuelve con ventana o en segundo plano, y con qué
//     argumentos (nunca hereda `--segundo-plano` a ciegas).

export const NOMBRE_APP = "StarSeed OS";
export const ID_ICONO = "starseed-os";
export const CLASE_WM = "starseed-os";
export const CATEGORIAS = "Network;Utility;";
export const COMENTARIO = "Sistema Operativo Social Descentralizado StarSeed";
export const TAMANOS_ICONO = [32, 48, 64, 128, 256, 512] as const;

export interface EntradaDesktop {
  /** Contenido actual del .desktop, si ya existe. */
  existente?: string | null;
  /** Ruta real con la que se lanza la app (AppImage o binario). */
  exec: string;
  /** ¿La ruta del `Exec=` actual sigue existiendo? */
  execVigente: boolean;
  /** ¿Hay un icono instalado con el id `starseed-os`? */
  iconoInstalado: boolean;
}

export interface EstadoRearranque {
  /** La ventana estaba visible cuando se aplicó la actualización. */
  ventanaVisible: boolean;
  /** La persona pidió la actualización o el reinicio. */
  pidioLaPersona: boolean;
  /** El proceso se lanzó desde el arranque automático. */
  arranqueAutomatico: boolean;
  /** La preferencia «segundo plano» está encendida. */
  segundoPlanoActivo: boolean;
}

export interface DecisionRearranque {
  mostrarVentana: boolean;
  dejarBandeja: boolean;
  aviso?: string;
}

function clavesDelEscritorio(lineas: string[]): Map<string, number> {
  const claves = new Map<string, number>();
  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i].trim();
    if (!linea || linea.startsWith("#") || linea.startsWith("[")) continue;
    const corte = linea.indexOf("=");
    if (corte <= 0) continue;
    const clave = linea.slice(0, corte).trim();
    if (!claves.has(clave)) claves.set(clave, i);
  }
  return claves;
}

function seccionDesktop(lineas: string[]): { inicio: number; fin: number } | null {
  const inicio = lineas.findIndex((l) => l.trim() === "[Desktop Entry]");
  if (inicio < 0) return null;
  let fin = lineas.length;
  for (let i = inicio + 1; i < lineas.length; i += 1) {
    if (lineas[i].trim().startsWith("[")) {
      fin = i;
      break;
    }
  }
  return { inicio, fin };
}

export function construirEntradaDesktop(e: EntradaDesktop): string {
  const queridas: Array<[string, string]> = [
    ["Type", "Application"],
    ["Name", NOMBRE_APP],
    ["Comment", COMENTARIO],
    ["Exec", `${e.exec.trim()} %U`],
    ["Icon", ID_ICONO],
    ["Terminal", "false"],
    ["Categories", CATEGORIAS],
    ["StartupNotify", "true"],
    ["StartupWMClass", CLASE_WM],
  ];
  const texto = (e.existente ?? "").replace(/\r\n?/g, "\n");
  const lineas = texto.split("\n");
  const seccion = e.existente ? seccionDesktop(lineas) : null;
  if (!seccion) {
    return ["[Desktop Entry]", ...queridas.map(([c, v]) => `${c}=${v}`), ""].join("\n");
  }
  const claves = clavesDelEscritorio(lineas.slice(seccion.inicio + 1, seccion.fin));
  const nuevas = [...lineas];
  let insertarEn = seccion.fin;
  for (const [clave, valor] of queridas) {
    const relativa = claves.get(clave);
    if (relativa === undefined) {
      nuevas.splice(insertarEn, 0, `${clave}=${valor}`);
      insertarEn += 1;
      continue;
    }
    const indice = seccion.inicio + 1 + relativa;
    const actual = nuevas[indice].slice(nuevas[indice].indexOf("=") + 1).trim();
    const reemplazar = clave === "Exec" ? !e.execVigente : actual === "";
    if (reemplazar) nuevas[indice] = `${clave}=${valor}`;
  }
  return nuevas.join("\n");
}

export function decidirVentanaTrasReinicio(e: EstadoRearranque, version?: string | null): DecisionRearranque {
  if (e.pidioLaPersona || e.ventanaVisible) {
    return { mostrarVentana: true, dejarBandeja: true };
  }
  if (e.arranqueAutomatico && e.segundoPlanoActivo) {
    const sufijo = version ? ` a la ${version}` : "";
    return {
      mostrarVentana: false,
      dejarBandeja: true,
      aviso: `StarSeed OS se actualizó${sufijo}`,
    };
  }
  return { mostrarVentana: true, dejarBandeja: true };
}

export function argumentosDeRearranque(
  argumentos: readonly string[],
  decision: DecisionRearranque,
): string[] {
  if (!decision.mostrarVentana) return [...argumentos];
  return argumentos.filter((a) => a !== "--segundo-plano");
}

export function rutasDeIcono(home: string): Array<{ tamano: number; ruta: string }> {
  return TAMANOS_ICONO.map((tamano) => ({
    tamano,
    ruta: `${home}/.local/share/icons/hicolor/${tamano}x${tamano}/apps/${ID_ICONO}.png`,
  }));
}

export function rutaPixmap(home: string): string {
  return `${home}/.local/share/pixmaps/${ID_ICONO}.png`;
}

export function rutaDesktop(home: string): string {
  return `${home}/.local/share/applications/${ID_ICONO}.desktop`;
}

/** Comando que la dirección ejecuta por SSH en la Maggabox para comprobar la clase WM. */
export function comandoVerificacion(): string {
  return `xprop -name "${NOMBRE_APP}" WM_CLASS; wmctrl -lx | grep -i starseed`;
}
