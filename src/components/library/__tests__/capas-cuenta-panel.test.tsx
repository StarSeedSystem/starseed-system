// Pruebas del panel «Capas de mi cuenta» (BIB1201B · parte 2).
// Sin red y sin Supabase: la persistencia y el transporte se inyectan.
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CapasCuentaPanel, type ResultadoManifiesto } from "../capas-cuenta-panel";
import { SEMILLA_CAPAS, type CapaCuenta, type ManifiestoCapa } from "@/lib/library/capas-cuenta";

const CAPA = SEMILLA_CAPAS[0];

const manifiesto = (entradas: ManifiestoCapa["entradas"]): ManifiestoCapa => ({
  version: 1,
  capa_id: CAPA.id,
  capa_nombre: CAPA.nombre,
  actualizado: "2026-12-06T10:00:00.000Z",
  entradas,
});

const cargarUnaCapa = async (): Promise<CapaCuenta[]> => [CAPA];

function renderCon(resultado: ResultadoManifiesto) {
  return render(
    <CapasCuentaPanel
      entidad={null}
      cargarCapas={cargarUnaCapa}
      cargarManifiesto={async () => resultado}
    />,
  );
}

describe("CapasCuentaPanel · árbol vivo", () => {
  it("dibuja categorías → proyectos → etapas → archivos desde el manifiesto", async () => {
    renderCon({
      ok: true,
      nodoEnLinea: true,
      driveConectado: true,
      manifiesto: manifiesto([
        { nombre: "guion.md", ruta_relativa: "peliculas/03-el-simbolo/01-guion/guion.md", origen: "maggabox" },
        { nombre: "escena.blend", ruta_relativa: "peliculas/03-el-simbolo/06-assets/escena.blend", origen: "ambos", drive_id: "abc" },
        { nombre: "publicacion.md", ruta_relativa: "redes/pieza-1/09-publicacion/publicacion.md", origen: "drive" },
      ]),
    });

    expect(await screen.findByText("Películas y ensayos")).toBeInTheDocument();
    expect(screen.getByText("Redes y piezas cortas")).toBeInTheDocument();
    expect(screen.getByText("03 el simbolo")).toBeInTheDocument();
    expect(screen.getByText("Guion")).toBeInTheDocument();
    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    const enlace = screen.getByRole("link", { name: "escena.blend" });
    expect(enlace).toHaveAttribute("href", "https://drive.google.com/file/d/abc/view");
  });

  it("marca los conflictos como «Difiere» y los ausentes como «Fuera de línea»", async () => {
    renderCon({
      ok: true,
      nodoEnLinea: true,
      driveConectado: true,
      manifiesto: manifiesto([
        { nombre: "copia.md", ruta_relativa: "identidad/marca/05-referencias/copia.md", origen: "conflicto" },
        { nombre: "viejo.md", ruta_relativa: "identidad/marca/05-referencias/viejo.md", origen: "ausente" },
      ]),
    });

    expect(await screen.findByText("Difiere")).toBeInTheDocument();
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel · estados honestos", () => {
  it("no finge vacío: dice que faltan nodo y sesión de Drive", async () => {
    renderCon({ ok: false, nodoEnLinea: false, driveConectado: false, motivo: "sin-drive" });

    const aviso = await screen.findByText(/fuera de línea/i);
    expect(aviso).toBeInTheDocument();
    expect(aviso.textContent).toContain("Drive");
    expect(screen.queryByText("guion.md")).not.toBeInTheDocument();
  });

  it("explica que el manifiesto aún no tiene archivos cuando todo está conectado", async () => {
    renderCon({
      ok: true,
      nodoEnLinea: true,
      driveConectado: true,
      manifiesto: manifiesto([]),
    });

    expect(await screen.findByText(/todavía no tiene archivos/i)).toBeInTheDocument();
  });
});
