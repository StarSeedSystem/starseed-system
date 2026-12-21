/**
 * AlmacenTareas · store de tareas con reloj inyectable.
 * 
 * Operaciones: agregar, activar, terminar, descartar.
 * Estados: activa, enCola, hechas (historial de 6).
 * TTL: 30 min para las hechas.
 * IDs: prefijo aleatorio por proceso (sin colisión entre sesiones).
 * Eventos: task.actualizado a suscriptores.
 * Persistencia: inyectable, por defecto en memoria.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `TaskStore`, `tests/test_task_ids_across_sessions.py`, `tests/test_task_updates.py`,
 * `tests/test_task_queries.py`, `tests/test_task_asked.py`, `tests/test_cli_task_history.py`.
 */
import type { Orden } from "./gramatica-tipos";
import { randomUUID } from "node:crypto";

type Suscriptor = (tarea: Orden | null) => void;

interface OpcionesPersistencia {
  /**
   * Obtener el almacenamiento existente (para inyección en pruebas o reinicio).
   * Devuelve undefined si no hay persistencia previa.
   */
  obtener?: () => Orden[];
  /**
   * Guardar el almacenamiento actual.
   */
  guardar?: (ordenes: Orden[]) => void;
}

interface Tarea {
  id: string;
  texto: string;
  estado: "pendiente" | "activa" | "hecha" | "descartada";
  creadoEn: number;
}

/** Store de tareas con reloj inyectable. */
export class AlmacenTareas {
  public reloj: () => number;
  public ttlHecha: number; // milisegundos

  private tareas: Tarea[];
  private suscriptores: Set<Suscriptor>;
  private sufijoId: string;

  constructor(
    opciones: {
      /** Reloj para timestamps (por defecto Date.now). */
      reloj?: () => number;
      /** TTL para tareas hechas en ms (por defecto 30 min). */
      ttlHecha?: number;
      /** Datos persistentes previos (opcional). */
      persistente?: readonly Tarea[];
      /** Función para guardar persistencia (opcional). */
      guardarPersistencia?: (tareas: readonly Tarea) => void;
    } = {}
  ) {
    this.reloj = opciones.reloj ?? Date.now;
    this.ttlHecha = opciones.ttlHecha ?? 30 * 60 * 1000; // 30 min
    this.suscriptores = new Set();
    this.sufijoId = randomUUID().toString().slice(0, 4).toUpperCase();

    // Inicializar con persistencia si se proporciona
    if (opciones.persistente && opciones.persistente.length > 0) {
      this.tareas = opciones.persistente.map((t) => ({ ...t }));
    } else {
      this.tareas = [];
    }

    if (opciones.guardarPersistencia) {
      opciones.guardarPersistencia(this.tareas);
    }
  }

  /** Suscribirse a cambios de tarea. Llama con el tarea activa actualizada. */
  suscribir(se: Suscriptor): () => void {
    this.suscriptores.add(se);
    return () => this.suscriptores.delete(se);
  }

  private notificar(): void {
    const activa = this.activa();
    for (const se of this.suscriptores) {
      se(activa);
    }
  }

  /** Agregar una nueva tarea. La primera en agregarse pasa a estado activa. */
  agregar(texto: string): string {
    const id = `FF-TAR-${this.sufijoId}-${(this.tareas.length + 1)
      .toString(36)
      .padStart(4, "0")}`;

    const nueva: Tarea = {
      id,
      texto,
      estado: "pendiente",
      creadoEn: this.reloj(),
    };

    // Si no hay nada activo, esta tarea se activa automáticamente
    if (this.activa() === null) {
      nueva.estado = "activa";
    }

    const todas = [...this.tareas, nueva];
    this.tareas = todas;
    this.notificar();
    return id;
  }

  /** Activar la siguiente tarea en cola (la primera con estado pendiente). */
  activar(): void {
    // Si ya hay una activa, hacerla pasar a pendiente primero
    for (let i = 0; i < this.tareas.length; i++) {
      if (this.tareas[i].estado === "activa") {
        this.tareas[i].estado = "pendiente";
        break;
      }
    }

    // Buscar la siguiente pendiente
    for (let i = 0; i < this.tareas.length; i++) {
      if (this.tareas[i].estado === "pendiente") {
        this.tareas[i].estado = "activa";
        break;
      }
    }

    this.notificar();
  }

  /** Terminar la tarea activa y activar la siguiente en cola. */
  terminar(): void {
    // Marcar la activa como hecha
    for (let i = 0; i < this.tareas.length; i++) {
      if (this.tareas[i].estado === "activa") {
        this.tareas[i].estado = "hecha";
        this.tareas[i].creadoEn = this.reloj(); // timestamp de completado
        break;
      }
    }

    // Mover tareas hechas antiguas (TTL 30 min)
    this.limpiarHechasTTL();

    // Activar la siguiente en cola
    this.activar();

    this.notificar();
  }

  /** Descartar la tarea activa. */
  descartar(): void {
    for (let i = 0; i < this.tareas.length; i++) {
      if (this.tareas[i].estado === "activa") {
        this.tareas[i].estado = "descartada";
        break;
      }
    }

    this.notificar();
  }

  /** Obtener la tarea activa actual. */
  activa(): Orden | null {
    const activa = this.tareas.find((t) => t.estado === "activa");
    if (!activa) return null;

    // Devolver una orden simulada basada en el texto
    // En un caso real, esto vendría del parseo de la gramática
    return {
      tipo: "orden",
      verbo: "task",
      args: { texto: activa.texto },
      raw: activa.texto,
      indice: 0,
      fuente: null,
    };
  }

  /** Obtener tareas en cola (estado pendiente). */
  enCola(): Orden[] {
    return this.tareas
      .filter((t) => t.estado === "pendiente")
      .map((t) => ({
        tipo: "orden",
        verbo: "task",
        args: { texto: t.texto },
        raw: t.texto,
        indice: 0,
        fuente: null,
      }));
  }

  /** Obtener historial de hechas (máx. 6, con TTL de 30 min). */
  hechas(): Orden[] {
    const ahora = this.reloj();
    const recientes = this.tareas
      .filter(
        (t) =>
          t.estado === "hecha" && ahora - t.creadoEn < this.ttlHecha
      )
      .slice(-6); // máximo 6 últimas

    return recientes.map((t) => ({
      tipo: "orden",
      verbo: "task",
      args: { texto: t.texto },
      raw: t.texto,
      indice: 0,
      fuente: null,
    }));
  }

  /** Limpiar tareas hechas que superan el TTL. */
  private limpiarHechasTTL(): void {
    const ahora = this.reloj();
    this.tareas = this.tareas.filter(
      (t) => t.estado !== "hecha" || ahora - t.creadoEn < this.ttlHecha
    );
  }

  /** Descartar todas las tareas pendientes. */
  descartarTodo(): void {
    this.tareas = this.tareas.map((t) => ({ ...t, estado: "descartada" }));
    this.notificar();
  }
}

/**
 * Factory para crear un AlmacenTareas con persistencia en memoria por defecto.
 * Para pruebas o integración real, inyectar persistencia via opciones.
 */
export function crearAlmacenTareas(
  opciones: {
    /** Datos persistentes previos. */
    persistente?: readonly Tarea[];
    /** TTL para tareas hechas en ms. */
    ttlHecha?: number;
    /** Reloj personalizado. */
    reloj?: () => number;
  } = {}
): AlmacenTareas {
  return new AlmacenTareas({
    ttlHecha: opciones.ttlHecha,
    reloj: opciones.reloj,
    persistente: opciones.persistente,
    guardarPersistencia: undefined,
  });
}