// @vitest-environment jsdom
/**
 * FPR1221F · Compartir solo una sección de StarSeed (FF-APP-71, FF-APP-74, FF-CFG-47 y FF-CAPN-01, parte web):
 * lo de fuera no entra en la tabla ni en el texto del cuadro, y ninguna orden actúa fuera de la sección.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "../bloqueo-agente";
import { ControladorControlUI } from "../control-ui";
import { ALMACEN_DOM } from "../ejecutor";
import { ajustesPorDefecto } from "../perfil";
import { crearPlanificadorFalso } from "../sesion";
import { focoDom, leerTablaDom, raizDeSeccion } from "../tabla-elementos";

const rectOriginal = HTMLElement.prototype.getBoundingClientRect;
const rectDe = (el: Element) => (el.getAttribute("data-r") || "0,0,0,0").split(",").map(Number);

/** Como `elementFromPoint` (jsdom no maqueta): el elemento más pequeño que contiene el punto. */
function elementoEn(x: number, y: number): Element | null {
  const bajo = Array.from(document.querySelectorAll("[data-r]")).filter((el) => {
    const [ex, ey, w, h] = rectDe(el);
    return x >= ex && x < ex + w && y >= ey && y < ey + h;
  });
  const area = (el: Element) => rectDe(el)[2] * rectDe(el)[3];
  return bajo.sort((a, b) => area(a) - area(b))[0] ?? null;
}

const PAGINA = `
  <button data-seccion="documentos" data-r="600,0,100,30">Pestaña</button>
  <nav aria-label="Dock secreto"><button id="fuera" data-r="600,100,100,40">Dock</button>
    <input id="campo-fuera" aria-label="Nota privada" value="cita del martes" data-r="600,200,100,40"></nav>
  <div role="dialog" aria-label="Cuenta de Ana"><p>Saldo privado</p>
    <section data-seccion="documentos" data-r="0,0,500,600">
      <button id="dentro" data-r="20,20,100,40">Abrir informe</button>
      <button id="icono" data-r="20,80,40,40"></button>
      <input id="campo-dentro" aria-label="Título" data-r="20,140,200,40">
    </section></div>
  <p id="flotante" data-r="200,300,80,20">Aviso flotante</p>`;

beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const [x, y, w, h] = rectDe(this);
    return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
  };
  document.body.innerHTML = PAGINA;
  ALMACEN_DOM.vaciar();
});

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = rectOriginal;
  document.body.innerHTML = "";
});

/** Una sesión de la interfaz con el ejecutor y la observación reales; devuelve el plan, lo que vio el modelo y los clics. */
async function correr(lineas: string[], privacidad: { compartir: "pantalla" | "seccion"; seccion: string | null }, modo: "conducir" | "ensayo" = "conducir") {
  const base = ajustesPorDefecto();
  const ajustes = { ...base, modo, conducirPermitido: true, primerUso: "elegido" as const, privacidad: { ...base.privacidad, ...privacidad } };
  const clics: string[] = [];
  const anotar = (e: Event) => clics.push((e.target as Element).id);
  document.body.addEventListener("click", anotar);
  const planificador = crearPlanificadorFalso([[...lineas, "done"]]);
  const c = new ControladorControlUI({
    leerAjustes: () => ajustes,
    guardarAjustes: () => ajustes,
    objetivo: () => null,
    extra: {
      planificador,
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
      compuerta: async (_a, ctx) => ({ ejecutar: true, modo: ctx.modo, requiereConfirmacion: false, veredicto: "permitir" }),
      bloqueos: crearRegistroBloqueos(),
      puertos: { mausbot: { puedeActuar: () => ({ ok: true }), anunciarAccion: vi.fn() }, dom: { elementoEn, resaltar: () => {} } },
    },
  });
  const r = await c.pedir("ordena las notas de esta semana");
  document.body.removeEventListener("click", anotar);
  return { r, clics, plan: r?.plan ?? [], visto: JSON.stringify(planificador.llamadas), estado: c.getSnapshot() };
}

