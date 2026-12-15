"""Pruebas para historial_poda.py · plan_poda y aplicar_poda."""

import pytest
from datetime import datetime, timezone


def hacer_parte(desde, hasta, bytes=100, id_min=1, fijada=False):
    return {
        "desde": desde,
        "hasta": hasta,
        "bytes": bytes,
        "id_min": id_min,
        "id_max": id_min + 100,
        "fijada": fijada,
        "archivo": f"partes/eventos-{id_min}.jsonl.gz",
    }


@pytest.fixture
def indice_con_siete_partes():
    """7 partes con diversas edades para pruebas."""
    ahora = datetime.now(timezone.utc).timestamp()
    return {
        "partes": [
            hacer_parte(ahora - 200 * 86400, ahora - 190 * 86400, bytes=50, id_min=1),   # 200 días, con fecha
            hacer_parte(ahora - 180 * 86400, ahora - 170 * 86400, bytes=80, id_min=2),   # 180 días, con fecha
            hacer_parte(ahora - 100 * 86400, ahora - 90 * 86400, bytes=120, id_min=3),   # 100 días, con fecha
            hacer_parte(ahora - 50 * 86400, ahora - 40 * 86400, bytes=200, id_min=4),    # 50 días, con fecha
            hacer_parte(ahora - 10 * 86400, ahora - 5 * 86400, bytes=300, id_min=5),     # 10 días, con fecha
            hacer_parte(None, None, bytes=150, id_min=6, fijada=True),                     # sin fecha, fijada
            hacer_parte(ahora - 300 * 86400, ahora - 290 * 86400, bytes=60, id_min=7),   # 300 días, con fecha
        ]
    }


@pytest.fixture
def indice_con_dieciséis_partes():
    """16 partes para probar minimo_partes=12."""
    ahora = datetime.now(timezone.utc).timestamp()
    partes = []
    for i in range(16):
        dias = (16 - i) * 20  # 300, 280, 260, ..., 20, 0 días
        desde = ahora - dias * 86400
        hasta = desde + 86400
        bytes_val = i * 10 + 50
        fij = i == 15  # la última está fijada
        partes.append(hacer_parte(desde, hasta, bytes=bytes_val, id_min=i + 1, fijada=fij))
    return {"partes": partes}


class TestPlanPoda:
    def test_plan_vacio_con_indice_vacio(self):
        from scripts.puente.historial_poda import plan_poda
        resultado = plan_poda({"partes": []}, ahora=datetime.now(timezone.utc).timestamp())
        assert resultado["podar"] == []
        assert resultado["conservar"] == 0
        assert resultado["bytes_liberados"] == 0

    def test_nunca_podar_las_minimo_partes_mas_recientes(self, indice_con_dieciséis_partes):
        from scripts.puente.historial_poda import plan_poda
        resultado = plan_poda(indice_con_dieciséis_partes, ahora=datetime.now(timezone.utc).timestamp(), minimo_partes=12)
        ids_podar = {p["id"] for p in resultado["podar"]}
        # Con 16 partes y minimo_partes=12, solo las 4 más viejas pueden podarse
        # Las 12 más recientes (ids 13-16) nunca deben podarse
        for i in range(13, 17):
            assert i not in ids_podar, f"La parte id={i} (más reciente) nunca debe podarse"

    def test_partes_con_marca_fijada_se_conservan(self, indice_con_siete_partes):
        from scripts.puente.historial_poda import plan_poda
        resultado = plan_poda(indice_con_siete_partes, ahora=datetime.now(timezone.utc).timestamp(), minimo_partes=1)
        ids_podar = {p["id"] for p in resultado["podar"]}
        # La parte fijada (id=6) no debe aparecer en podar
        assert 6 not in ids_podar, "La parte con marca fijada nunca debe podarse"

    def test_partes_sin_fecha_valida_se_conservan(self, indice_con_siete_partes):
        from scripts.puente.historial_poda import plan_poda
        # La parte id=6 tiene desde=None/hasta=None -> se conserva
        resultado = plan_poda(indice_con_siete_partes, ahora=datetime.now(timezone.utc).timestamp(), minimo_partes=1)
        ids_podar = {p["id"] for p in resultado["podar"]}
        assert 6 not in ids_podar, "La parte sin fecha válida nunca debe podarse"

    def test_solo_viejas_de_mas_de_dias_conservar_se_podan(self, indice_con_siete_partes):
        from scripts.puente.historial_poda import plan_poda
        # Con minimo_partes=1 y dias_conservar=180:
        # - id=1: 200 días > 180 -> podar
        # - id=2: 180 días = 180, no > 180 -> conservar
        # - id=3: 100 días < 180 -> conservar
        # - id=7: 300 días > 180 -> podar
        resultado = plan_poda(indice_con_siete_partes, ahora=datetime.now(timezone.utc).timestamp(), dias_conservar=180, minimo_partes=1)
        ids_podar = {p["id"] for p in resultado["podar"]}
        assert 1 in ids_podar, "La parte de 200 días debe proponerse para poda"
        assert 2 not in ids_podar, "La parte de 180 días exactas no debe podarse (no > 180)"
        assert 7 in ids_podar, "La parte de 300 días debe proponerse para poda"

    def test_bytes_liberados_calculados_correctamente(self, indice_con_siete_partes):
        from scripts.puente.historial_poda import plan_poda
        resultado = plan_poda(indice_con_siete_partes, ahora=datetime.now(timezone.utc).timestamp(), dias_conservar=180, minimo_partes=1)
        # Solo id=1 (50 bytes) y id=7 (60 bytes) se podan si pasan el filtro de días
        # id=1: 200 > 180 → podar, id=7: 300 > 180 → podar
        assert resultado["bytes_liberados"] == 110, f"Expected 110 (50+60), got {resultado['bytes_liberados']}"

    def test_conservar_cuenta_total(self, indice_con_siete_partes):
        from scripts.puente.historial_poda import plan_poda
        # 7 partes totales - 2 podar (id=1 y id=7) = 5 conservadas
        # id=6 (fijada) conserved, id=2 (180 exact) conserved, id=3,4,5 conserved
        # id=1 and id=7 podar
        # So conserved = 5 (ids 2,3,4,5,6)
        resultado = plan_poda(indice_con_siete_partes, ahora=datetime.now(timezone.utc).timestamp(), dias_conservar=180, minimo_partes=1)
        assert resultado["conservar"] == 5, f"Expected 5 conserved, got {resultado['conservar']}"


