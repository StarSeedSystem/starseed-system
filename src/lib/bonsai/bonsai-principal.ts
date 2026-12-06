/**
 * Bonsai 2.5 27B: Modelo principal de Astraura.
 * Implementación robusta para manejo de tareas concurrentes.
 */

export interface BonsaiConfig {
  modelName: string;
  maxConcurrentTasks: number;
}

export interface Task {
  id: string;
  payload: string;
}

export interface BonsaiState {
  activeTasks: Map<string, Task>;
  config: BonsaiConfig;
}

export function createBonsai(config: BonsaiConfig): BonsaiState {
  return {
    activeTasks: new Map(),
    config,
  };
}

export function addTask(state: BonsaiState, task: Task): void {
  if (state.activeTasks.size >= state.config.maxConcurrentTasks) {
    throw new Error("Límite de tareas concurrentes alcanzado");
  }
  state.activeTasks.set(task.id, task);
}
