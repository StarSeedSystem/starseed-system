#!/usr/bin/env python3
"""Test para ANT0102: nodo-linux.sh no debe elegir teléfono automáticamente sin terminal interactiva."""
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


class TestNodoLinuxTelefono(unittest.TestCase):
    """Pruebas para el comportamiento de vincular teléfono en nodo-linux.sh."""

    def setUp(self):
        self.script_path = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "..", "..",
            "deploy", "internet-gratuito", "nodo-linux.sh"
        )
        self.script_path = os.path.realpath(self.script_path)

    def _run_vincular_with_mock(self, telefonos_output, env=None, stdin_tty=False):
        """Ejecuta la función vincular con bluetoothctl mockeado."""
        env = env or os.environ.copy()
        # Crear un script de prueba que extraiga solo la función vincular
        test_script = f"""
#!/usr/bin/env bash
set -euo pipefail

# Mock de bluetoothctl
bluetoothctl() {{
    if [[ "$1" == "devices" ]]; then
        echo "{telefonos_output}"
    elif [[ "$1" == "info" ]]; then
        case "$2" in
            "AA:BB:CC:DD:EE:FF") echo -e "Name: Telefono1\\nIcon: phone\\nConnected: no\\nPaired: yes" ;;
            "11:22:33:44:55:66") echo -e "Name: Telefono2\\nIcon: phone\\nConnected: no\\nPaired: yes" ;;
            "77:88:99:AA:BB:CC") echo -e "Name: Telefono3\\nIcon: phone\\nConnected: no\\nPaired: yes" ;;
            *) echo "Device not found" ;;
        esac
    elif [[ "$1" == "show" ]]; then
        echo "Name: NodoStarSeed"
    else
        echo "unknown command"
    fi
}}
export -f bluetoothctl

# Mock de nmcli (no se usa en vincular pero por si acaso)
nmcli() {{ echo "mocked"; }}
export -f nmcli

# Mock de decir/morir/tiene
decir() {{ printf '%s\\n' "$*"; }}
morir() {{ printf 'ERROR: %s\\n' "$*" >&2; exit 1; }}
tiene() {{ command -v "$1" >/dev/null 2>&1; }}
export -f decir morir tiene

# Mock de funciones auxiliares que usa vincular
dato() {{ bluetoothctl info "$1" 2>/dev/null | sed -n "s/^[[:space:]]*$2: //p" | head -n1; }}
export -f dato

telefonos() {{ # Paired | (nada: todos los que se ven)
    local m
    for m in $(bluetoothctl devices ${{1:+"$1"}} 2>/dev/null | sed -n 's/^Device \\([0-9A-F:]*\\) .*/\\1/p'); do
        ! bluetoothctl info "$m" 2>/dev/null | grep -q 'Icon: phone' || echo "$m"
    done
}}
export -f telefonos

# Simular que no hay terminal interactiva si se pide
if [ "$STDIN_TTY" = "0" ]; then
    exec 0</dev/null
fi

# Extraer la función vincular del script original (desde 'vincular()' hasta la siguiente función)
# Usamos sed para extraer solo la función vincular
VINCULAR_FUNC=$(sed -n '/^vincular\\(\\)/,/^[a-z_][a-z_]*\\(\\)/p' "{self.script_path}" | head -n -1)
eval "$VINCULAR_FUNC"

# Ejecutar vincular directamente
vincular
"""
        with tempfile.NamedTemporaryFile(mode='w', suffix='.sh', delete=False) as f:
            f.write(test_script)
            test_file = f.name

        try:
            os.chmod(test_file, 0o755)
            result = subprocess.run(
                ["bash", test_file],
                capture_output=True,
                text=True,
                env=env,
                timeout=30
            )
            return result.returncode, result.stdout, result.stderr
        finally:
            os.unlink(test_file)

    def test_multiple_phones_no_tty_no_env_fails(self):
        """Con varios teléfonos y sin terminal interactiva ni STARSEED_TELEFONO, debe fallar."""
        telefonos = "Device AA:BB:CC:DD:EE:FF Telefono1\nDevice 11:22:33:44:55:66 Telefono2"
        env = os.environ.copy()
        env.pop("STARSEED_TELEFONO", None)
        # Forzar que no haya TTY
        env["STDIN_TTY"] = "0"

        code, stdout, stderr = self._run_vincular_with_mock(telefonos, env=env)

        # Debe fallar (código != 0) y mostrar los teléfonos disponibles
        self.assertNotEqual(code, 0, "Debe fallar cuando hay varios teléfonos sin terminal ni variable de entorno")
        self.assertIn("Telefono1", stdout + stderr)
        self.assertIn("Telefono2", stdout + stderr)
        self.assertIn("STARSEED_TELEFONO", stdout + stderr)

    def test_multiple_phones_with_env_mac_works(self):
        """Con varios teléfonos y STARSEED_TELEFONO=MAC, debe usar ese teléfono."""
        telefonos = "Device AA:BB:CC:DD:EE:FF Telefono1\nDevice 11:22:33:44:55:66 Telefono2"
        env = os.environ.copy()
        env["STARSEED_TELEFONO"] = "11:22:33:44:55:66"
        env["STDIN_TTY"] = "0"

        code, stdout, stderr = self._run_vincular_with_mock(telefonos, env=env)

        # Debe tener éxito y usar Telefono2
        self.assertEqual(code, 0, f"Debe tener éxito con STARSEED_TELEFONO=MAC. stdout: {stdout}, stderr: {stderr}")
        self.assertIn("Telefono2", stdout)

    def test_multiple_phones_with_env_name_works(self):
        """Con varios teléfonos y STARSEED_TELEFONO=nombre, debe usar ese teléfono."""
        telefonos = "Device AA:BB:CC:DD:EE:FF Telefono1\nDevice 11:22:33:44:55:66 Telefono2"
        env = os.environ.copy()
        env["STARSEED_TELEFONO"] = "Telefono1"
        env["STDIN_TTY"] = "0"

        code, stdout, stderr = self._run_vincular_with_mock(telefonos, env=env)

        # Debe tener éxito y usar Telefono1
        self.assertEqual(code, 0, f"Debe tener éxito con STARSEED_TELEFONO=nombre. stdout: {stdout}, stderr: {stderr}")
        self.assertIn("Telefono1", stdout)

    def test_single_phone_no_tty_works(self):
        """Con un solo teléfono y sin terminal interactiva, debe funcionar (comportamiento actual)."""
        telefonos = "Device AA:BB:CC:DD:EE:FF Telefono1"
        env = os.environ.copy()
        env.pop("STARSEED_TELEFONO", None)
        env["STDIN_TTY"] = "0"

        code, stdout, stderr = self._run_vincular_with_mock(telefonos, env=env)

        # Debe tener éxito y usar el único teléfono
        self.assertEqual(code, 0, f"Debe tener éxito con un solo teléfono. stdout: {stdout}, stderr: {stderr}")
        self.assertIn("Telefono1", stdout)

    def test_multiple_phones_with_tty_works(self):
        """Con varios teléfonos y terminal interactiva, debe funcionar (comportamiento actual)."""
        telefonos = "Device AA:BB:CC:DD:EE:FF Telefono1\nDevice 11:22:33:44:55:66 Telefono2"
        env = os.environ.copy()
        env.pop("STARSEED_TELEFONO", None)
        env["STDIN_TTY"] = "1"  # Simular TTY

        # Nota: Esta prueba es más compleja porque requiere interacción real
        # La omitimos por ahora ya que el comportamiento con TTY no cambia
        self.skipTest("Comportamiento con TTY no cambia, requiere interacción real")


if __name__ == "__main__":
    unittest.main()
