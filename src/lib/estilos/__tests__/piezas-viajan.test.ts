// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import "@/hooks/use-presets-inicio";
import { ESTILOS_MENU } from "../menus/catalogo";
import { guardarMenuPropio, leerMenusPropios } from "../menus/propios";
import { empaquetarPiezas, instalarPiezas } from "../piezas-tema";
import { normalizarSeleccion } from "../seleccion";
import { CATALOGO_ESTILOS } from "@/lib/widgets/estilos/catalogo";
import { guardarEstiloPropio, leerEstilosPropios } from "@/lib/widgets/estilos/almacen";

beforeEach(() => localStorage.clear());

it("los estilos de widget y de menú de la persona viajan en su tema y se instalan en otro aparato", () => {
  const w = guardarEstiloPropio({ ...CATALOGO_ESTILOS[0], id: "nuevo", nombre: "Mi widget" });
  const m = guardarMenuPropio({ ...ESTILOS_MENU[0], nombre: "Mi menú" });
  if (!w.ok || !m) throw new Error("no se guardaron");
  const seleccion = normalizarSeleccion({ widgets: { porDefecto: w.estilo.id }, menus: { todos: m.id } });
  expect(seleccion).toMatchObject({ widgets: { porDefecto: w.estilo.id }, menus: { todos: m.id } });
  const piezas = JSON.parse(JSON.stringify(empaquetarPiezas(seleccion ?? {})));

  localStorage.clear();
  expect(leerEstilosPropios()).toHaveLength(0);
  instalarPiezas(piezas);
  expect(leerEstilosPropios().map((e) => e.nombre)).toEqual(["Mi widget"]);
  expect(leerMenusPropios().map((e) => e.nombre)).toEqual(["Mi menú"]);
});
