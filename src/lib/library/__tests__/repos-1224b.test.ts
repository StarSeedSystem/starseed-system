// @vitest-environment node
/** VPN1224B · Las piezas de la VPN de todo el aparato: con ficha, con su licencia y con la versión que de verdad se compila. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validarPatronTag } from "../actualizaciones";
import { STARSEED_LABS_REPO, allPackages } from "../packages";
import { LICENCIAS_VERIFICADAS_1224B, TANDA_1224B_FICHAS } from "../repos-1224b";

const leer = (r: string) => readFileSync(r, "utf8");

describe("Biblioteca · tanda 1224B", () => {
  it("cada ficha está una vez, con licencia, y su patrón reconoce la versión que usamos", () => {
    expect(TANDA_1224B_FICHAS).toHaveLength(3);
    for (const f of TANDA_1224B_FICHAS) {
      expect(STARSEED_LABS_REPO.packages.filter((p) => p.id === f.id)).toHaveLength(1);
      expect(LICENCIAS_VERIFICADAS_1224B[f.repo]).toContain(f.licencia);
      expect(validarPatronTag(f.patron_tag).patron?.test(f.version_actual)).toBe(true);
    }
    expect(leer("src/app/api/library/actualizaciones/route.ts")).toContain("...FICHAS_REPOS_1224B,");
  });

  it("la versión de la ficha es la que se compila", () => {
    const version = (repo: string) => TANDA_1224B_FICHAS.find((f) => f.repo === repo)?.version_actual ?? "";
    expect(leer("native/src-tauri/src/vpn_aparato_parche.rs")).toContain(`com.wireguard.android:tunnel:${version("WireGuard/wireguard-android")}"`);
    expect(leer("native/vpn-sistema/windows/go.mod")).toContain(`golang.zx2c4.com/wireguard/windows ${version("WireGuard/wireguard-windows")}`);
    expect(leer("native/vpn-sistema/Cargo.lock")).toContain(`name = "boringtun"\nversion = "${version("cloudflare/boringtun").replace("boringtun-", "")}"`);
  });

  it("se abre desde la Biblioteca y las licencias viajan con la app", () => {
    expect(allPackages().find((p) => p.id === "app-vpn")?.payload?.route).toBe("/senales?ver=vpn&aparato=1");
    const licencias = leer("public/vpn-aparato/LICENCIAS.txt");
    for (const n of ["com.wireguard.android:tunnel", "wireguard-windows", "wireguard-go", "boringtun", "WireGuardNT"]) expect(licencias).toContain(n);
  });
});
