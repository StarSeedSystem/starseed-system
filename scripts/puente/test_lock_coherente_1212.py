#!/usr/bin/env python3
"""Tests para lock_coherente_1212.py - verifica coherencia package.json vs package-lock.json"""

import json
import tempfile
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
from lock_coherente_1212 import check_lock_coherence, LockCoherenceError


def test_all_deps_in_lock_with_same_range():
    """Todas las deps de package.json están en package-lock.json con mismo rango"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {
            "dependencies": {"foo": "^1.0.0", "bar": "~2.0.0"},
            "devDependencies": {"baz": "^3.0.0"},
        }
        lock = {
            "packages": {
                "": {
                    "dependencies": {"foo": "^1.0.0", "bar": "~2.0.0"},
                    "devDependencies": {"baz": "^3.0.0"},
                }
            }
        }
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert missing == []
        assert mismatched == {}


def test_missing_dependency_in_lock():
    """Falla si una dependencia falta en el lock"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {"dependencies": {"foo": "^1.0.0", "missing": "^2.0.0"}}
        lock = {"packages": {"": {"dependencies": {"foo": "^1.0.0"}}}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert "missing" in missing
        assert mismatched == {}


def test_mismatched_version_range():
    """Falla si el rango de versión no coincide"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {"dependencies": {"foo": "^1.0.0"}}
        lock = {"packages": {"": {"dependencies": {"foo": "~1.0.0"}}}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert missing == []
        assert "foo" in mismatched
        assert mismatched["foo"] == ("^1.0.0", "~1.0.0")


def test_dev_dependency_missing():
    """Falla si una devDependency falta en el lock"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {"devDependencies": {"foo": "^1.0.0", "missing": "^2.0.0"}}
        lock = {"packages": {"": {"devDependencies": {"foo": "^1.0.0"}}}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert "missing" in missing
        assert mismatched == {}


def test_dev_dependency_mismatched():
    """Falla si devDependency tiene rango distinto en lock"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {"devDependencies": {"foo": "^1.0.0"}}
        lock = {"packages": {"": {"devDependencies": {"foo": "~1.0.0"}}}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert missing == []
        assert "foo" in mismatched
        assert mismatched["foo"] == ("^1.0.0", "~1.0.0")


def test_empty_package_json():
    """package.json sin deps no falla"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {}
        lock = {"packages": {"": {}}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert missing == []
        assert mismatched == {}


def test_lock_packages_empty():
    """lock sin packages[''] trata como vacío"""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = {"dependencies": {"foo": "^1.0.0"}}
        lock = {"packages": {}}
        pkg_path = Path(tmp) / "package.json"
        lock_path = Path(tmp) / "package-lock.json"
        pkg_path.write_text(json.dumps(pkg))
        lock_path.write_text(json.dumps(lock))
        missing, mismatched = check_lock_coherence(pkg_path, lock_path)
        assert "foo" in missing


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