const DOCUMENTOS = { compartir: "seccion" as const, seccion: "documentos" };

describe("tabla con raíz en una sección", () => {
  it("lo de fuera no aparece, ni como elemento ni como nombre o diálogo de un antecesor", () => {
    const raiz = raizDeSeccion("documentos");
    expect(raiz?.tagName).toBe("SECTION"); // la pestaña con el mismo `data-seccion` no es la sección
    const { entradas } = leerTablaDom({ raiz: raiz! });
    expect(entradas.map((e) => e.ref.id)).toEqual(["dentro", "icono", "campo-dentro"]);
    expect(JSON.stringify(entradas.map((e) => e.info))).not.toMatch(/Dock|Ana|Saldo|privad/);
  });

  it("sin raíz todo sigue igual: se ve lo de fuera y el diálogo entero", () => {
    const texto = JSON.stringify(leerTablaDom().entradas.map((e) => e.info));
    expect(texto).toMatch(/Dock/);
    expect(texto).toMatch(/Cuenta de Ana Saldo privado/);
  });

  it("el foco de fuera no se cuenta; una sección que no existe no da raíz", () => {
    document.getElementById("campo-fuera")!.focus();
    expect(focoDom().info?.value).toBe("cita del martes");
    expect(focoDom(raizDeSeccion("documentos")!)).toEqual({ info: null, propia: false });
    expect([raizDeSeccion("otra"), raizDeSeccion(null), raizDeSeccion("")]).toEqual([null, null, null]);
  });
});

describe("sesión que comparte solo una sección", () => {
  it("dentro actúa; un clic, un arrastre o una lectura que salen de ella se rechazan", async () => {
    const lineas = ["click 70 40", "click 650 120", "drag 70 40 650 120", "point 650 120 \"mira\"", "inspect 590 90 120 160", "inspect 180 280 120 60"];
    const { plan, clics, visto } = await correr(lineas, DOCUMENTOS);
    expect(plan.slice(0, 6).map((l) => l.codigo ?? "bien")).toEqual(["bien", ...Array(5).fill("off_target_window")]);
    expect(clics).toEqual(["dentro"]);
    expect(visto).toMatch(/Abrir informe/);
    expect(visto).not.toMatch(/Dock|Ana|Saldo|cita del martes|flotante/);
  });

  it("no teclea en un campo de fuera que tenga el foco", async () => {
    const campo = document.getElementById("campo-fuera") as HTMLInputElement;
    campo.focus();
    const { plan } = await correr(['type "hola"'], DOCUMENTOS);
    expect(plan[0].codigo).toBe("off_target_element");
    expect(campo.value).toBe("cita del martes");
    // En ensayo nada se teclea: el foco real no cuenta.
    expect((await correr(["press tab"], DOCUMENTOS, "ensayo")).plan[0].codigo).toBeUndefined();
  });

  it("el compañero encima no impide leer la sección; si la sección desaparece a mitad, nada más actúa", async () => {
    document.getElementById("flotante")!.setAttribute("data-companero", "");
    document.getElementById("dentro")!.addEventListener("click", () => document.querySelector("section")!.remove());
    const { plan } = await correr(["inspect 180 280 120 60", "click 70 40", "click 220 160"], DOCUMENTOS);
    expect(plan.slice(0, 3).map((l) => l.codigo ?? "bien")).toEqual(["bien", "bien", "off_target_window"]);
  });

  it("compartiendo la pantalla, el mismo clic sale; sin la sección delante, no empieza y lo dice", async () => {
    expect((await correr(["click 650 120"], { compartir: "pantalla", seccion: "documentos" })).clics).toEqual(["fuera"]);
    const { r, estado } = await correr(["click 70 40"], { compartir: "seccion", seccion: "otra" });
    expect(r).toBeNull();
    expect(estado).toMatchObject({ corriendo: false, estado: "error", mensaje: expect.stringContaining("«otra»") });
  });
});
