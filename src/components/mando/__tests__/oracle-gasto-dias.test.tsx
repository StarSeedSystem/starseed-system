import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { OracleGastoDias } from "../oracle-gasto-dias";

describe("OracleGastoDias", () => {
  it("renders nothing when dias is empty", () => {
    render(<OracleGastoDias dias={[]} moneda="MXN" />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders svg with correct aria-label and three elements for three days", () => {
    const dias = [
      { dia: "2026-10-01", coste: 0 },
      { dia: "2026-10-02", coste: 0.5 },
      { dia: "2026-10-03", coste: 0 },
    ];
    render(<OracleGastoDias dias={dias} moneda="MXN" />);

    const svg = screen.getByRole("img");
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute(
      "aria-label",
      "Gasto de Oracle por día: máximo 0,50 MXN; hoy 0,00 MXN"
    );

    const elements = svg.querySelectorAll("rect, line");
    expect(elements).toHaveLength(3);
  });

  it("renders zero cost as a thin line on the base, not as an empty bar", () => {
    const dias = [{ dia: "2026-10-01", coste: 0 }];
    render(<OracleGastoDias dias={dias} moneda="MXN" />);

    const svg = screen.getByRole("img");
    expect(svg).toBeInTheDocument();

    const line = svg.querySelector("line");
    expect(line).toBeInTheDocument();
    expect(line).toHaveAttribute("y1", "33");
    expect(line).toHaveAttribute("y2", "33");
  });

  it("renders positive cost as a rect bar", () => {
    const dias = [{ dia: "2026-10-01", coste: 1.5 }];
    render(<OracleGastoDias dias={dias} moneda="MXN" />);

    const svg = screen.getByRole("img");
    const rect = svg.querySelector("rect");
    expect(rect).toBeInTheDocument();
  });

  it("formats currency with toLocaleString for Spanish locale", () => {
    const dias = [
      { dia: "2026-10-01", coste: 50.75 },
      { dia: "2026-10-02", coste: 0 },
    ];
    render(<OracleGastoDias dias={dias} moneda="MXN" />);

    const svg = screen.getByRole("img");
    expect(svg).toHaveAttribute(
      "aria-label",
      "Gasto de Oracle por día: máximo 50,75 MXN; hoy 0,00 MXN"
    );
  });

  it("has correct figcaption with moneda", () => {
    const dias = [{ dia: "2026-10-01", coste: 0.5 }];
    render(<OracleGastoDias dias={dias} moneda="USD" />);

    const figcaption = document.querySelector("figcaption");
    expect(figcaption).toBeInTheDocument();
    expect(figcaption).toHaveTextContent("gasto por día (USD)");
  });
});