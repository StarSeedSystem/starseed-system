#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Capacidad de Ternary Bonsai 2.5 27B (AS1001). Mide memoria, primer token y salida
mínima sin red ni credenciales; `--medir` carga con llama-cli y OMITE si falta (nunca
descarga). Por defecto corre las pruebas puras."""
from __future__ import annotations
import json, os, re, shutil, subprocess, sys, time, unittest
from pathlib import Path
SPEC = Path(__file__).with_name("model_spec.json")

def cargar_spec(ruta=SPEC):
    spec = json.loads(Path(ruta).read_text(encoding="utf-8"))
    faltan = [c for c in ("id", "modelo", "archivo_local", "ram_min_mb", "contexto", "prompt",
                          "max_tokens", "salida_esperada", "umbral_primer_token_ms") if c not in spec]
    if faltan: raise ValueError("model_spec incompleto: " + ", ".join(faltan))
    return spec
def memoria_mb(txt):
    m = re.search(r"^MemAvailable:\s+(\d+)\s*kB", str(txt or ""), re.M)
    return int(m.group(1)) / 1024 if m else 0.0
def evaluar_memoria(libre, necesita):
    if libre <= 0: return {"cabe": False, "libre_mb": 0.0, "necesita_mb": necesita, "motivo": "sin memoria legible"}
    cabe = libre >= necesita
    return {"cabe": cabe, "libre_mb": round(libre, 1), "necesita_mb": necesita,
            "motivo": "%.0f MB %s %d MB requeridos" % (libre, ">=" if cabe else "<", necesita)}
def evaluar_primer(ms, umbral):
    ok = ms is not None and 0 <= ms <= umbral
    return {"ok": ok, "ms": None if ms is None else round(ms, 1), "umbral_ms": umbral,
            "motivo": "sin primer token" if ms is None else "%.1f ms %s %d ms" % (ms, "<=" if ok else ">", umbral)}

def validar_salida(texto, esperado):
    limpio = str(texto or "").strip()
    return bool(limpio) if not esperado else str(esperado).strip().casefold() in limpio.casefold()

def orden(binario, archivo, prompt, n, ctx):
    return [binario, "-m", archivo, "-p", prompt, "-n", str(int(n)), "-c", str(int(ctx)), "--temp", "0", "--no-display-prompt"]

def decidir(spec, archivo_ok, bin_ok, libre):
    if not bin_ok: return {"accion": "omitir", "motivo": "falta el binario llama-cli"}
    if not archivo_ok: return {"accion": "omitir", "motivo": "falta el modelo en " + str(spec["archivo_local"])}
    m = evaluar_memoria(libre, int(spec["ram_min_mb"]))
    return {"accion": "medir" if m["cabe"] else "omitir", "motivo": m["motivo"]}

def resumir(spec, memoria, primer, salida_ok, tokens):
    aprobado = bool(memoria["cabe"] and primer["ok"] and salida_ok and tokens > 0)
    return {"id": spec["id"], "modelo": spec["modelo"], "accion": "medir", "memoria": memoria,
            "primer_token": primer, "salida_ok": salida_ok, "tokens": tokens, "aprobado": aprobado}

def _medir(orden_args, timeout=600):
    inicio, partes, primero = time.monotonic(), [], None
    p = subprocess.Popen(orden_args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    assert p.stdout is not None
    try:
        while primero is None:
            b = p.stdout.read(1)
            if not b: break
            partes.append(b)
            if b not in b" \t\r\n": primero = (time.monotonic() - inicio) * 1000
        partes.append(p.stdout.read() or b"")
        p.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        p.kill(); p.wait(); raise RuntimeError("llama-cli no terminó en %d s" % timeout)
    if p.returncode != 0: raise RuntimeError("llama-cli falló con código %d" % p.returncode)
    texto = b"".join(partes).decode("utf-8", "replace").strip()
    return texto, (round(primero, 1) if primero is not None else None), len(texto.split())

def medir(spec, binario="llama-cli", memoria_texto=None):
    ruta = Path("/proc/meminfo")
    meminfo = memoria_texto if memoria_texto is not None else (ruta.read_text(encoding="utf-8") if ruta.exists() else "")
    libre = memoria_mb(meminfo)
    archivo = os.path.expanduser(str(spec["archivo_local"]))
    d = decidir(spec, os.path.isfile(archivo), shutil.which(binario) is not None, libre)
    if d["accion"] != "medir":
        return {"id": spec["id"], "modelo": spec["modelo"], "accion": "omitir", "motivo": d["motivo"], "aprobado": False}
    texto, ms, tokens = _medir(orden(binario, archivo, spec["prompt"], spec["max_tokens"], spec["contexto"]))
    return resumir(spec, evaluar_memoria(libre, int(spec["ram_min_mb"])),
                   evaluar_primer(ms, int(spec["umbral_primer_token_ms"])),
                   validar_salida(texto, spec["salida_esperada"]), tokens)
class PruebaCapacidad(unittest.TestCase):
    def test_contrato(self):
        s = cargar_spec()
        self.assertEqual(s["id"], "ternary-bonsai2.5-27b")
        self.assertFalse(s["descarga_automatica"]); self.assertFalse(s["usa_red"])
        self.assertGreaterEqual(s["ram_min_mb"], 8192)
    def test_spec_incompleto(self):
        ruta = SPEC.with_suffix(".tmp.json"); ruta.write_text('{"id": "x"}', encoding="utf-8")
        try: self.assertRaises(ValueError, cargar_spec, ruta)
        finally: ruta.unlink()
    def test_memoria_y_primer_token(self):
        self.assertAlmostEqual(memoria_mb("MemAvailable: 4194304 kB\n"), 4096.0)
        self.assertEqual(memoria_mb("MemTotal: 1 kB\n"), 0.0)
        self.assertTrue(evaluar_memoria(8192, 8192)["cabe"]); self.assertFalse(evaluar_memoria(4096, 8192)["cabe"])
        self.assertFalse(evaluar_memoria(0, 8192)["cabe"])
        self.assertTrue(evaluar_primer(1500, 90000)["ok"]); self.assertFalse(evaluar_primer(99000, 90000)["ok"])
        self.assertFalse(evaluar_primer(None, 90000)["ok"])
    def test_salida_y_orden(self):
        self.assertTrue(validar_salida(" Hola, mundo ", "hola")); self.assertFalse(validar_salida("adiós", "hola"))
        o = orden("llama-cli", "/m.gguf", "hola", 16, 4096)
        self.assertEqual(o[1], "-m"); self.assertIn("--no-display-prompt", o)
        self.assertNotIn("--host", o); self.assertNotIn("0.0.0.0", o)
    def test_decidir_y_resumir(self):
        s = cargar_spec()
        self.assertEqual(decidir(s, False, True, 9000)["accion"], "omitir")
        self.assertEqual(decidir(s, True, False, 9000)["accion"], "omitir")
        self.assertEqual(decidir(s, True, True, 4096)["accion"], "omitir")
        self.assertEqual(decidir(s, True, True, 9000)["accion"], "medir")
        r = resumir(s, evaluar_memoria(9000, 8192), evaluar_primer(1000, 90000), True, 3)
        self.assertTrue(r["aprobado"])
        self.assertFalse(resumir(s, evaluar_memoria(9000, 8192), evaluar_primer(None, 90000), True, 3)["aprobado"])
def main(argv=None):
    args = argv if argv is not None else sys.argv[1:]
    if "--medir" not in args:
        suite = unittest.TestLoader().loadTestsFromTestCase(PruebaCapacidad)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    spec = cargar_spec(Path(args[args.index("--spec") + 1]) if "--spec" in args else SPEC)
    binario = args[args.index("--binario") + 1] if "--binario" in args else "llama-cli"
    informe = medir(spec, binario)
    print(json.dumps(informe, ensure_ascii=False, indent=2))
    return 0 if informe["accion"] == "omitir" or informe["aprobado"] else 1
if __name__ == "__main__":
    sys.exit(main())
