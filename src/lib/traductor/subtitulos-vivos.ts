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
  private subtitulos: Record<number, Subtitulo> = {};
  private siguienteId = 0;
  private maxVisibles: number;
  private minCaracteresParcial: number;

  constructor(
    private traducir: (texto: string) => Promise<string>,
    opciones?: { maxVisibles?: number; minCaracteresParcial?: number }
  ) {
    this.maxVisibles = opciones?.maxVisibles ?? 3;
    this.minCaracteresParcial = opciones?.minCaracteresParcial ?? 12;
  }

  alFragmento(f: FragmentoVoz): void {
    if (f.final) {
      if (!this.subtitulos[f.id]) {
        this.subtitulos[f.id] = {
          id: f.id,
          original: f.texto,
          traducido: null,
          estado: "listo",
          t: f.t,
        };
      } else {
        this.subtitulos[f.id].original = f.texto;
      }
    } else {
      if (!this.subtitulos[f.id]) {
        this.subtitulos[f.id] = {
          id: f.id,
          original: f.texto,
          traducido: null,
          estado: "parcial",
          t: f.t,
        };
      } else {
        this.subtitulos[f.id].original = f.texto;
        this.subtitulos[f.id].t = f.t;
      }
    }
  }

  tick(ahora: number): void {
    for (const id of Object.keys(this.subtitulos).map(Number)) {
      const sub = this.subtitulos[id];
      if (sub && sub.estado === "parcial") {
        if (
          sub.original.length >= this.minCaracteresParcial ||
          ahora - (sub.t ?? 0) >= 700
        ) {
          sub.estado = "traduciendo";
          this.traducir(sub.original).then((res) => {
            if (this.subtitulos[id]) {
              this.subtitulos[id].traducido = res;
              this.subtitulos[id].estado = "listo";
            }
          }).catch(() => {
            if (this.subtitulos[id]) {
              this.subtitulos[id].traducido = null;
              this.subtitulos[id].estado = "error";
            }
          });
        }
      }
    }
  }

  visibles(): Subtitulo[] {
    const ids = Object.keys(this.subtitulos).map(Number).sort((a, b) => a - b);
    const ultimos = ids.slice(-this.maxVisibles);
    return ultimos.map((id) => this.subtitulos[id]!);
  }
}

export function partirSubtitulo(texto: string, max = 42): string[] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];

  const lineas: string[] = [];
  let lineaActual = "";

  for (const palabra of palabras) {
    const prueba = lineaActual ? `${lineaActual} ${palabra}` : palabra;
    if (prueba.length <= max) {
      lineaActual = prueba;
    } else {
      if (lineaActual) {
        lineas.push(lineaActual);
      }
      lineaActual = palabra;
    }
  }
  if (lineaActual) {
    lineas.push(lineaActual);
  }

  if (lineas.length <= 2) {
    return lineas;
  }

  const primera = lineas[0];
  const segunda = lineas.slice(1).join(" ");
  let segundaFormateada = segunda;
  if (segunda.length > max) {
    segundaFormateada = segunda.slice(0, max - 1).trim() + "…";
  }
  return [primera, segundaFormateada];
}