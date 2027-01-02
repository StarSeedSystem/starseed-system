/** Base de datos en memoria con lo justo de Supabase para probar el cifrado de punta a punta. */
type Fila = Record<string, unknown>;

export const tablas: Record<string, Fila[]> = {};
export const red: { caida: boolean; fallaLeer?: string } = { caida: false };
/** Se llama justo antes de cada UPDATE: sirve para simular otra neurona escribiendo a la vez. */
export const antesDeActualizar: { fn: null | ((tabla: string, cambios: Fila) => void) } = { fn: null };
let reloj = 0;
let ids = 0;

export function reiniciarBase(): void {
  for (const k of Object.keys(tablas)) delete tablas[k];
  tablas.brains = [];
  tablas.brain_memory_files = [];
  red.caida = false;
  red.fallaLeer = undefined;
  antesDeActualizar.fn = null;
}

const copia = <T,>(x: T): T => structuredClone(x);
/** Como jsonb: los campos de un objeto vuelven en otro orden. */
const jsonb = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(jsonb)
    : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.length - b.length || a.localeCompare(b)).map(([k, v]) => [k, jsonb(v)]))
      : x;

class Consulta {
  private filtros: ((f: Fila) => boolean)[] = [];
  private accion: "leer" | "poner" | "cambiar" | "borrar" = "leer";
  private datos: Fila[] = [];
  private unaSola = false;
  constructor(private tabla: string) {}
  select() { return this; }
  order() { return this; }
  limit() { return this; }
  eq(c: string, v: unknown) { this.filtros.push((f) => f[c] === v); return this; }
  is(c: string, v: unknown) { this.filtros.push((f) => (f[c] ?? null) === v); return this; }
  in(c: string, v: unknown[]) { this.filtros.push((f) => v.includes(f[c])); return this; }
  update(d: Fila) { this.accion = "cambiar"; this.datos = [d]; return this; }
  delete() { this.accion = "borrar"; return this; }
  upsert(d: Fila | Fila[]) { this.accion = "poner"; this.datos = Array.isArray(d) ? d : [d]; return this; }
  insert(d: Fila | Fila[]) { return this.upsert(d); }
  abortSignal() { return this; }
  single() { this.unaSola = true; return this; }
  maybeSingle() { this.unaSola = true; return this; }
  then<R>(ok: (r: { data: unknown; error: unknown }) => R) { return Promise.resolve(this.ejecutar()).then(ok); }

  private ejecutar() {
    if (red.caida) return { data: null, error: { message: "sin red" } };
    if (this.accion === "leer" && red.fallaLeer === this.tabla) return { data: null, error: { message: "sin red" } };
    const t = (tablas[this.tabla] ??= []);
    if (this.accion === "cambiar") antesDeActualizar.fn?.(this.tabla, this.datos[0]);
    let salen = t.filter((f) => this.filtros.every((p) => p(f)));
    if (this.accion === "cambiar") for (const f of salen) Object.assign(f, jsonb(copia(this.datos[0])));
    if (this.accion === "borrar") tablas[this.tabla] = t.filter((f) => !salen.includes(f));
    if (this.accion === "poner") {
      salen = this.datos.map((d) => {
        const previa = t.find((f) => f.id === d.id && d.id);
        const fila = previa ?? { id: `m${++ids}`, updated_at: `t${++reloj}` };
        Object.assign(fila, jsonb(copia(d)));
        if (!previa) t.push(fila);
        return fila;
      });
    }
    return { data: copia(this.unaSola ? (salen[0] ?? null) : salen), error: null };
  }
}

export const clienteFalso = {
  from: (t: string) => new Consulta(t),
  auth: {
    getUser: async () => ({ data: { user: { id: "yo" } }, error: null }),
    getSession: async () => ({ data: { session: { user: { id: "yo" } } }, error: null }),
  },
};
