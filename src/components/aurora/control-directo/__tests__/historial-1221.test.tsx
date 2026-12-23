/**
 * FRE1221F · historial del control directo (FF-APP-80..84).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ajustesPorDefecto } from "@/lib/control-directo/perfil";
import { AlmacenRegistro, type BackendRegistro } from "@/lib/control-directo/registro-almacen";
import type { RegistroSesion } from "@/lib/control-directo/repetir";
import { HistorialControl } from "../historial";

/** Con forma de clave; se monta al ejecutar para no dejarla escrita. */
const CLAVE_FALSA = ["sk", "-proj-", "Ab3dE9fGh2".repeat(4)].join("");

function memoria(): BackendRegistro {
  const m = new Map<string, unknown>();
  return {
    leer: async (k) => m.get(k),
    crear: async (k, v) => void m.set(k, v),
    escribir: async (k, v) => void m.set(k, v),
    borrar: async (k) => void m.delete(k),
    claves: async () => [...m.keys()],
  };
}

const RELOJES = { observacion: 11, transporte: 22, inferencia: 33, envio: 44, respuesta: null, retorno: null };
const lineasDe = (sesion: string, t: number) =>
  [
    { ev: "session", t, sesion, nota: CLAVE_FALSA },
    { ev: "line", t: t + 5, sesion, turno: 1, indice: 1, verbo: "click", veredicto: "permitir", origen: "planificador", ejecutada: false, simulada: true, relojes: RELOJES },
    { ev: "timing", t: t + 6, sesion, turno: 1, indice: 1, relojes: { ...RELOJES, respuesta: 55 } },
    { ev: "run_done", t: t + 2400, sesion, final: "done", tokens: null, costeUsd: null },
  ].map((e) => JSON.stringify(e));

async function montar(recordada?: (id: string) => RegistroSesion | null) {
  const almacen = new AlmacenRegistro({ historial: ajustesPorDefecto().historial, backend: memoria(), ahora: () => 100_000 });
  await almacen.guardar([...lineasDe("s1", 1000), ...lineasDe("s2", 50_000)]);
  render(<HistorialControl almacen={almacen} recordada={recordada} />);
  const lista = screen.getByRole("list", { name: "Sesiones" });
  await waitFor(() => expect(within(lista).getAllByRole("listitem")).toHaveLength(2));
  const abrir = async () => {
    fireEvent.click(within(lista).getAllByRole("button", { expanded: false })[0]);
    return screen.findByRole("table", { name: "Tiempos (ms)" });
  };
  return { almacen, lista, abrir };
}

afterEach(cleanup);

describe("HistorialControl", () => {
  it("lista las 2 sesiones y al abrir una enseña sus seis relojes", async () => {
    const { lista, abrir } = await montar();
    expect(within(lista).getAllByText(/Hecha · 2,4 s/)).toHaveLength(2);
    const tabla = await abrir();
    expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent).slice(1)).toEqual(["Observación", "Transporte", "Inferencia", "Envío", "Respuesta", "Retorno"]);
    expect(within(tabla).getAllByRole("cell").map((c) => c.textContent)).toEqual(["11", "22", "33", "44", "55", "—"]);
    expect((screen.getByRole("button", { name: "Repetir en ensayo" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("copia el registro sin la clave", async () => {
    const writeText = vi.fn(async (_t: string) => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await (await montar()).abrir();
    fireEvent.click(screen.getByRole("button", { name: "Copiar registro" }));
    await screen.findByText("Registro copiado, sin secretos.");
    expect(writeText.mock.calls[0][0]).toContain('"verbo":"click"');
    expect(writeText.mock.calls[0][0]).not.toContain(CLAVE_FALSA);
  });

  it("borrar la quita de la lista y del almacén", async () => {
    const { almacen, lista, abrir } = await montar();
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(within(lista).getAllByRole("listitem")).toHaveLength(1));
    expect((await almacen.listar()).map((s) => s.id)).toEqual(["s1"]);
  });

  it("repite en ensayo la sesión que sigue en memoria", async () => {
    const plan: RegistroSesion["plan"] = [{ turno: 1, indice: 1, linea: "click 10 10", origen: "planificador", veredicto: "permitir", ejecutada: false, simulada: true }];
    const { lista, abrir } = await montar((id) => (id === "s2" ? { peticion: "abre la biblioteca de sonidos", plan, final: "done", turnos: 1 } : null));
    expect(within(lista).getByText("abre la biblioteca de sonidos")).toBeTruthy();
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Repetir en ensayo" }));
    await screen.findByText("Ensayo terminado: no se ha tocado nada.");
    expect(screen.getByRole("list", { name: "Resultado del ensayo" }).textContent).toContain("click 10 10");
  });
});
