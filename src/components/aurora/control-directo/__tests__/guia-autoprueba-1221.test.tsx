/**
 * FGU1221E · Autoprueba de la guía de control directo (FF-ONB-09, FF-ONB-30, FF-APP-46).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * vectores de `app/Tests/FreefallAppTests/FirstLookTests.swift` y `app/Sources/FreefallApp/SelfTest.swift`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ControlDirectoSection } from "@/components/astraura/control-directo-section";
import { GuiaIntroControlDirecto } from "../guia-control-directo";
import { guardarAjustesControl, leerAjustesControl } from "@/lib/control-directo/perfil";
import { controlDirectoUI, __fijarControlDirectoUI } from "@/lib/control-directo/control-ui";
import type { ControladorControlUI } from "@/lib/control-directo/control-ui";
import type { ResultadoSesion } from "@/lib/control-directo/sesion";
import type { EstadoGuiaControl } from "@/lib/control-directo/guia-estado";

vi.mock("@/context/appearance-context", () => ({
  useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }),
}));

const boton = (name: string) => screen.getByRole("button", { name });
const titulo = () => screen.getByRole("heading", { level: 2, name: /·/ }).textContent;
const botonDesactivado = (name: string) => screen.queryByRole("button", { name });
const existe = (element: HTMLElement | null) => expect(element).toBeTruthy();

function crearControladorFalso(): ControladorControlUI {
  return {
    abrir: vi.fn(),
    cerrar: vi.fn(),
    cambiarModo: vi.fn(),
    senalar: vi.fn(),
    elegirModo: vi.fn(),
    aceptarSalida: vi.fn(),
    rechazarSalida: vi.fn(),
    pedir: vi.fn(async (texto: string) => {
      if (texto === "baja") {
        return {
          final: "done",
          mensaje: "Ensayo completado",
          plan: [{ indice: 0, linea: "scroll 0 0 0 -400", simulada: true, ejecutada: false, veredicto: "ok" as const }],
          pendiente: null,
          dicho: null,
          resumen: "Scroll de prueba en ensayo",
          tokens: 0,
        } as ResultadoSesion;
      }
      return {
        final: "done",
        mensaje: "OK",
        plan: [],
        pendiente: null,
        dicho: null,
        resumen: "",
        tokens: 0,
      } as ResultadoSesion;
    }),
    confirmar: vi.fn(),
    reanudar: vi.fn(),
    detener: vi.fn(),
    procesarTranscripcion: vi.fn(),
    registrarEsc: vi.fn(),
    registrarEntradaUsuario: vi.fn(),
    destruir: vi.fn(),
    establecerAvisos: vi.fn(),
    limpiarAvisos: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    getSnapshot: vi.fn(() => ({
      abierta: true,
      origen: "orbe",
      estado: "inactivo",
      peticion: "",
      modo: "ensayo",
      primerEnsayo: true,
      eligiendoModo: false,
      avisoSalida: false,
      corriendo: false,
      plan: [],
      pendiente: null,
      dicho: null,
      final: null,
      mensaje: "",
      objetivo: null,
      neurona: { nombre: "test", color: "#007fff" },
      anuncio: "",
      cuentaAtras: 10,
      mostrarCompanero: true,
      neuronasCuenta: undefined,
      mostrandoSelector: false,
      avisoAtajo: null,
      avisoActualizacion: null,
    })),
    registro: { lineas: [], alEvento: vi.fn() },
    voz: { callar: vi.fn(), dejarDeEscuchar: vi.fn(), hablar: vi.fn(), escuchar: vi.fn(), enEco: vi.fn(() => false) },
  } as unknown as ControladorControlUI;
}

function renderConUser(ui: React.ReactElement) {
  const user = userEvent.setup();
  render(ui);
  return { user };
}

describe("FGU1221E · Guía: primera mirada, autoprueba y botón de introducción", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    __fijarControlDirectoUI(crearControladorFalso());
  });

  afterEach(() => {
    vi.useRealTimers();
    __fijarControlDirectoUI(null);
    cleanup();
  });

  describe("Botón «Ver la introducción» en el panel (FF-APP-46)", () => {
    it("abre la guía en el primer paso (bienvenida)", async () => {
      const { user } = renderConUser(<ControlDirectoSection />);
      await user.click(boton("Ver la introducción al control directo"));
      existe(screen.getByRole("dialog"));
      expect(titulo()).toContain("Control directo");
      expect(titulo()).toContain("1 de 10");
    });
  });

  describe("Primera mirada: prueba scroll down en ensayo (FF-ONB-09)", () => {
    it("propone «prueba: baja» y al pulsar genera una línea scroll en ensayo", async () => {
      const controlador = crearControladorFalso();
      __fijarControlDirectoUI(controlador);
      const { user } = renderConUser(
        <GuiaIntroControlDirecto
          alTerminar={vi.fn()}
          alCerrar={vi.fn()}
          alDiagnostico={vi.fn()}
          estadoInicial={{ paso: "primera-mirada" }}
        />
      );

      existe(screen.getByText(/Probemos el primer uso/i));
      existe(screen.getByRole("button", { name: "Probar: baja" }));

      await user.click(boton("Probar: baja"));

      await waitFor(() => {
        existe(screen.getByText("Probando…"));
      });

      await waitFor(() => {
        existe(screen.getByText("Prueba realizada ✓"));
      });

      existe(screen.getByText(/Se generó una línea.*scroll.*en el plan de ensayo/i));
      expect(controlador.pedir).toHaveBeenCalledWith("baja", expect.any(Object));
    });

    it("desactiva el botón mientras corre la prueba", async () => {
      __fijarControlDirectoUI(crearControladorFalso());
      const { user } = renderConUser(
        <GuiaIntroControlDirecto
          alTerminar={vi.fn()}
          alCerrar={vi.fn()}
          alDiagnostico={vi.fn()}
          estadoInicial={{ paso: "primera-mirada" }}
        />
      );

      await user.click(boton("Probar: baja"));
      expect(botonDesactivado("Probando…")).toBeTruthy();
    });
  });

  describe("Autoprueba de la guía completa (FF-ONB-30)", () => {
    it("recorre todos los pasos y termina con primerUso: ensayado", async () => {
      const controlador = crearControladorFalso();
      __fijarControlDirectoUI(controlador);
      const alTerminar = vi.fn();
      const { user } = renderConUser(
        <GuiaIntroControlDirecto
          alTerminar={alTerminar}
          alCerrar={vi.fn()}
          alDiagnostico={vi.fn()}
        />
      );

      // Paso 1: bienvenida → primera-mirada
      expect(titulo()).toContain("1 de 10");
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("2 de 10");
      expect(titulo()).toContain("Primera mirada");

      // Paso 2: primera-mirada → capas (ejecutar prueba scroll)
      await user.click(boton("Probar: baja"));
      await waitFor(() => existe(screen.getByText("Prueba realizada ✓")));
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("3 de 10");
      expect(titulo()).toContain("Capas");

      // Paso 3: capas → modos
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("4 de 10");
      expect(titulo()).toContain("Modos");

      // Paso 4: modos → seguridad
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("5 de 10");
      expect(titulo()).toContain("Seguridad");

      // Paso 5: seguridad → privacidad
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("6 de 10");
      expect(titulo()).toContain("Privacidad");

      // Paso 6: privacidad - decidir "De acuerdo" (sin receptores pendientes)
      await user.click(boton("De acuerdo con estos ajustes"));
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("7 de 10");
      expect(titulo()).toContain("Permisos");

      // Paso 7: permisos - saltar
      await user.click(boton("Saltar por ahora"));
      expect(titulo()).toContain("8 de 10");
      expect(titulo()).toContain("Voz");

      // Paso 8: voz → práctica
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("9 de 10");
      expect(titulo()).toContain("Práctica");

      // Paso 9: práctica → final
      await user.click(boton("Seguir"));
      expect(titulo()).toContain("10 de 10");
      expect(titulo()).toContain("Listo");

      // Paso 10: final - terminar
      await user.click(boton("Terminar"));

      expect(alTerminar).toHaveBeenCalledTimes(1);
      const estadoFinal = alTerminar.mock.calls[0][0] as EstadoGuiaControl;
      expect(estadoFinal.fasePrimerUso).toBe("ensayado");
    });

    it("si se cierra sin terminar, no marca primerUso como ensayado", async () => {
      __fijarControlDirectoUI(crearControladorFalso());
      const alCerrar = vi.fn();
      const { user } = renderConUser(
        <GuiaIntroControlDirecto
          alTerminar={vi.fn()}
          alCerrar={alCerrar}
          alDiagnostico={vi.fn()}
        />
      );

      // Cerrar el diálogo con la X del Dialog (aria-label="Cerrar")
      const closeButton = screen.getByRole("button", { name: "Cerrar" });
      await user.click(closeButton);
      expect(alCerrar).toHaveBeenCalledTimes(1);
      const estadoCerrado = alCerrar.mock.calls[0][0] as EstadoGuiaControl;
      expect(estadoCerrado.fasePrimerUso).not.toBe("ensayado");
    });
  });

  describe("Integración: panel → guía → autoprueba", () => {
    it("el botón del panel abre la guía y la autoprueba llega a ensayado", async () => {
      const controlador = crearControladorFalso();
      __fijarControlDirectoUI(controlador);
      const { user } = renderConUser(<ControlDirectoSection />);

      // Abrir la guía desde el panel
      await user.click(boton("Ver la introducción al control directo"));
      existe(screen.getByRole("dialog"));
      expect(titulo()).toContain("1 de 10");

      // Recorrer la guía completa hasta el final
      for (let i = 1; i <= 9; i++) {
        if (i === 2) {
          // En primera-mirada, ejecutar la prueba scroll
          await user.click(boton("Probar: baja"));
          await waitFor(() => existe(screen.getByText("Prueba realizada ✓")));
        }
        if (i === 6) {
          // En privacidad, aceptar
          await user.click(boton("De acuerdo con estos ajustes"));
        }
        if (i === 7) {
          // En permisos, saltar
          await user.click(boton("Saltar por ahora"));
        }
        await user.click(boton("Seguir"));
        await waitFor(() => expect(titulo()).toContain(`${i + 1} de 10`));
      }

      // Terminar
      await user.click(boton("Terminar"));

      // Verificar que primerUso se guardó como ensayado
      expect(leerAjustesControl().primerUso).toBe("ensayado");
    });
  });
});