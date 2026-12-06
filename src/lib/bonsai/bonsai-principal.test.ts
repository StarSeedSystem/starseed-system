import { describe, it, expect } from "vitest";
import { createBonsai, addTask } from "./bonsai-principal";

describe("Bonsai Principal", () => {
  it("debería crear un estado inicial", () => {
    const config = { modelName: "Bonsai-2.5-27B", maxConcurrentTasks: 2 };
    const state = createBonsai(config);
    expect(state.config.modelName).toBe("Bonsai-2.5-27B");
  });

  it("debería añadir una tarea correctamente", () => {
    const config = { modelName: "Bonsai-2.5-27B", maxConcurrentTasks: 2 };
    const state = createBonsai(config);
    addTask(state, { id: "1", payload: "test" });
    expect(state.activeTasks.has("1")).toBe(true);
  });
});
