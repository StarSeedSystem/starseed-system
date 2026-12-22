/**
 * Tareas del control directo: una activa, una cola y un historial corto de hechas.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `TaskStore`.
 * Escrito desde la descripción del encargo: falta cotejarlo con el original.
 *
 * Las tareas son de esta neurona. Sincronizarlas por cuenta queda para después.
 */

export interface Tarea {
  /** Numérico: la gramática solo admite `task activate ID` y `task done ID` con cifras. */
  id: number;
  texto: string;
  estado: "activa" | "cola" | "hecha";
  /** Momento en que se terminó; `null` si sigue pendiente. */
  hechaEn: number | null;
}

export interface EventoTareas { tipo: "task.updated"; activa: Tarea | null; enCola: Tarea[]; hechas: Tarea[] }
export interface PersistenciaTareas { cargar(): Tarea[]; guardar(tareas: Tarea[]): void }

/** `azar` da [0, 1) para el prefijo de los ids. Sin `persistencia`, las tareas viven solo en memoria. */
export interface OpcionesTareas { reloj?: () => number; azar?: () => number; persistencia?: PersistenciaTareas }

export const MAX_HECHAS = 6;
export const TTL_HECHAS_MS = 30 * 60_000;

export class AlmacenTareas {
  /** El orden del arreglo es el orden de la cola; las hechas van por orden de terminación. */
  private tareas: Tarea[];
  private siguiente: number;
  private readonly reloj: () => number;
  private readonly persistencia?: PersistenciaTareas;
  private readonly suscriptores = new Set<(evento: EventoTareas) => void>();

  constructor({ reloj = Date.now, azar = Math.random, persistencia }: OpcionesTareas = {}) {
    this.reloj = reloj;
    this.persistencia = persistencia;
    this.tareas = (persistencia?.cargar() ?? []).map((t) => ({ ...t }));
    // Prefijo aleatorio de 6 cifras + contador de 3: no choca con los ids de otra sesión.
    this.siguiente = (100_000 + Math.floor(azar() * 900_000)) * 1000 + 1;
  }

  suscribir(oyente: (evento: EventoTareas) => void): () => void {
    this.suscriptores.add(oyente);
    return () => void this.suscriptores.delete(oyente);
  }

  activa(): Tarea | null { return this.copias("activa")[0] ?? null; }
  enCola(): Tarea[] { return this.copias("cola"); }

  hechas(): Tarea[] {
    this.podar();
    return this.copias("hecha");
  }

  agregar(texto: string): Tarea | null {
    const limpio = texto.trim();
    if (!limpio) return null;
    const tarea: Tarea = { id: this.siguiente++, texto: limpio, estado: "cola", hechaEn: null };
    this.tareas.push(tarea);
    this.publicar();
    return { ...tarea };
  }

  /** Pone una tarea en cola como activa; la que estaba activa vuelve al frente de la cola. */
  activar(id: number): boolean {
    const tarea = this.pendiente(id);
    if (!tarea) return false;
    const anterior = this.tareas.find((t) => t.estado === "activa" && t !== tarea);
    if (anterior) {
      anterior.estado = "cola";
      this.tareas = [anterior, ...this.tareas.filter((t) => t !== anterior)];
    }
    tarea.estado = "activa";
    this.publicar();
    return true;
  }

  /** Sin `id`, termina la activa. */
  terminar(id = this.activa()?.id): boolean {
    const tarea = this.pendiente(id);
    if (!tarea) return false;
    tarea.estado = "hecha";
    tarea.hechaEn = this.reloj();
    this.tareas = [...this.tareas.filter((t) => t !== tarea), tarea];
    this.publicar();
    return true;
  }

  /** Quita una tarea pendiente sin pasarla al historial. */
  descartar(id = this.activa()?.id): boolean {
    const tarea = this.pendiente(id);
    if (!tarea) return false;
    this.tareas = this.tareas.filter((t) => t !== tarea);
    this.publicar();
    return true;
  }

  private pendiente = (id?: number) => this.tareas.find((t) => t.id === id && t.estado !== "hecha");
  private copias = (estado: Tarea["estado"]) => this.tareas.filter((t) => t.estado === estado).map((t) => ({ ...t }));

  private podar(): void {
    const limite = this.reloj() - TTL_HECHAS_MS;
    const vivas = this.tareas.filter((t) => t.estado === "hecha" && (t.hechaEn ?? 0) > limite);
    const historial = new Set(vivas.slice(-MAX_HECHAS));
    this.tareas = this.tareas.filter((t) => t.estado !== "hecha" || historial.has(t));
  }

  private publicar(): void {
    if (!this.tareas.some((t) => t.estado === "activa")) {
      const primera = this.tareas.find((t) => t.estado === "cola");
      if (primera) primera.estado = "activa";
    }
    this.podar();
    this.persistencia?.guardar(this.tareas.map((t) => ({ ...t })));
    for (const oyente of this.suscriptores) {
      oyente({ tipo: "task.updated", activa: this.activa(), enCola: this.enCola(), hechas: this.copias("hecha") });
    }
  }
}

/** Las tareas de esta neurona: las comparten sus sesiones y la caja del orbe (en memoria; sin sincronizar por cuenta). */
export const TAREAS_NEURONA = new AlmacenTareas();
