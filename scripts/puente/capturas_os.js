function seguro(nombre) {
  return String(nombre || "captura")
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "captura";
}

function rutasPantallas() {
  return {
    "Dashboard principal": "/dashboard",
    "Network feed": "/network",
    "Hub de comunidades": "/hub",
    Biblioteca: "/library",
    "Perfil de usuario": "/profile/test-user",
    "Agentes IA": "/agent",
    "Red Mesh 3D": "/red-mesh",
    "Trinity Dock": "/dashboard",
    Conexiones: "/conexiones",
    Configuracion: "/agent?tab=settings",
  };
}

function resolverDestino(captura, mapa) {
  const p = String(captura?.pantalla || "").trim();
  if (!p) return "/";
  if (p.startsWith("http://") || p.startsWith("https://") || p.startsWith("/")) return p;
  return mapa[p] || "/" + seguro(p).toLowerCase().replace(/_/g, "-");
}

export { seguro, rutasPantallas, resolverDestino };

const WIDTH = 1920;
const HEIGHT = 1080;

async function capturarUna(page, captura, idx, out, baseUrl, mapa) {
  const escena = seguro(captura.escena || `esc${String(idx + 1).padStart(2, "0")}`);
  const nombre = seguro(captura.pantalla || `pantalla-${idx + 1}`);
  const archivo = `${escena}_${nombre}.png`;
  const destino = resolverDestino(captura, mapa);
  const url = destino.startsWith("http") ? destino : new URL(destino, baseUrl).toString();
  const espera = Math.max(0, Math.min(Number(captura.espera_ms) || 1500, 15000));
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(espera);
    if (captura.selector) {
      const loc = page.locator(String(captura.selector)).first();
      if (await loc.count()) await loc.scrollIntoViewIfNeeded().catch(() => {});
    }
    const path = await import("path");
    const fs = await import("fs");
    const rutaPng = path.join(out, "screenshots", archivo);
    fs.mkdirSync(path.dirname(rutaPng), { recursive: true });
    await page.screenshot({ path: rutaPng, fullPage: false });
    return { pantalla: captura.pantalla, accion: captura.accion || "", escena: captura.escena || "", archivo: path.posix.join("screenshots", archivo), url, estado: "exitoso" };
  } catch (error) {
    return { pantalla: captura.pantalla, accion: captura.accion || "", escena: captura.escena || "", archivo: null, url, estado: "error", error: String(error && error.message || error).slice(0, 300) };
  }
}

async function main() {
  const argIdx = process.argv.indexOf("--json");
  const payload = argIdx >= 0 ? JSON.parse(process.argv[argIdx + 1] || "{}") : {};
  const capturas = Array.isArray(payload.capturas) ? payload.capturas : [];
  const out = (await import("path")).resolve(String(payload.out || "capturas-os"));
  const baseUrl = String(payload.base_url || "https://starseed-os.vercel.app");
  const fs = await import("fs");
  const path = await import("path");
  const { chromium } = await import("playwright");
  fs.mkdirSync(path.join(out, "screenshots"), { recursive: true });
  fs.mkdirSync(path.join(out, "videos"), { recursive: true });
  let browser;
  const resultados = [];
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      recordVideo: { dir: path.join(out, "videos"), size: { width: WIDTH, height: HEIGHT } },
    });
    const page = await context.newPage();
    const mapa = rutasPantallas();
    for (let i = 0; i < capturas.length; i++) resultados.push(await capturarUna(page, capturas[i] || {}, i, out, baseUrl, mapa));
    await context.close();
  } catch (error) {
    if (resultados.length === 0) for (const c of capturas) resultados.push({ pantalla: c.pantalla, accion: c.accion || "", escena: c.escena || "", archivo: null, estado: "error", error: String(error && error.message || error).slice(0, 300) });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  const resumen = { total: resultados.length, exitosos: resultados.filter(r => r.estado === "exitoso").length, errores: resultados.filter(r => r.estado === "error").length, capturas: resultados, salida: out };
  fs.writeFileSync(path.join(out, "resumen.json"), JSON.stringify(resumen, null, 2));
  process.stdout.write(JSON.stringify(resumen) + "\n");
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main().catch(err => { process.stdout.write(JSON.stringify({ total: 0, exitosos: 0, errores: 1, capturas: [], salida: "", error: String(err) }) + "\n"); process.exit(1); });
}