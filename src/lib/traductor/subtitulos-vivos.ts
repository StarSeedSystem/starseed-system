import { FragmentoVoz, Subtitulo } from "./subtitulos-vivos";

export function partirSubtitulo(texto: string, max = 42): string[] {
  const palabras = texto.trim().split(/\s+/)
  if (palabras.length === 0 || palabras[0] === "") return []

  const lineas: string[] = []
  let lineaActual = ""

  for (const palabra of palabras) {
    const prueba = lineaActual ? `${lineaActual} ${palabra}` : palabra
    if (prueba.length <= max) {
      lineaActual = prueba
    } else {
      if (lineaActual) lineas.push(lineaActual)
      lineaActual = palabra
    }
    if (lineas.length >= 2) break
  }
  if (lineaActual && lineas.length < 2) {
    lineas.push(lineaActual)
  }

  if (lineas.length > 2) {
    const primera = lineas[0]
    const segunda = lineas[1].slice(0, Math.max(0, max - 1)) + "…"
    return [primera, segunda]
  }

  const totalUsadas = lineas.join(" ").split(/\s+/).length
  if (totalUsadas < palabras.length && lineas.length === 2) {
    lineas[1] = lineas[1].slice(0, Math.max(0, max - 1)) + "…"
  }

  return lineas
}

export class ColaSubtitulos {
  private traducir: (texto: string) => Promise<string>
  private maxVisibles: number
  private minCaracteresParcial: number
  private subs: Map<number, Subtitulo> = new Map()
  private ultimoT: Map<number, { texto: string; t: number }> = new Map()
  private enVuelo = 0
  private colaTraduccion: Array<{ id: number; texto: string }> = []
  private promesasEnCurso: Set<Promise<void>> = new Set()

  constructor(
    traducir: (texto: string) => Promise<string>,
    opciones?: { maxVisibles?: number; minCaracteresParcial?: number }
  ) {
    this.traducir = traducir
    this.maxVisibles = opciones?.maxVisibles ?? 3
    this.minCaracteresParcial = opciones?.minCaracteresParcial ?? 12
  }

  alFragmento(f: FragmentoVoz): void {
    let sub = this.subs.get(f.id)
    if (!sub) {
      sub = {
        id: f.id,
        original: f.texto,
        traducido: null,
        estado: "parcial",
        t: f.t,
      }
      this.subs.set(f.id, sub)
    } else {
      if (sub.estado === "parcial") {
        sub.original = f.texto
      }
      sub.t = f.t
    }

    if (f.final) {
      if (sub.estado === "parcial" || sub.estado === "traduciendo") {
        sub.original = f.texto
        this.iniciarTraduccion(f.id, f.texto)
      }
    } else {
      this.ultimoT.set(f.id, { texto: f.texto, t: f.t })
    }
  }

  tick(ahora: number): void {
    const keys = Array.from(this.ultimoT.keys())
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i]
      const info = this.ultimoT.get(id)
      const sub = this.subs.get(id)
      if (sub && info && sub.estado === "parcial") {
        if (info.texto.length >= this.minCaracteresParcial && ahora - info.t >= 700) {
          this.iniciarTraduccion(id, info.texto)
          this.ultimoT.delete(id)
        }
      }
    }
  }

  private iniciarTraduccion(id: number, texto: string): void {
    const sub = this.subs.get(id)
    if (!sub) return
    if (sub.estado === "listo" || sub.estado === "error" || (sub.estado === "traduciendo" && sub.original === texto)) {
      return
    }

    sub.estado = "traduciendo"
    sub.original = texto

    this.colaTraduccion.push({ id, texto })
    this.procesarCola()
  }

  private procesarCola(): void {
    while (this.enVuelo < 2 && this.colaTraduccion.length > 0) {
      const item = this.colaTraduccion.shift()
      if (!item) break

      this.enVuelo++
      const p = (async () => {
        try {
          const res = await this.traducir(item.texto)
          const sub = this.subs.get(item.id)
          if (sub) {
            sub.traducido = res
            sub.estado = "listo"
          }
        } catch {
          const sub = this.subs.get(item.id)
          if (sub) {
            sub.traducido = null
            sub.estado = "error"
          }
        } finally {
          this.enVuelo--
          this.promesasEnCurso.delete(p)
          this.procesarCola()
        }
      })()
      this.promesasEnCurso.add(p)
    }
  }

  visibles(): Subtitulo[] {
    const arr = Array.from(this.subs.values())
    arr.sort((a, b) => a.id - b.id)
    return arr.slice(-this.maxVisibles)
  }

  async alTerminar(): Promise<void> {
    while (this.colaTraduccion.length > 0 || this.enVuelo > 0 || this.promesasEnCurso.size > 0) {
      await Promise.all(Array.from(this.promesasEnCurso))
      await new Promise(r => setTimeout(r, 10))
    }
  }
}
