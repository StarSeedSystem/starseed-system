export interface Resaltado {
  id: string;
  texto: string;
  antes: string;
  despues: string;
  color: "amarillo" | "verde" | "azul" | "rosa";
  t: number;
}

export interface DatosResaltadoOpcional {
  texto: string;
  antes: string;
  despues: string;
  color: "amarillo" | "verde" | "azul" | "rosa";
  esClave?: boolean;
  editable?: boolean;
}

const CLAVE = "starseed.seleccion.resaltados.v1";
const TOPE_TEXTO = 300;
const TOPE_CONTEXTO = 40;
const TOPE_RUTA = 200;
const TOPE_RUTAS = 50;

interface Almacenamiento {
  getItem: (clave: string) => string | null;
  setItem: (clave: string, valor: string) => void;
  removeItem: (clave: string) => void;
}

function hashEstable(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generarId(ruta: string, texto: string, antes: string): string {
  const contenido = `${ruta}|${texto}|${antes}`;
  const hash = hashEstable(contenido);
  return hash.toString(36);
}

function recortar(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  return texto.slice(0, max);
}

export function leerResaltados(almacen: Almacenamiento, ruta: string): Resaltado[] {
  try {
    const crudo = almacen.getItem(CLAVE);
    if (!crudo) return [];
    const guardados: Record<string, Resaltado[]> = JSON.parse(crudo);
    return guardados[ruta] ?? [];
  } catch {
    return [];
  }
}

export function agregarResaltado(
  almacen: Almacenamiento,
  ruta: string,
  datos: DatosResaltadoOpcional,
  ahora: number,
): boolean {
  const texto = datos.texto.trim();
  if (texto.length === 0) return false;
  if (datos.esClave === true) return false;
  if (datos.editable === true) return false;

  const textoRecortado = recortar(texto, TOPE_TEXTO);
  const antesRecortado = recortar(datos.antes, TOPE_CONTEXTO);
  const despuesRecortado = recortar(datos.despues, TOPE_CONTEXTO);

  const id = generarId(ruta, textoRecortado, antesRecortado);

  let guardados: Record<string, Resaltado[]> = {};
  try {
    const crudo = almacen.getItem(CLAVE);
    if (crudo) {
      guardados = JSON.parse(crudo);
    }
  } catch {
    guardados = {};
  }

  const existentes = guardados[ruta] ?? [];
  if (existentes.some((r) => r.id === id)) return false;

  const nuevo: Resaltado = {
    id,
    texto: textoRecortado,
    antes: antesRecortado,
    despues: despuesRecortado,
    color: datos.color,
    t: ahora,
  };

  const actualizados = [...existentes, nuevo];
  guardados[ruta] = actualizados;

  if (Object.keys(guardados).length > TOPE_RUTAS) {
    const entradas = Object.entries(guardados)
      .map(([r, resaltados]) => ({ ruta: r, masViejo: Math.min(...resaltados.map((rs) => rs.t)) }))
      .sort((a, b) => a.masViejo - b.masViejo);
    const viejaRuta = entradas[0]?.ruta;
    if (viejaRuta) {
      delete guardados[viejaRuta];
    }
  }

  const deRuta = guardados[ruta];
  if (deRuta && deRuta.length > TOPE_RUTA) {
    const ordenados = deRuta.sort((a, b) => a.t - b.t);
    guardados[ruta] = ordenados.slice(1);
  }

  try {
    almacen.setItem(CLAVE, JSON.stringify(guardados));
  } catch {
    // Almacén lleno o inaccesible, no propagar error
  }

  return true;
}

export function quitarResaltado(almacen: Almacenamiento, ruta: string, id: string): void {
  try {
    const crudo = almacen.getItem(CLAVE);
    if (!crudo) return;
    const guardados: Record<string, Resaltado[]> = JSON.parse(crudo);
    const actual = guardados[ruta];
    if (!actual) return;
    const filtrados = actual.filter((r) => r.id !== id);
    if (filtrados.length === 0) {
      delete guardados[ruta];
    } else {
      guardados[ruta] = filtrados;
    }
    almacen.setItem(CLAVE, JSON.stringify(guardados));
  } catch {
    // JSON corrupto o almacén que lanza → se trata como vacío
  }
}

export function limpiarRuta(almacen: Almacenamiento, ruta: string): void {
  try {
    const crudo = almacen.getItem(CLAVE);
    if (!crudo) return;
    const guardados: Record<string, Resaltado[]> = JSON.parse(crudo);
    delete guardados[ruta];
    almacen.setItem(CLAVE, JSON.stringify(guardados));
  } catch {
    // JSON corrupto o almacén que lanza → se trata como vacío
  }
}