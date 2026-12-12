#!/usr/bin/env python3
"""Verifica que toda dependencia de package.json está en package-lock.json con el mismo rango.

Uso: python3 scripts/puente/test_lock_coherente_1212.py
Sale con código 0 si todo coincide, 1 si hay faltantes o mismatches.
"""

import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple, Optional


class LockCoherenceError(Exception):
    """Excepción para errores de coherencia del lock."""
    pass


def _read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _get_lock_deps(lock_data: dict) -> Tuple[Dict[str, str], Dict[str, str]]:
    """Extrae dependencies y devDependencies de packages[''] del lock."""
    packages = lock_data.get("packages", {})
    root = packages.get("", {})
    deps = root.get("dependencies", {})
    dev_deps = root.get("devDependencies", {})
    return deps, dev_deps


def check_lock_coherence(
    package_json: Path, package_lock_json: Path
) -> Tuple[List[str], Dict[str, Tuple[str, str]]]:
    """
    Verifica coherencia entre package.json y package-lock.json.

    Returns:
        Tupla (missing, mismatched):
        - missing: lista de nombres de deps que faltan en el lock
        - mismatched: dict {dep: (rango_en_pkg, rango_en_lock)} para rangos distintos
    """
    pkg = _read_json(package_json)
    lock = _read_json(package_lock_json)

    lock_deps, lock_dev_deps = _get_lock_deps(lock)

    pkg_deps = pkg.get("dependencies", {})
    pkg_dev_deps = pkg.get("devDependencies", {})

    missing: List[str] = []
    mismatched: Dict[str, Tuple[str, str]] = {}

    # Check dependencies
    for name, version_range in pkg_deps.items():
        if name not in lock_deps:
            missing.append(name)
        elif lock_deps[name] != version_range:
            mismatched[name] = (version_range, lock_deps[name])

    # Check devDependencies
    for name, version_range in pkg_dev_deps.items():
        if name not in lock_dev_deps:
            missing.append(name)
        elif lock_dev_deps[name] != version_range:
            mismatched[name] = (version_range, lock_dev_deps[name])

    return missing, mismatched


def main() -> int:
    repo_root = Path(__file__).parent.parent.parent
    pkg_path = repo_root / "package.json"
    lock_path = repo_root / "package-lock.json"

    if not pkg_path.exists():
        print(f"ERROR: No existe {pkg_path}", file=sys.stderr)
        return 1
    if not lock_path.exists():
        print(f"ERROR: No existe {lock_path}", file=sys.stderr)
        return 1

    missing, mismatched = check_lock_coherence(pkg_path, lock_path)

    if missing:
        print("DEPENDENCIAS FALTANTES EN PACKAGE-LOCK.JSON:", file=sys.stderr)
        for dep in sorted(missing):
            print(f"  - {dep}", file=sys.stderr)

    if mismatched:
        print("RANGOS DE VERSIÓN QUE NO COINCIDEN:", file=sys.stderr)
        for dep, (pkg_range, lock_range) in sorted(mismatched.items()):
            print(f"  - {dep}: package.json={pkg_range}  package-lock.json={lock_range}", file=sys.stderr)

    if missing or mismatched:
        return 1

    print("OK: package.json y package-lock.json son coherentes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
