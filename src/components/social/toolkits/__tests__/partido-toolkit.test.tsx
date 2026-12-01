import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import { PartidoToolkit } from "../PartidoToolkit";
import * as gobernanza from "@/data/sample-governance";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const wrap = (ui: React.ReactNode) => <AppearanceProvider>{ui}</AppearanceProvider>;

describe("PartidoToolkit · básicos", () => {
  it("renderiza sin error para un partido existente", async () => {
    const partidoMock = {
      slug: "partido-test",
      aliases: [],
      name: "Partido Test",
      accent: "#DC143C",
      ideology: "Progresista",
      members: 100,
      founded: "2024-01-01",
      votesHistory: 5000,
      replicationActive: false,
      manifesto: "Manifiesto de prueba",
      axes: [{ title: "Eje 1", detail: "Detalle", progress: 50 }],
      candidates: [{ name: "Candidato 1", post: "Presidente", support: 60 }],
      coalitions: [],
      internalVote: { question: "¿Pregunta?", options: ["Sí", "No"], counts: [10, 5] },
      proposalIds: ["prop-1", "prop-2"],
      eventSlugs: [],
    };
    vi.spyOn(gobernanza, "getPartido").mockReturnValue(partidoMock as any);
    const { container } = render(wrap(<PartidoToolkit slug="partido-test" />));
    await waitFor(() => expect(container.querySelector("h3")).toBeTruthy());
    expect(gobernanza.getPartido).toHaveBeenCalledWith("partido-test");
  });

  it("renderiza estado vacío para partido inexistente", async () => {
    vi.spyOn(gobernanza, "getPartido").mockReturnValue(null);
    const { container } = render(wrap(<PartidoToolkit slug="inexistente" />));
    await waitFor(() =>
      expect(container.textContent).toContain("Aún no hay información de este partido")
    );
  });

  it("contiene la pestaña Proceso 4D (politica-4d)", async () => {
    const partidoMock = {
      slug: "partido-test",
      aliases: [],
      name: "Partido Test",
      accent: "#DC143C",
      ideology: "Progresista",
      members: 100,
      founded: "2024-01-01",
      votesHistory: 5000,
      replicationActive: false,
      manifesto: "Manifiesto de prueba",
      axes: [],
      candidates: [],
      coalitions: [],
      internalVote: { question: "¿Pregunta?", options: ["Sí", "No"], counts: [10, 5] },
      proposalIds: ["prop-1"],
      eventSlugs: [],
    };
    vi.spyOn(gobernanza, "getPartido").mockReturnValue(partidoMock as any);
    const { container } = render(wrap(<PartidoToolkit slug="partido-test" />));
    await waitFor(() =>
      expect(container.textContent).toContain("Proceso 4D")
    );
  });
});