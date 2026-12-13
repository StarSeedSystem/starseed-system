#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Guardia de JSON compartidos: cerrojo por archivo, copias y reposición.

Generaliza el patrón de scripts/puente/guardia_progreso.py a cualquier JSON compartido,
usando puente_io de DIR1212G.

POR QUÉ. Varios guiones leían y escribían JSON compartidos sin cerrojo: bastó UNA lectura
fallida mientras otro escribía encima y se perdieron datos. Ya había pasado con progreso.json
(SUP1207A). Este módulo generaliza el cerrojo por archivo, copias y reposición a cualquier
JSON compartido, usando puente_io de DIR1212G.

QUÉ HACE
  · `cerrojo(ruta, espera_s)`: el mismo flock por archivo que en guardia_progreso.
  · `leer_para_escribir(ruta, intentos, pausa_s)`: JSON ENTERO; {} solo si no existe y nunca
  existió; si no, `JsonIlegible`.
  · `escribir(ruta, datos)`: a un temporal propio y os.replace.
  · `cambiar_si_siguen_igual(ruta, visto, cambiado, ids, espera_s)`: escribe SOLO las entradas
  `ids` de `cambiado`, sobre el estado de AHORA y bajo el cerrojo.
  · `vigilar(ruta, carpeta, ahora, espera_s)`: una pasada de autocuración.
  · `copias(carpeta)`: nombres de las copias.
  · `leer_copia(ruta)`: lee una copia comprimida.
  · `reponer(copia, ruta, carpeta, ahora, respetar, espera_s)`: funde la copia con lo que hay
  AHORA, bajo el cerrojo.
  · `copiar(datos, carpeta, ahora)`: guarda una copia y retira las que sobran.
  · `copias_a_quitar(nombres, ahora)`: nombres a eliminar.
  · `es_perdida(n_ahora, n_copia)`: ¿Faltan de golpe demasiadas tareas respecto a la última
  copia buena?
  · `fusionar(copia, ahora, respetar)`: funde la copia con lo que hay ahora.
  · `main(argv)`: CLI.

  python3 scripts/puente/guardia_json.py estado
  python3 scripts/puente/guardia_json.py restaurar COPIA [--respetar ID,ID] [--aplicar]
  python3 scripts/puente/guardia_json.py aceptar
"""
import contextlib
import fcntl
import gzip
import json
import os
import sys
import time

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class JsonIlegible(TimeoutError):


# ── leer y escribir ──────────────────────────────────────────────────────────────────────
@contextlib.contextmanager
def cerrojo(espera_s=60, ruta=None):



def leer_para_escribir(ruta, intentos=20, pausa_s=0.25):



def escribir(ruta, datos):



def cambiar_si_siguen_igual(ruta, visto, cambiado, ids, espera_s=60):



# ── decidir (PURAS) ──────────────────────────────────────────────────────────────────────
def es_perdida(n_ahora, n_copia):


def fusionar(copia, ahora, respetar=()):


def copias_a_quitar(nombres, ahora):



# ── efectos ──────────────────────────────────────────────────────────────────────────────
def copias(carpeta=None):


def leer_copia(ruta):


def _guardar_gz(carpeta, prefijo, datos, ahora):


def copiar(datos, carpeta=None, ahora=None):


def reponer(copia, ruta=None, carpeta=None, ahora=None, respetar=(), espera_s=60):


def vigilar(ruta=None, carpeta=None, ahora=None, espera_s=60):


def main(argv):


if __name__ == "__main__":

