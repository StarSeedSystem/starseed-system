#!/usr/bin/env python3
"""
Prueba para LZ060B: valida que el workflow native-build.yml ya no usa
`--appimage-extract usr/bin/AppRun.wrapped` y en su lugar hace extracción
completa seguida de búsqueda con `find`.
"""

import subprocess
import sys
import tempfile
import os
from pathlib import Path

# (SUP1214A) La raíz del repo sale de este archivo, no del directorio actual: así la prueba
# pasa igual desde la raíz que desde scripts/puente.
RAIZ = Path(__file__).resolve().parents[2]


def test_workflow_no_partial_extract():
    """Verifica que el paso de validación ya no usa extracción parcial."""
    workflow_path = RAIZ / ".github/workflows/native-build.yml"
    content = workflow_path.read_text(encoding="utf-8")

    # No debe aparecer el patrón problemático
    assert "--appimage-extract usr/bin/AppRun.wrapped" not in content, \
        "El workflow aún usa extracción parcial (--appimage-extract usr/bin/AppRun.wrapped)"

    # Debe aparecer la extracción completa sin patrón
    assert "--appimage-extract >extract.log 2>&1" in content or "--appimage-extract >>extract.log 2>&1" in content, \
        "El workflow no usa extracción completa (--appimage-extract sin patrón)"

    # Debe usar find para buscar AppRun.wrapped
    assert 'find "$TMPDIR/squashfs-root" -maxdepth 3 -name "AppRun.wrapped"' in content, \
        "El workflow no busca AppRun.wrapped con find -maxdepth 3"

    print("✓ Workflow: no usa extracción parcial, usa extracción completa + find")


def test_fake_appimage_simulation():
    """Simula un AppImage falso y ejecuta el bloque de validación extraído."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Crear un "AppImage" falso: un script que al recibir --appimage-extract
        # crea squashfs-root/AppRun.wrapped con cabecera ELF
        fake_appimage = tmpdir / "fake.AppImage"
        fake_appimage.write_text("""#!/bin/bash
# AppImage falso para prueba
if [[ "$1" == "--appimage-extract" ]]; then
    mkdir -p squashfs-root/usr/bin
    # Crear AppRun.wrapped con magic ELF (\\x7fELF)
    printf '\\x7fELF\\x02\\x01\\x01\\x00' > squashfs-root/usr/bin/AppRun.wrapped
    echo "Extracción simulada completada"
    exit 0
fi
echo "Uso: $0 --appimage-extract"
exit 1
""", encoding="utf-8")
        fake_appimage.chmod(0o755)

        # Extraer el bloque de validación del workflow (líneas 670-737 aprox)
        # y adaptarlo para usar nuestro fake_appimage
        validation_script = f"""#!/bin/bash
set -eu
APPIMAGE="{fake_appimage}"
echo "Validando AppImage: $APPIMAGE"

# 1. Verificar que el AppImage es ELF (nuestro fake no lo es, saltamos esta comprobación para la prueba)
# head -c4 "$APPIMAGE" | od -An -tx1 | grep -q "7f 45 4c 46" || {{ echo "::error::AppImage no es ELF"; exit 1; }}
# echo "✓ AppImage es ELF válido"

# 2. Extraer el AppImage COMPLETO en TMPDIR y buscar AppRun.wrapped con find
TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT
APPIMAGE_ABS="$(realpath "$APPIMAGE")"
(cd "$TMPDIR" && "$APPIMAGE_ABS" --appimage-extract >extract.log 2>&1) || {{
  echo "::error::Falló la extracción completa del AppImage"
  cat "$TMPDIR/extract.log"
  exit 1
}}
APPrun=""
APPrun=$(find "$TMPDIR/squashfs-root" -maxdepth 3 -name "AppRun.wrapped" -type f 2>/dev/null | head -n1)
if [ -z "$APPrun" ]; then
  APPrun=$(find "$TMPDIR/squashfs-root" -maxdepth 3 -name "AppRun" -type f 2>/dev/null | head -n1)
fi
if [ -z "$APPrun" ]; then
  echo "::error::AppRun.wrapped no encontrado tras extracción completa"
  find "$TMPDIR/squashfs-root" -maxdepth 3 2>/dev/null || true
  exit 1
fi
# Usar patrón flexible para coincidir con salida de od (espacios variables)
if ! head -c4 "$APPrun" | od -An -tx1 | grep -qE "7f[[:space:]]+45[[:space:]]+4c[[:space:]]+46"; then
  echo "::error::AppRun.wrapped no es un binario ELF"
  echo "Primeros bytes: $(head -c4 "$APPrun" | od -An -tx1)"
  exit 1
fi
echo "✓ AppRun.wrapped es ELF válido"
"""

        script_path = tmpdir / "test_validation.sh"
        script_path.write_text(validation_script, encoding="utf-8")
        script_path.chmod(0o755)

        # Ejecutar el script de validación
        result = subprocess.run(
            ["bash", str(script_path)],
            capture_output=True,
            text=True,
            cwd=tmpdir
        )

        print(f"STDOUT:\n{result.stdout}")
        if result.stderr:
            print(f"STDERR:\n{result.stderr}")
        print(f"Return code: {result.returncode}")

        assert result.returncode == 0, f"La validación falló con código {result.returncode}"
        assert "✓ AppRun.wrapped es ELF válido" in result.stdout, \
            "La salida no contiene '✓ AppRun.wrapped es ELF válido'"

        print("✓ Simulación: AppImage falso validado correctamente")


def main():
    print("=== Prueba LZ060B: Validación AppImage Linux ===\n")

    test_workflow_no_partial_extract()
    print()

    test_fake_appimage_simulation()
    print()

    print("=== TODAS LAS PRUEBAS PASARON ===")


if __name__ == "__main__":
    main()