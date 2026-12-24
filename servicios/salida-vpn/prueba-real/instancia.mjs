const O = "/opt/starseed/salida-vpn/";
const { ORIGENES_POR_DEFECTO } = await import(O + "puerta-datos/src/config.mjs");
const { crearVerificador } = await import(O + "puerta-datos/src/jwt.mjs");
const { crearAccesos } = await import(O + "salida-vpn/src/accesos.mjs");
const { crearServidor } = await import(O + "salida-vpn/src/servidor.mjs");
const { readFileSync } = await import("node:fs");
const l = (f) => { try { return readFileSync(f, "utf8").trim(); } catch { return ""; } };
const accesos = crearAccesos({ dir: "/var/lib/starseed/salida-vpn", dueno: "00000000-0000-4000-8000-00000000a1e7" });
accesos.guardar();
const jwk = JSON.parse(process.argv[2]);
crearServidor({ accesos, origenes: ORIGENES_POR_DEFECTO,
  usoDe: (p) => { const x = l("/run/starseed-vpn/uso.txt").split("\n").map((y) => y.split(" ")).find((y) => y[0] === p); return x ? { visto: +x[1] * 1000 || null, bytes: +x[2] + +x[3] } : null; },
  verificador: crearVerificador({ supabaseUrl: "https://proyecto-prueba.supabase.co", fetch: async () => new Response(JSON.stringify({ keys: [jwk] })) }),
  nodo: () => ({ publica: l("/run/starseed-vpn/publica"), punto: l("/etc/starseed/host") + ":51820", nombre: "Prueba" }) }).listen(8793, "127.0.0.1");
setTimeout(() => process.exit(), 150_000);
