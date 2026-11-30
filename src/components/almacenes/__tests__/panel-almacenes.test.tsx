/**
 * Panel de Almacenes (Cerebros › Almacenes) — prueba con datos simulados.
 *
 * Cubre, por la interfaz pública y pura de `@/lib/almacenes`, lo que el panel
 * enseña: medidor de cada medio, modalidad por medio y por carpeta (arrastrar
 * una carpeta a un medio), ajustes de sincronía, oferta a la malla y mapa de
 * copias con avisos de copia única. Sin red, sin disco, sin procesos.
 */
import "@testing-library/jest-dom/vitest";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { AppearanceProvider } from "@/context/appearance-context";
import { PanelAlmacenes, mediosDemo } from "../panel-almacenes";
import {
  type Almacen,
  type CopiaUbicacion,
  type MapaUbicacionesCerebro,
  ModalidadAlmacen,
  TipoAlmacen,
  actualizarEstadoEnLinea,
  crearOfertaAlmacen,
  esDiscoSistema,
  esFundamental,
  etiquetaAmbito,
  formatearBytes,
  nombreModalidad,
  nombreTipoAlmacen,
  obtenerEstadoCarpeta,
  puedeServirOferta,
  registrarUbicacion,
  validarReglaDosCopias,
} from "@/lib/almacenes";
import { debeEjecutar, planPorDefecto } from "@/lib/almacenes/sincronia";

const GB = BigInt(1_073_741_824);
const AHORA = "2026-11-28T12:00:00.000Z";

function medio(parcial: Partial<Almacen> & Pick<Almacen, "idVolumen" | "tipo" | "nombre" | "modalidad">): Almacen {
  return {
    numeroSerie: `SN-${parcial.idVolumen}`,
    medidas: {
      totalBytes: BigInt(128) * GB,
      libreBytes: BigInt(32) * GB,
      velocidadLecturaMbps: 400,
      velocidadEscrituraMbps: 250,
      salud: "buena",
      sistemaArchivos: "apfs",
      enLinea: true,
      neuronaId: "neurona-mac",
    },
    fechaDeteccion: AHORA,
    fechaUltimaConexion: AHORA,
    ...parcial,
  };
}

const USB = medio({ idVolumen: "vol-usb", tipo: TipoAlmacen.EXTRAIBLE, nombre: "USB Fotos", modalidad: ModalidadAlmacen.PARTE });
const NEURONA = medio({ idVolumen: "vol-neurona", tipo: TipoAlmacen.NEURONA, nombre: "Neurona casa", modalidad: ModalidadAlmacen.RESPALDO_VIVO });
const SISTEMA = medio({
  idVolumen: "vol-sistema",
  tipo: TipoAlmacen.DISCO_INTERNO,
  nombre: "Macintosh HD",
  modalidad: ModalidadAlmacen.SECUNDARIO,
  rutaMontaje: "/",
});

/** Lo que hace el panel al soltar una carpeta sobre la tarjeta de un medio. */
function soltarCarpeta(mapa: MapaUbicacionesCerebro, ruta: string, almacen: Almacen): MapaUbicacionesCerebro {
  const copia: CopiaUbicacion = {
    almacenId: almacen.idVolumen,
    almacenTipo: almacen.tipo,
    almacenNombre: almacen.nombre,
    modalidad: almacen.modalidad,
    enLinea: almacen.medidas.enLinea,
    rutaEnAlmacen: `/.starseed/cerebro-fotos/${ruta}`,
    esFundamental: esFundamental(almacen.modalidad),
  };
  return registrarUbicacion(mapa, "cerebro-fotos", ruta, copia);
}

describe("panel de almacenes · tarjeta de cada medio", () => {
  it("el medidor enseña usado, libre, tipo y modalidad en español", () => {
    const usado = USB.medidas.totalBytes - USB.medidas.libreBytes;
    expect(formatearBytes(usado)).toBe("96.0 GB");
    expect(formatearBytes(USB.medidas.libreBytes)).toBe("32.0 GB");
    expect(nombreTipoAlmacen(USB.tipo)).toBe("Extraíble (USB/SD)");
    expect(nombreModalidad(NEURONA.modalidad)).toBe("Respaldo vivo");
  });

  it("el disco del sistema nunca se ofrece como almacén", () => {
    expect(esDiscoSistema(SISTEMA)).toBe(true);
    expect(esDiscoSistema(USB)).toBe(false);
    expect(esDiscoSistema(NEURONA)).toBe(false);
  });
});

