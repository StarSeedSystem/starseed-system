/** @vitest-environment node */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Contrato §4.3: el clic derecho de creación se monta una sola vez en los globales del OS. */
const codigo = readFileSync(join(process.cwd(), "src", "app", "(app)", "app-globals.tsx"), "utf8");

describe("clic derecho de creación montado en app-globals.tsx", () => {
  it("se carga con next/dynamic y sin SSR", () => {
    expect(codigo).toMatch(
      /const ClicDerechoCreacion = dynamic\(\s*\(\) => import\("@\/components\/creacion\/clic-derecho-creacion"\)\.then\(\(m\) => m\.ClicDerechoCreacion\),\s*\{ ssr: false \},?\s*\);/,
    );
  });

  it("se monta una sola vez", () => {
    expect(codigo.match(/<ClicDerechoCreacion\s*\/>/g)).toHaveLength(1);
  });
});
