# -*- coding: utf-8 -*-
"""Módulo Python para el instalador del motor Genesis en el A1 (MOT1205B).

Lógica pura extraída para poder probarla sin systemd ni SSH.
El script shell `instalar_motor_a1.sh` usa este módulo.
"""
import os
import shutil
import subprocess
import sys

REPO_DEFECTO = "/home/starseed/starseed-system"
USUARIO_DEFECTO = "starseed"
MEMORIA_MAX_DEFECTO = "8G"
MEMORIA_MINIMA_GB = 2.0
BUILD_ID_PATH = ".next/BUILD_ID"


def generar_unidad(repo=REPO_DEFECTO, memoria_max=MEMORIA_MAX_DEFECTO, usuario=USUARIO_DEFECTO):
    """Genera el contenido de la unidad systemd starseed-genesis.service."""
    return f"""[Unit]
Description=StarSeed Genesis (A1) — motor de MetaGenesis
After=network.target
Wants=network-online.target

[Service]
Type=simple
User={usuario}
WorkingDirectory={repo}
Environment=STARSEED_MEDIO=oracle
Environment=STARSEED_DONDE=oracle
Environment=NODE_ENV=production
Environment=PORT=9002
ExecStart=/usr/bin/next start -p 9002
Restart=on-failure
RestartSec=10
MemoryMax={memoria_max}
MemoryHigh={memoria_max}
StandardOutput=journal
StandardError=journal
SyslogIdentifier=starseed-genesis

# Seguridad
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths={repo} /tmp /var/tmp

[Install]
WantedBy=multi-user.target
""".strip()


def memoria_libre_gb():
    """Memoria libre en GB (usa /proc/meminfo en Linux)."""
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for linea in f:
                if linea.startswith("MemAvailable:"):
                    kb = int(linea.split()[1])
                    return kb / (1024 * 1024)
    except (OSError, ValueError, IndexError):
        pass
    # Fallback: ps
    try:
        salida = subprocess.run(
            ["ps", "-eo", "rss=", "--no-headers"],
            capture_output=True, text=True, timeout=5
        ).stdout
        total_kb = sum(int(x) for x in salida.split() if x.isdigit())
        # Estimación burda: si no hay MemAvailable, asumimos 12 GB totales en A1
        return max(0.0, 12.0 - total_kb / (1024 * 1024))
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return 0.0


def hay_compilacion(repo=REPO_DEFECTO):
    """True si existe .next/BUILD_ID en el repo."""
    return os.path.exists(os.path.join(repo, BUILD_ID_PATH))


class Instalador:
    """Instalador idempotente del motor Genesis en el A1."""

    def __init__(self, repo=REPO_DEFECTO, memoria_max=MEMORIA_MAX_DEFECTO, usuario=USUARIO_DEFECTO, seco=False):
        self.repo = repo
        self.memoria_max = memoria_max
        self.usuario = usuario
        self.seco = seco
        self.ejecutado = False
        self._acciones = []

    def planificar(self):
        """Devuelve la lista de acciones que se ejecutarían (sin ejecutarlas)."""
        acciones = [
            f"Escribir unidad systemd en /etc/systemd/system/starseed-genesis.service",
            f"systemctl daemon-reload",
            f"systemctl enable --now starseed-genesis",
        ]
        if self.seco:
            acciones = ["[SECO] " + a for a in acciones]
        return acciones

    def _ejecutar(self, orden, **kwargs):
        """Ejecuta una orden si no es modo seco."""
        if self.seco:
            self._acciones.append(f"[SECO] {orden}")
            return MagicMock(returncode=0, stdout="")
        self._acciones.append(orden)
        self.ejecutado = True
        return subprocess.run(orden, shell=True, capture_output=True, text=True, **kwargs)

    def verificar_y_arrancar(self):
        """Verifica build y memoria, y arranca el servicio si todo está bien."""
        if not hay_compilacion(self.repo):
            return {"arrancado": False, "motivo": "No hay compilación (.next/BUILD_ID no existe). El motor no arranca."}

        libre = memoria_libre_gb()
        if libre < MEMORIA_MINIMA_GB:
            return {"arrancado": False, "motivo": f"Memoria libre insuficiente: {libre:.1f} GB < {MEMORIA_MINIMA_GB} GB mínimo."}

        # Escribir unidad
        unidad = generar_unidad(self.repo, self.memoria_max, self.usuario)
        ruta_unidad = "/etc/systemd/system/starseed-genesis.service"

        if not self.seco:
            try:
                os.makedirs(os.path.dirname(ruta_unidad), exist_ok=True)
                with open(ruta_unidad, "w", encoding="utf-8") as f:
                    f.write(unidad)
            except OSError as e:
                return {"arrancado": False, "motivo": f"No se pudo escribir la unidad: {e}"}

        # daemon-reload
        r = self._ejecutar("systemctl daemon-reload", timeout=30)
        if r.returncode != 0:
            return {"arrancado": False, "motivo": f"daemon-reload falló: {r.stderr}"}

        # enable --now
        r = self._ejecutar("systemctl enable --now starseed-genesis", timeout=60)
        if r.returncode != 0:
            return {"arrancado": False, "motivo": f"enable --now falló: {r.stderr}"}

        # Verificar que está activo
        r = self._ejecutar("systemctl is-active starseed-genesis", timeout=10)
        if r.returncode != 0 or r.stdout.strip() != "active":
            return {"arrancado": False, "motivo": f"El servicio no está activo: {r.stdout.strip()}"}

        return {"arrancado": True, "motivo": "Motor Genesis arrancado correctamente en el A1."}

    def main(self, argv=None):
        """Punto de entrada para el script shell."""
        argv = argv or sys.argv[1:]
        seco = "--seco" in argv or "-n" in argv

        if seco:
            print("=== MODO SECO (--seco) ===")
            print("El instalador NO hará cambios reales. Solo muestra qué haría:")
            for accion in self.planificar():
                print(f"  {accion}")
            print("=== FIN MODO SECO ===")
            return 0

        print("Instalando motor Genesis en el A1...")
        print(f"Repo: {self.repo}")
        print(f"Memoria máxima: {self.memoria_max}")
        print(f"Usuario: {self.usuario}")

        if not hay_compilacion(self.repo):
            print(f"ERROR: No hay compilación en {self.repo}/{BUILD_ID_PATH}")
            print("El motor NO se arranca. Compila primero con 'next build' en el repo.")
            return 1

        libre = memoria_libre_gb()
        print(f"Memoria libre: {libre:.1f} GB")
        if libre < MEMORIA_MINIMA_GB:
            print(f"ERROR: Memoria libre insuficiente ({libre:.1f} GB < {MEMORIA_MINIMA_GB} GB)")
            return 1

        resultado = self.verificar_y_arrancar()
        print(resultado["motivo"])
        return 0 if resultado["arrancado"] else 1


# Para compatibilidad con tests que importan subprocess.Mock
from unittest.mock import MagicMock


if __name__ == "__main__":
    # Permite ejecutar el módulo directamente para pruebas
    instalador = Instalador()
    sys.exit(instalador.main())