describe("panel de almacenes · carpetas y mapa de copias", () => {
  it("una carpeta fundamental solo en un USB avisa de copia única en extraíble", () => {
    const mapa = soltarCarpeta({}, "fotos", USB);
    const r = validarReglaDosCopias(mapa);
    expect(r.cumple).toBe(false);
    expect(r.incumplimientos).toHaveLength(1);
    expect(r.incumplimientos[0].tipo).toBe("solo_extraible");
    expect(r.incumplimientos[0].mensaje).toContain("USB Fotos");
  });

  it("al soltar la misma carpeta en otro medio el aviso desaparece", () => {
    const mapa = soltarCarpeta(soltarCarpeta({}, "fotos", USB), "fotos", NEURONA);
    expect(validarReglaDosCopias(mapa).cumple).toBe(true);
  });

  it("soltar dos veces en el mismo medio no duplica la copia", () => {
    const mapa = soltarCarpeta(soltarCarpeta({}, "fotos", USB), "fotos", USB);
    expect(mapa["cerebro-fotos"].carpetas.fotos.copias).toHaveLength(1);
  });

  it("un medio desconectado sale fuera de línea, no desaparece", () => {
    const soloUsb = actualizarEstadoEnLinea(soltarCarpeta({}, "fotos", USB), USB.idVolumen, false);
    expect(obtenerEstadoCarpeta(soloUsb, "fotos")).toBe("fuera_de_linea");
    expect(soloUsb["cerebro-fotos"].carpetas.fotos.copias).toHaveLength(1);

    const conNeurona = actualizarEstadoEnLinea(
      soltarCarpeta(soltarCarpeta({}, "fotos", USB), "fotos", NEURONA),
      USB.idVolumen,
      false,
    );
    expect(obtenerEstadoCarpeta(conNeurona, "fotos")).toBe("en_linea");
    expect(obtenerEstadoCarpeta(conNeurona, "musica")).toBe("sin_copias");
  });
});

describe("panel de almacenes · ajustes de sincronía", () => {
  it("por defecto es manual y nunca acepta sin preguntar", () => {
    const plan = planPorDefecto(USB.idVolumen);
    expect(plan.cuando).toBe("manual");
    expect(plan.aceptarSinPreguntar).toBe(false);
    expect(debeEjecutar(plan, "cambio", 0, null)).toBe(false);
    expect(debeEjecutar(plan, "boton", 0, null)).toBe(true);
  });
});

describe("panel de almacenes · oferta a la malla", () => {
  it("una oferta de grupo sin grupo se queda privada", () => {
    const oferta = crearOfertaAlmacen({ activa: true, cuentaId: "maggasukha", ambito: "grupo", bytesOfrecidos: 1000 });
    expect(oferta.ambito).toBe("privada");
    expect(etiquetaAmbito(oferta.ambito)).toBe("Privada (solo mi cuenta)");
    expect(puedeServirOferta(oferta, { cuentaId: "otra" }, { ahoraMs: 1 })).toBe(false);
  });

  it("una oferta de grupo sirve a sus miembros y no a quien no lo es", () => {
    const oferta = crearOfertaAlmacen({
      activa: true,
      cuentaId: "maggasukha",
      ambito: "grupo",
      grupoId: "sangha-1",
      bytesOfrecidos: 5000,
    });
    expect(puedeServirOferta(oferta, { cuentaId: "ana", grupos: ["sangha-1"] }, { ahoraMs: 1 })).toBe(true);
    expect(puedeServirOferta(oferta, { cuentaId: "luis", grupos: ["otro"] }, { ahoraMs: 1 })).toBe(false);
    expect(puedeServirOferta(oferta, { cuentaId: "ana", grupos: ["sangha-1"] }, { ahoraMs: 1, usoBytes: 5000 })).toBe(false);
  });
});

describe("panel de almacenes · montaje con datos simulados", () => {
  it("pinta las tarjetas de cada medio, el mapa de copias y las preferencias", () => {
    render(
      <AppearanceProvider>
        <PanelAlmacenes medios={mediosDemo()} />
      </AppearanceProvider>,
    );
    expect(screen.getByRole("heading", { name: "Cerebros › Almacenes" })).toBeInTheDocument();
    expect(screen.getByText("USB de ejemplo")).toBeInTheDocument();
    expect(screen.getByText("NAS de ejemplo")).toBeInTheDocument();
    expect(screen.getByText("Mapa de copias")).toBeInTheDocument();
    expect(screen.getByText("Preferencias")).toBeInTheDocument();
  });

  it("nunca muestra el disco del sistema aunque se cuele entre los medios", () => {
    render(
      <AppearanceProvider>
        <PanelAlmacenes medios={[...mediosDemo(), SISTEMA]} />
      </AppearanceProvider>,
    );
    expect(screen.queryByText("Macintosh HD")).not.toBeInTheDocument();
  });
});
