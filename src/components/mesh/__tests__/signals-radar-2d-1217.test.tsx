import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { RadarSignals2D } from "../signals-radar-2d";

describe("RadarSignals2D", () => {
  it("se puede plegar y desplegar", () => {
    render(<RadarSignals2D signals={[]} />);
    const button = screen.getByText("Plegar");
    fireEvent.click(button);
    expect(screen.getByText("Desplegar")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Desplegar"));
    expect(screen.getByText("Plegar")).toBeInTheDocument();
  });
});