class TestAplicarPoda:
    def test_sin_aprobacion_no_borra_nada(self, tmp_path):
        from scripts.puente.historial_poda import aplicar_poda
        plan = {"podar": [{"id": 1, "ruta": "partes/eventos-1.jsonl.gz", "bytes": 50, "motivo": "vieja"}]}
        resultado = aplicar_poda(plan, raiz=tmp_path, aprobado_por_dueno=False)
        assert resultado["aplicado"] is False
        assert resultado["motivo"] == "falta la aprobación del dueño"

    def test_con_aprobacion_borra_dentro_de_raiz(self, tmp_path):
        from scripts.puente.historial_poda import aplicar_poda
        archivo_dentro = tmp_path / "partes" / "eventos-1.jsonl.gz"
        archivo_dentro.parent.mkdir(parents=True, exist_ok=True)
        archivo_dentro.write_text("contenido falso")

        plan = {"podar": [{"id": 1, "ruta": str(archivo_dentro), "bytes": 50, "motivo": "vieja"}]}
        resultado = aplicar_poda(plan, raiz=tmp_path, aprobado_por_dueno=True)

        assert resultado["aplicado"] is True
        assert resultado["borradas"] == 1
        assert not archivo_dentro.exists()

    def test_con_aprobacion_omite_fuera_de_raiz(self, tmp_path):
        from scripts.puente.historial_poda import aplicar_poda
        # Ruta que escape de raiz con ..
        archivo_fuera = tmp_path.parent / "outside.jsonl.gz"
        archivo_fuera.write_text("contenido falso")

        plan = {"podar": [{"id": 1, "ruta": "../outside.jsonl.gz", "bytes": 50, "motivo": "vieja"}]}
        resultado = aplicar_poda(plan, raiz=tmp_path, aprobado_por_dueno=True)

        assert resultado["aplicado"] is True
        assert resultado["borradas"] == 0
        assert resultado["conservadas"] == 1

    def test_con_aprobacion_usando_borrar_inyectable(self, tmp_path):
        from scripts.puente.historial_poda import aplicar_poda

        def mi_borrar(ruta_str):
            import pathlib
            p = pathlib.Path(ruta_str)
            p.unlink(missing_ok=True)
            return True

        archivo = tmp_path / "test.jsonl.gz"
        archivo.write_text("contenido")

        plan = {"podar": [{"id": 1, "ruta": str(archivo), "bytes": 50, "motivo": "vieja"}]}
        resultado = aplicar_poda(plan, raiz=tmp_path, aprobado_por_dueno=True, borrar=mi_borrar)

        assert resultado["aplicado"] is True
        assert resultado["borradas"] == 1
        assert not archivo.exists()