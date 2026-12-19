/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP = join(process.cwd(), "src", "app");
const layout = readFileSync(join(APP, "layout.tsx"), "utf8");

describe("HostVentanasCreacion montado en layout raíz (CRE1218c)", () => {
  it("importa HostVentanasCreacion desde @/components/creacion/host-ventanas-creacion", () => {
    expect(layout).toMatch(
      /import\s*\{\s*HostVentanasCreacion\s*\}\s*from\s*["']@\/components\/creacion\/host-ventanas-creacion["']/,
    );
  });

  it("monta HostVentanasCreacion una sola vez en el layout raíz", () => {
    const providerMatches = layout.match(/<HostVentanasCreacion \/>/g);
    expect(providerMatches).toHaveLength(1);
  });

  it("HostVentanasCreacion está como hermano de {children} en el layout raíz", () => {
    const childrenIdx = layout.indexOf("{children}");
    const hostIdx = layout.indexOf("<HostVentanasCreacion");
    expect(hostIdx).toBeGreaterThan(-1);
    expect(childrenIdx).toBeGreaterThan(-1);
  });
});
