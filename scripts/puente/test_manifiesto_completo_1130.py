#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para MAN1130P y ACT1224A: cada sistema solo ve una versión que tenga su propio instalador.

Cubre:
1. Manifiesto anterior con 3 sistemas + ejecución sin macOS → macOS no se anuncia y su último paquete queda en `anteriores`
2. Ejecución completa → los 3 nuevos
3. Limpieza que no borra archivos aún referenciados
4. Mensaje llano en la app
5. Versión de prueba basada en última publicada + 1
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

# Añadir el directorio de scripts al path para importar módulos
SCRIPTS_DIR = Path(__file__).parent
sys.path.insert(0, str(SCRIPTS_DIR))

# Importar la lógica pura de canal-pruebas.mjs (usando node para ejecutar las funciones puras)
import subprocess


class TestManifiestoCompleto1130(unittest.TestCase):
    """Pruebas para la tarea MAN1130P."""

    def setUp(self):
        self.canal_pruebas = SCRIPTS_DIR.parent.parent / "native" / "scripts" / "canal-pruebas.mjs"
        self.assertTrue(self.canal_pruebas.exists(), "canal-pruebas.mjs no existe")

    def _run_node(self, script_content, args=None):
        """Ejecuta código Node.js y devuelve el resultado parseado."""
        with tempfile.NamedTemporaryFile(mode='w', suffix='.mjs', delete=False) as f:
            f.write(script_content)
            temp_path = f.name
        try:
            cmd = ["node", temp_path] + (args or [])
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            return result.returncode, result.stdout, result.stderr
        finally:
            os.unlink(temp_path)

    def test_manifiesto_anterior_con_3_sistemas_ejecucion_sin_macos(self):
        """1. Ejecución sin macOS → la versión nueva no se anuncia para macOS y su último paquete queda en `anteriores`."""
        # Manifiesto anterior con 3 plataformas
        manifiesto_anterior = {
            "version": "0.5.1-prueba.22",
            "notes": "Prueba anterior",
            "pub_date": "2026-11-29T10:00:00Z",
            "platforms": {
                "darwin-aarch64": {
                    "signature": "sig-mac-old",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz"
                },
                "linux-x86_64": {
                    "signature": "sig-linux-old",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.22_amd64.AppImage"
                },
                "windows-x86_64": {
                    "signature": "sig-win-old",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.22_x64.msi"
                }
            }
        }

        # latest.json de tauri-action de esta ejecución (SOLO linux y windows, SIN macOS)
        latest_actual = {
            "version": "0.5.1-prueba.23",
            "notes": "Prueba actual",
            "pub_date": "2026-11-30T10:00:00Z",
            "platforms": {
                "linux-x86_64": {
                    "signature": "sig-linux-new",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.23_amd64.AppImage"
                },
                "windows-x86_64": {
                    "signature": "sig-win-new",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.23_x64.msi"
                }
            }
        }

        # Archivos en la prerelease
        archivos = [
            "latest-prueba.json",
            "latest-prueba-android.json",
            "StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz",
            "StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz.sig",
            "StarSeed.OS_0.5.1-prueba.22_amd64.AppImage",
            "StarSeed.OS_0.5.1-prueba.22_amd64.AppImage.sig",
            "StarSeed.OS_0.5.1-prueba.22_x64.msi",
            "StarSeed.OS_0.5.1-prueba.22_x64.msi.sig",
            "StarSeed.OS_0.5.1-prueba.23_amd64.AppImage",
            "StarSeed.OS_0.5.1-prueba.23_amd64.AppImage.sig",
            "StarSeed.OS_0.5.1-prueba.23_x64.msi",
            "StarSeed.OS_0.5.1-prueba.23_x64.msi.sig"
        ]

        firmas = {
            "StarSeed.OS_0.5.1-prueba.23_amd64.AppImage.sig": "sig-linux-new",
            "StarSeed.OS_0.5.1-prueba.23_x64.msi.sig": "sig-win-new"
        }

        script = f'''
import {{ manifiestoEscritorio }} from "{self.canal_pruebas.as_posix()}";
const latest = {json.dumps(latest_actual)};
const opciones = {{
    version: "0.5.1-prueba.23",
    notas: "Prueba actual",
    archivos: {json.dumps(archivos)},
    firmas: {json.dumps(firmas)},
    manifiestoAnterior: {json.dumps(manifiesto_anterior)}
}};
const resultado = manifiestoEscritorio(latest, opciones);
console.log(JSON.stringify(resultado, null, 2));
'''
        rc, stdout, stderr = self._run_node(script)
        self.assertEqual(rc, 0, f"Error ejecutando node: {stderr}")

        resultado = json.loads(stdout.strip())
        self.assertIn("manifiesto", resultado)
        self.assertIsNotNone(resultado["manifiesto"])

        manifiesto = resultado["manifiesto"]
        self.assertEqual(manifiesto["version"], "0.5.1-prueba.23")
        self.assertEqual(manifiesto["notes"], "Prueba actual")

        # (ACT1224A) macOS no tiene instalador de la .23: anunciársela acababa en «signed for version … announced version …»
        self.assertNotIn("darwin-aarch64", manifiesto["platforms"])
        self.assertEqual(manifiesto["anteriores"]["darwin-aarch64"], {"version": "0.5.1-prueba.22", **manifiesto_anterior["platforms"]["darwin-aarch64"]})
        self.assertEqual(list(manifiesto["anteriores"]), ["darwin-aarch64"])

        # Verificar que linux y windows se ACTUALIZAN
        self.assertIn("linux-x86_64", manifiesto["platforms"])
        self.assertEqual(manifiesto["platforms"]["linux-x86_64"]["signature"], "sig-linux-new")
        self.assertIn("0.5.1-prueba.23", manifiesto["platforms"]["linux-x86_64"]["url"])

        self.assertIn("windows-x86_64", manifiesto["platforms"])
        self.assertEqual(manifiesto["platforms"]["windows-x86_64"]["signature"], "sig-win-new")
        self.assertIn("0.5.1-prueba.23", manifiesto["platforms"]["windows-x86_64"]["url"])

        # Verificar que faltan informa qué plataformas no están
        self.assertIn("faltan", resultado)
        print(f"Faltan: {resultado['faltan']}")

    def test_ejecucion_completa_3_nuevos(self):
        """2. Ejecución completa → los 3 nuevos."""
        # latest.json de tauri-action de esta ejecución (LAS 3 plataformas)
        latest_actual = {
            "version": "0.5.1-prueba.24",
            "notes": "Prueba completa",
            "pub_date": "2026-11-30T12:00:00Z",
            "platforms": {
                "darwin-aarch64": {
                    "signature": "sig-mac-new",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.24_universal.app.tar.gz"
                },
                "linux-x86_64": {
                    "signature": "sig-linux-new",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.24_amd64.AppImage"
                },
                "windows-x86_64": {
                    "signature": "sig-win-new",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.24_x64.msi"
                }
            }
        }

        archivos = [
            "latest-prueba.json",
            "latest-prueba-android.json",
            "StarSeed.OS_0.5.1-prueba.24_universal.app.tar.gz",
            "StarSeed.OS_0.5.1-prueba.24_universal.app.tar.gz.sig",
            "StarSeed.OS_0.5.1-prueba.24_amd64.AppImage",
            "StarSeed.OS_0.5.1-prueba.24_amd64.AppImage.sig",
            "StarSeed.OS_0.5.1-prueba.24_x64.msi",
            "StarSeed.OS_0.5.1-prueba.24_x64.msi.sig"
        ]

        firmas = {
            "StarSeed.OS_0.5.1-prueba.24_universal.app.tar.gz.sig": "sig-mac-new",
            "StarSeed.OS_0.5.1-prueba.24_amd64.AppImage.sig": "sig-linux-new",
            "StarSeed.OS_0.5.1-prueba.24_x64.msi.sig": "sig-win-new"
        }

        script = f'''
import {{ manifiestoEscritorio }} from "{self.canal_pruebas.as_posix()}";
const latest = {json.dumps(latest_actual)};
const opciones = {{
    version: "0.5.1-prueba.24",
    notas: "Prueba completa",
    archivos: {json.dumps(archivos)},
    firmas: {json.dumps(firmas)}
}};
const resultado = manifiestoEscritorio(latest, opciones);
console.log(JSON.stringify(resultado, null, 2));
'''
        rc, stdout, stderr = self._run_node(script)
        self.assertEqual(rc, 0, f"Error ejecutando node: {stderr}")

        resultado = json.loads(stdout.strip())
        self.assertIn("manifiesto", resultado)
        self.assertIsNotNone(resultado["manifiesto"])

        manifiesto = resultado["manifiesto"]
        self.assertEqual(manifiesto["version"], "0.5.1-prueba.24")

        # Las 3 plataformas deben estar presentes con las firmas nuevas
        for plataforma in ["darwin-aarch64", "linux-x86_64", "windows-x86_64"]:
            self.assertIn(plataforma, manifiesto["platforms"])
            self.assertIn("0.5.1-prueba.24", manifiesto["platforms"][plataforma]["url"])

        # No debe haber faltantes (la lista puede estar vacía si todas están)
        # La función actual devuelve ["ninguna plataforma"] solo si NO hay plataformas
        print(f"Faltan en ejecución completa: {resultado['faltan']}")

    def test_limpieza_no_borra_archivos_referenciados(self):
        """3. Limpieza que no borra archivos aún referenciados."""
        # Manifiesto escritorio actual (apunta a v23)
        escritorio = {
            "version": "0.5.1-prueba.23",
            "notes": "Prueba actual",
            "pub_date": "2026-11-30T10:00:00Z",
            "platforms": {
                "darwin-aarch64": {
                    "signature": "sig-mac",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz"
                },
                "linux-x86_64": {
                    "signature": "sig-linux",
                    "url": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed.OS_0.5.1-prueba.23_amd64.AppImage"
                }
            }
        }

        # Manifiesto Android actual (apunta a v23)
        android = {
            "version": "0.5.1-prueba.23",
            "versionCode": 5000001,
            "apk": "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed-os-0.5.1-prueba.23.apk",
            "sha256": "ab" * 32,
            "bytes": 1000000,
            "notas": "Android prueba",
            "pub_date": "2026-11-30T10:00:00Z",
            "canal": "pruebas"
        }

        # Archivos en la prerelease (incluye archivos de v22 que ya NO están referenciados, y v23 que SÍ)
        nombres = [
            "latest-prueba.json",
            "latest-prueba-android.json",
            "StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz",  # ANTIGUO - debería borrarse
            "StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz.sig",  # ANTIGUO - debería borrarse
            "StarSeed.OS_0.5.1-prueba.22_amd64.AppImage",  # ANTIGUO - debería borrarse
            "StarSeed.OS_0.5.1-prueba.22_amd64.AppImage.sig",  # ANTIGUO - debería borrarse
            "StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz",  # ACTUAL - NO borrar
            "StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz.sig",  # ACTUAL - NO borrar
            "StarSeed.OS_0.5.1-prueba.23_amd64.AppImage",  # ACTUAL - NO borrar
            "StarSeed.OS_0.5.1-prueba.23_amd64.AppImage.sig",  # ACTUAL - NO borrar
            "StarSeed-os-0.5.1-prueba.23.apk",  # ACTUAL - NO borrar
            "StarSeed-os-0.5.1-prueba.23.apk.sig"  # ACTUAL - NO borrar
        ]

        script = f'''
import {{ sobrantes }} from "{self.canal_pruebas.as_posix()}";
const escritorio = {json.dumps(escritorio)};
const android = {json.dumps(android)};
const nombres = {json.dumps(nombres)};
const resultado = sobrantes(nombres, {{ escritorio, android, version: "0.5.1-prueba.23" }});
console.log(JSON.stringify(resultado, null, 2));
'''
        rc, stdout, stderr = self._run_node(script)
        self.assertEqual(rc, 0, f"Error ejecutando node: {stderr}")

        sobrantes = json.loads(stdout.strip())

        # Archivos de v22 deberían estar en sobrantes (para borrar)
        self.assertIn("StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz", sobrantes)
        self.assertIn("StarSeed.OS_0.5.1-prueba.22_universal.app.tar.gz.sig", sobrantes)
        self.assertIn("StarSeed.OS_0.5.1-prueba.22_amd64.AppImage", sobrantes)
        self.assertIn("StarSeed.OS_0.5.1-prueba.22_amd64.AppImage.sig", sobrantes)

        # Archivos de v23 NO deberían estar en sobrantes (están referenciados)
        self.assertNotIn("StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz", sobrantes)
        self.assertNotIn("StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz.sig", sobrantes)
        self.assertNotIn("StarSeed.OS_0.5.1-prueba.23_amd64.AppImage", sobrantes)
        self.assertNotIn("StarSeed.OS_0.5.1-prueba.23_amd64.AppImage.sig", sobrantes)
        self.assertNotIn("StarSeed-os-0.5.1-prueba.23.apk", sobrantes)
        self.assertNotIn("StarSeed-os-0.5.1-prueba.23.apk.sig", sobrantes)

        # Los manifiestos NO deberían estar en sobrantes
        self.assertNotIn("latest-prueba.json", sobrantes)
        self.assertNotIn("latest-prueba-android.json", sobrantes)

    def test_mensaje_llano_app_sin_plataforma(self):
        """4. Mensaje llano en la app cuando falta la plataforma.
        Se prueba vía vitest en src/lib/actualizaciones/__tests__/rutas-y-errores-1108b.test.ts
        """
        # (DIR1206C) Antes lanzaba `npx vitest` con 60 s de tope desde esta prueba de Python. Con la Mac sin
        # memoria se cortaba por tiempo y, siendo el único rojo de 8681, frenó la publicación del 06-12 (53 commits).
        # Ese archivo ya lo corre vitest (CI · verificación web y la puerta del enjambre); aquí solo se comprueba que
        # sigue existiendo y cubriendo los errores en español. Para correrlo desde aquí: STARSEED_VITEST_DESDE_PY=1.
        import os
        import subprocess
        project_root = Path(__file__).parent.parent.parent
        prueba = project_root / "src/lib/actualizaciones/__tests__/rutas-y-errores-1108b.test.ts"
        self.assertTrue(prueba.exists(), "falta la prueba de vitest de los errores en español")
        texto = prueba.read_text(encoding="utf-8")
        self.assertIn("errores en español claro", texto)
        self.assertIn("Sin conexión", texto)
        if os.environ.get("STARSEED_VITEST_DESDE_PY") != "1":
            return
        result = subprocess.run(
            ["npx", "vitest", "run", str(prueba.relative_to(project_root))],
            capture_output=True, text=True, timeout=300, cwd=str(project_root)
        )
        self.assertEqual(result.returncode, 0, f"vitest falló: {result.stderr}\n{result.stdout}")

    def test_version_prueba_basada_en_ultima_publicada(self):
        """5. La versión de prueba se basa en la última PUBLICADA + 1, no en el número de ejecución."""
        script = f'''
import {{ plan, versionDePrueba, baseDePrueba, siguienteVersionPrueba, extraerNumeroPrueba }} from "{self.canal_pruebas.as_posix()}";

// Test extraerNumeroPrueba
console.log("extraerNumeroPrueba('0.5.1-prueba.23'):", extraerNumeroPrueba("0.5.1-prueba.23"));
if (extraerNumeroPrueba("0.5.1-prueba.23") !== 23) throw new Error("extraerNumeroPrueba falló");
if (extraerNumeroPrueba("0.5.0") !== null) throw new Error("extraerNumeroPrueba debe devolver null para versión oficial");

// Test siguienteVersionPrueba
const v1 = siguienteVersionPrueba("0.5.0", 100, "0.5.1-prueba.22");
console.log("siguienteVersionPrueba con última publicada:", v1);
if (v1 !== "0.5.1-prueba.23") throw new Error("Debe ser 0.5.1-prueba.23");

// Sin última publicada, usa ejecución
const v2 = siguienteVersionPrueba("0.5.0", 100, null);
console.log("siguienteVersionPrueba sin última publicada:", v2);
if (v2 !== "0.5.1-prueba.100") throw new Error("Debe usar número de ejecución como fallback");

// Test plan con última publicada
const p = plan("0.5.0", 100, null, "0.5.1-prueba.22");
console.log("plan version:", p.version);
if (p.version !== "0.5.1-prueba.23") throw new Error("plan.version debe ser 0.5.1-prueba.23");

console.log("TODAS LAS PRUEBAS PASARON");
'''
        rc, stdout, stderr = self._run_node(script)
        self.assertEqual(rc, 0, f"Error ejecutando node: {stderr}\n{stdout}")
        self.assertIn("TODAS LAS PRUEBAS PASARON", stdout)


if __name__ == "__main__":
    unittest.main()