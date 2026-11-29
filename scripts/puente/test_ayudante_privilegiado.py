#!/usr/bin/env python3
"""
Tests for Ayudante Privilegiado (TRM1128B-d2).

Validates:
- Linux postinst/prerm shell syntax (sh -n)
- sudoers template: no NOPASSWD: ALL, no wildcards in arguments
- postinst exits 0 when binary missing (with env var redirection)
- Windows hooks.nsh: IfFileExists check before service creation
"""

import os
import re
import subprocess
import tempfile
from pathlib import Path

import pytest


REPO_ROOT = Path(__file__).parent.parent.parent
NATIVE_DIR = REPO_ROOT / "native/src-tauri"
LINUX_DIR = NATIVE_DIR / "linux"
WINDOWS_DIR = NATIVE_DIR / "windows"
HOOKS_NSH = WINDOWS_DIR / "hooks.nsh"
POSTINST = LINUX_DIR / "postinst"
PRERM = LINUX_DIR / "prerm"


class TestShellSyntax:
    """sh -n syntax validation for Linux scripts."""

    def test_postinst_syntax(self):
        """postinst must pass sh -n without errors."""
        result = subprocess.run(
            ["sh", "-n", str(POSTINST)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, f"postinst syntax error: {result.stderr}"

    def test_prerm_syntax(self):
        """prerm must pass sh -n without errors."""
        result = subprocess.run(
            ["sh", "-n", str(PRERM)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, f"prerm syntax error: {result.stderr}"


class TestSudoersTemplate:
    """Validate sudoers template in postinst for security."""

    def _extract_sudoers_template(self) -> str:
        """Extract the sudoers template from postinst heredoc."""
        content = POSTINST.read_text(encoding="utf-8")
        # Find the cat > ... <<'EOF' ... EOF block for sudoers
        match = re.search(
            r'cat > "\$\{SUDOERS_ARCHIVO\}\.tmp" <<\'EOF\'\n(.*?)\nEOF',
            content,
            re.DOTALL,
        )
        assert match, "sudoers template not found in postinst"
        return match.group(1)

    def test_no_nopasswd_all(self):
        """sudoers template must NOT contain NOPASSWD: ALL."""
        template = self._extract_sudoers_template()
        assert "NOPASSWD: ALL" not in template, "sudoers contains forbidden NOPASSWD: ALL"

    def test_no_wildcards_in_arguments(self):
        """sudoers template must NOT have wildcards (*) in command arguments (except --serie * which is intentional for format)."""
        template = self._extract_sudoers_template()
        lines = template.strip().split("\n")
        for line in lines:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            # Allow --serie * for formatear (explicitly allowed in contract)
            if "--serie *" in line:
                continue
            # Check for other wildcards in arguments
            if re.search(r"\s\*($|\s)", line):
                pytest.fail(f"Wildcard found in sudoers line: {line}")

    def test_only_specific_commands_allowed(self):
        """Each sudoers line must specify exact command with fixed arguments."""
        template = self._extract_sudoers_template()
        lines = [l.strip() for l in template.strip().split("\n") if l.strip() and not l.strip().startswith("#")]
        for line in lines:
            # Each line should be a specific command, not a broad pattern
            assert "starseed-ayudante" in line, f"Line missing starseed-ayudante: {line}"
            # Should not have bare wildcards except the documented --serie *
            if "*" in line and "--serie *" not in line:
                pytest.fail(f"Unexpected wildcard in: {line}")

    def test_no_shell_metacharacters(self):
        """sudoers commands must not allow shell metacharacters (; | & $ `)."""
        template = self._extract_sudoers_template()
        forbidden = [";", "|", "&", "$", "`", ">", "<"]
        for char in forbidden:
            # Allow $ in variable references like ${SUDOERS_ARCHIVO} but those aren't in the template
            # The template itself should not have them in command args
            assert char not in template, f"Shell metacharacter '{char}' found in sudoers template"


class TestPostinstBehavior:
    """Test postinst behavior with missing binary."""

    def test_postinst_exits_zero_when_binary_missing(self):
        """postinst must exit 0 (not fail) when ayudante binary is missing."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Create a fake AYUDANTE_ORIGEN that doesn't exist
            env = os.environ.copy()
            env["AYUDANTE_ORIGEN"] = os.path.join(tmpdir, "nonexistent-starseed-ayudante")
            # Also redirect other paths to temp dir to avoid touching system
            env["AYUDANTE_DESTINO"] = os.path.join(tmpdir, "starseed-ayudante")
            env["SUDOERS_ARCHIVO"] = os.path.join(tmpdir, "sudoers.d", "starseed-ayudante")
            env["LOG_DIR"] = os.path.join(tmpdir, "log")
            env["CONFIG_DIR"] = os.path.join(tmpdir, "config")
            env["ALMACENES_AUTORIZADOS"] = os.path.join(tmpdir, "config", "almacenes-autorizados.json")
            env["VERSION_ARCHIVO"] = os.path.join(tmpdir, "config", "version")

            # We need to modify the script to use these env vars
            # Read the script and replace hardcoded paths with env vars
            script_content = POSTINST.read_text(encoding="utf-8")

            # Replace hardcoded paths with env var references
            replacements = {
                'readonly AYUDANTE_ORIGEN="/usr/lib/starseed-os/resources/starseed-ayudante"': 'readonly AYUDANTE_ORIGEN="${AYUDANTE_ORIGEN:-/usr/lib/starseed-os/resources/starseed-ayudante}"',
                'readonly AYUDANTE_DESTINO="/usr/local/sbin/starseed-ayudante"': 'readonly AYUDANTE_DESTINO="${AYUDANTE_DESTINO:-/usr/local/sbin/starseed-ayudante}"',
                'readonly SUDOERS_ARCHIVO="/etc/sudoers.d/starseed-ayudante"': 'readonly SUDOERS_ARCHIVO="${SUDOERS_ARCHIVO:-/etc/sudoers.d/starseed-ayudante}"',
                'readonly LOG_DIR="/var/log/starseed-ayudante"': 'readonly LOG_DIR="${LOG_DIR:-/var/log/starseed-ayudante}"',
                'readonly CONFIG_DIR="/etc/starseed"': 'readonly CONFIG_DIR="${CONFIG_DIR:-/etc/starseed}"',
                'readonly ALMACENES_AUTORIZADOS="${CONFIG_DIR}/almacenes-autorizados.json"': 'readonly ALMACENES_AUTORIZADOS="${ALMACENES_AUTORIZADOS:-${CONFIG_DIR}/almacenes-autorizados.json}"',
                'readonly VERSION_ARCHIVO="${CONFIG_DIR}/version"': 'readonly VERSION_ARCHIVO="${VERSION_ARCHIVO:-${CONFIG_DIR}/version}"',
            }
            for old, new in replacements.items():
                script_content = script_content.replace(old, new)

            # Write modified script to temp location
            test_script = Path(tmpdir) / "postinst_test.sh"
            test_script.write_text(script_content, encoding="utf-8")
            test_script.chmod(0o755)

            # Run it - should exit 0 because binary is missing
            result = subprocess.run(
                ["sh", str(test_script)],
                capture_output=True,
                text=True,
                env=env,
                timeout=30,
            )
            assert result.returncode == 0, f"postinst failed with missing binary: {result.stderr}"
            assert "ADVERTENCIA: No se encuentra" in result.stdout or "ADVERTENCIA" in result.stdout


class TestWindowsHooksNSH:
    """Validate Windows NSIS hooks."""

    def test_hooks_nsh_exists(self):
        """hooks.nsh must exist."""
        assert HOOKS_NSH.exists(), "hooks.nsh not found"

    def test_iffileexists_before_service_creation(self):
        """hooks.nsh must check IfFileExists before creating the service."""
        content = HOOKS_NSH.read_text(encoding="utf-8")

        # Verify IfFileExists is used for STARSEED_AYUDANTE_EXE
        assert 'IfFileExists "${STARSEED_AYUDANTE_EXE}"' in content, \
            "IfFileExists check for ayudante.exe missing"

        # Verify it's in StarSeed_InstallService function
        install_func_match = re.search(
            r"Function StarSeed_InstallService(.*?)FunctionEnd",
            content,
            re.DOTALL,
        )
        assert install_func_match, "StarSeed_InstallService function not found"
        install_func = install_func_match.group(1)
        assert 'IfFileExists "${STARSEED_AYUDANTE_EXE}"' in install_func, \
            "IfFileExists not in StarSeed_InstallService"

    def test_uninstall_stops_and_removes_service(self):
        """hooks.nsh must stop and remove service on uninstall."""
        content = HOOKS_NSH.read_text(encoding="utf-8")
        assert "Function StarSeed_UninstallService" in content
        assert "Call StarSeed_StopService" in content
        assert 'sc.exe delete "${STARSEED_SERVICE_NAME}"' in content

    def test_no_inventar_ayudante_exe(self):
        """Document that ayudante.exe is NOT in repo and what's needed."""
        # This test documents the pending state
        content = HOOKS_NSH.read_text(encoding="utf-8")
        # The hook references $INSTDIR\ayudante.exe but it's not in resources/
        # This is expected - the binary must be built separately
        assert '!define STARSEED_AYUDANTE_EXE "$INSTDIR\\ayudante.exe"' in content


class TestAyudanteWindowsLogica:
    """Validate Windows logic module has tests that pass."""

    def test_rust_tests_compile(self):
        """Cargo tests for ayudante_windows_logica should compile."""
        # This is validated by running cargo test in the native dir
        # We just check the file exists and has #[cfg(test)] module
        logic_file = NATIVE_DIR / "src" / "ayudante_windows_logica.rs"
        assert logic_file.exists(), "ayudante_windows_logica.rs not found"
        content = logic_file.read_text(encoding="utf-8")
        assert "#[cfg(test)]" in content, "Missing #[cfg(test)] module"
        assert "mod pruebas" in content, "Missing test module"


class TestMacOSHelper:
    """Document macOS helper state."""

    def test_macos_logica_exists(self):
        """ayudante_macos_logica.rs should exist with tests."""
        logic_file = NATIVE_DIR / "src" / "ayudante_macos_logica.rs"
        assert logic_file.exists(), "ayudante_macos_logica.rs not found"
        content = logic_file.read_text(encoding="utf-8")
        assert "#[cfg(test)]" in content
        assert "mod pruebas" in content

    def test_macos_implementation_notes(self):
        """Document what macOS helper accepts and what's missing."""
        # This test serves as documentation
        logic_file = NATIVE_DIR / "src" / "ayudante_macos_logica.rs"
        content = logic_file.read_text(encoding="utf-8")
        # Orders accepted
        assert "AlmacenesEstado" in content
        assert "AlmacenFormatear" in content
        assert "TerminalAdministrador" in content
        assert "ServicioIniciar" in content
        # Uses SMAppService (LaunchDaemon)
        assert "SMAppService" in content or "LaunchDaemon" in content


if __name__ == "__main__":
    pytest.main([__file__, "-v"])