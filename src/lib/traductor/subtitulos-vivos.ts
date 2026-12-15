export interface FragmentoVoz {
  id: number;
  texto: string;
  final: boolean;
  t: number;
}

export interface Subtitulo {
  id: number;
  original: string;
  traducido: string | null;
  estado: "parcial" | "traduciendo" | "listo" | "error";
  t: number;
}

export class ColaSubtitulos {
  private traducir: (texto: string) => Promise<string>;
  private maxVisibles: number;
  private minCaracteresParcial: number;
  private subtitulos: Map<number, Subtitulo> = new Map();
  private traduccionesEnVuelo = 0;
  private colaTraduccion: number[] = [];

  constructor(
    traducir: (texto: string) => Promise<string>,
    opciones: { maxVisibles?: number; minCaracteresParcial?: number } = {}
  ) {
    this.traducir = traducir;
    this.maxVisibles = opciones.maxVisibles ?? 3;
    this.minCaracteresParcial = opciones.minCaracteresParcial ?? 12;
  }

  private ultimaActualizacion: Map<number, number> = new Map();

  private async procesarCola() {
    if (this.traduccionesEnVuelo >= 2 || this.colaTraduccion.length === 0) return;

    const id = this.colaTraduccion.shift()!;
    const subtitulo = this.subtitulos.get(id);
    if (!subtitulo) return;

    this.traduccionesEnVuelo++;
    try {
      subtitulo.traducido = await this.traducir(subtitulo.original);
      subtitulo.estado = "listo";
    } catch {
      subtitulo.estado = "error";
    } finally {
      this.traduccionesEnVuelo--;
      this.procesarCola();
    }
  }

  alFragmento(f: FragmentoVoz): void {
    const actual = this.subtitulos.get(f.id) || {
      id: f.id,
      original: "",
      traducido: null,
      estado: "parcial",
      t: f.t,
    };
    actual.original = f.texto;
    this.ultimaActualizacion.set(f.id, f.t);

    if (f.final) {
      if (actual.estado === "parcial") {
        actual.estado = "traduciendo";
        this.colaTraduccion.push(actual.id);
      }
    }
    this.subtitulos.set(f.id, actual);
    this.procesarCola();
  }

  tick(ahora: number): void {
    for (const id of Array.from(this.subtitulos.keys())) {
      const subtitulo = this.subtitulos.get(id)!;
      if (
        subtitulo.estado === "parcial" &&
        subtitulo.original.length >= this.minCaracteresParcial &&
        ahora - (this.ultimaActualizacion.get(id) || 0) >= 700
      ) {
        subtitulo.estado = "traduciendo";
        this.colaTraduccion.push(id);
        this.procesarCola();
      }
    }
  }

  visibles(): Subtitulo[] {
    const todos = Array.from(this.subtitulos.values()).sort((a, b) => a.id - b.id);
    return todos.slice(Math.max(0, todos.length - this.maxVisibles));
  }

  async alTerminar(): Promise<void> {
    while (this.colaTraduccion.length > 0 || this.traduccionesEnVuelo > 0) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}

export function partirSubtitulo(texto: string, max = 42): string[] {
  const palabras = texto.split(" ");
  const lineas: string[] = [];
  let lineaActual = "";

  for (const palabra of palabras) {
    if ((lineaActual + " " + palabra).trim().length <= max) {
      lineaActual = (lineaActual + " " + palabra).trim();
    } else {
      lineas.push(lineaActual);
      lineaActual = palabra;
      if (lineas.length === 2) {
        lineas[1] = lineas[1].substring(0, max - 3) + "...";
        return lineas;
      }
    }
  }
  if (lineaActual) lineas.push(lineaActual);
  return lineas.slice(0, 2);
}
