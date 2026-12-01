// ESC1130E — Cada tipo del escritorio se agrega como lo que es (con su icono),
// se puede editar (forma icono/tarjeta/ventana) y lo guardado mal tipado se
// migra solo al cargar. Pruebas de las costuras puras del modelo.
import { describe, it, expect } from "vitest";
import { Folder, Globe, Image as ImageIcon, LayoutGrid } from "lucide-react";
import { getApp } from "@/components/dashboard/apps/app-catalog";
import {
  normalizeState,
  crearElemento,
  cambiosDeForma,
  formaDeElemento,
  type DesktopIcon,
  type NewIconInput,
} from "../desktop-store";
import { resolveIconVisual } from "../desktop-icon";

const spot = { x: 0.1, y: 0.1 };

function elemento(input: Pick<NewIconInput, "kind" | "name"> & Partial<NewIconInput>): DesktopIcon {
  return crearElemento(
    { size: "md", viewMode: "icon", ...input } as NewIconInput,
    "i1",
    spot,
    0,
  );
}

function cargado(icon: Record<string, unknown>): DesktopIcon {
  const estado = normalizeState({
    desktops: [{ id: "d1", name: "Escritorio", icons: [icon], windows: [] }],
    activeId: "d1",
  });
  if (!estado) throw new Error("normalizeState devolvió null");
  return estado.desktops[0].icons[0];
}

describe("agregar · cada tipo conserva su tipo y su icono", () => {
  it("app: se pinta con el icono real del catálogo", () => {
    const icon = elemento({ kind: "app", name: "Nexus", refId: "nexus" });
    expect(icon.kind).toBe("app");
    expect(resolveIconVisual(icon).Lucide).toBe(getApp("nexus")?.icon);
  });

  it("widget: se pinta como widget, no como app genérica", () => {
    const icon = elemento({ kind: "widget", name: "Calculadora", refId: "CALCULATOR" });
    expect(icon.kind).toBe("widget");
    expect(resolveIconVisual(icon).Lucide).toBe(LayoutGrid);
  });

  it("archivo: conserva su tipo y su icono de archivo", () => {
    const icon = elemento({ kind: "file", name: "Foto", fileKind: "image", url: "https://x/foto.png" });
    expect(icon.kind).toBe("file");
    expect(resolveIconVisual(icon).Lucide).toBe(ImageIcon);
  });

  it("navegador: se agrega como enlace con su globo", () => {
    const icon = elemento({ kind: "link", name: "Web", url: "https://example.com" });
    expect(icon.kind).toBe("link");
    expect(resolveIconVisual(icon).Lucide).toBe(Globe);
  });

  it("carpeta: se agrega como carpeta", () => {
    const icon = elemento({ kind: "folder", name: "Carpeta" });
    expect(icon.kind).toBe("folder");
    expect(resolveIconVisual(icon).Lucide).toBe(Folder);
  });
});

describe("editar · la forma se guarda y sobrevive al guardado", () => {
  const icon = elemento({ kind: "widget", name: "Calculadora", refId: "CALCULATOR" });

  it("tarjeta activa la vista previa", () => {
    expect(cambiosDeForma(icon, "tarjeta")).toMatchObject({ form: "tarjeta", viewMode: "preview" });
    expect(formaDeElemento({ ...icon, ...cambiosDeForma(icon, "tarjeta") })).toBe("tarjeta");
  });

  it("ventana e icono se distinguen", () => {
    expect(cambiosDeForma(icon, "ventana")).toMatchObject({ form: "ventana" });
    expect(cambiosDeForma(icon, "icono")).toMatchObject({ form: "icono", viewMode: "icon" });
  });

  it("la forma guardada se lee al cargar", () => {
    const guardado = cargado({ ...icon, form: "tarjeta" });
    expect(guardado.form).toBe("tarjeta");
    expect(guardado.viewMode).toBe("preview");
    expect(formaDeElemento(guardado)).toBe("tarjeta");
  });
});

describe("migrar · lo viejo mal guardado se corrige al cargar", () => {
  it("app con refId de widget pasa a widget", () => {
    expect(cargado({ kind: "app", name: "Calculadora", refId: "CALCULATOR" }).kind).toBe("widget");
  });

  it("app con fileKind pasa a archivo", () => {
    expect(cargado({ kind: "app", name: "Foto", fileKind: "image", url: "https://x/foto.png" }).kind).toBe("file");
  });

  it("app con children pasa a carpeta", () => {
    expect(cargado({ kind: "app", name: "Carpeta", children: [] }).kind).toBe("folder");
  });

  it("app con URL web y sin app real pasa a enlace", () => {
    expect(cargado({ kind: "app", name: "Web", url: "https://example.com" }).kind).toBe("link");
  });

  it("una app real NO se toca", () => {
    expect(cargado({ kind: "app", name: "Nexus", refId: "nexus" }).kind).toBe("app");
  });

  it("un tipo explícito correcto se respeta", () => {
    expect(cargado({ kind: "widget", name: "Calculadora", refId: "CALCULATOR" }).kind).toBe("widget");
  });
});
