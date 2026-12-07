# -*- coding: utf-8 -*-
"""Pruebas de archivar_worktrees: nada sin guardar se pierde y el worktree queda limpio."""
import os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import archivar_worktrees as A  # noqa: E402


def _g(ruta, *args):
    return subprocess.run(["git", "-C", str(ruta)] + A.AUTOR + list(args),
                          capture_output=True, text=True, check=True).stdout


def _repo_con_worktree(tmp_path):
    repo, wt = tmp_path / "repo", tmp_path / "wt" / "T1"
    repo.mkdir()
    _g(repo, "init", "-q", "-b", "main")
    (repo / "a.txt").write_text("uno\n")
    (repo / ".gitignore").write_text(".next/\n")
    _g(repo, "add", "-A")
    _g(repo, "commit", "-q", "-m", "inicio")
    _g(repo, "worktree", "add", "-q", "-b", "ola/T1", str(wt))
    return repo, wt


def test_nombre_rama_sin_choques():
    assert A.nombre_rama("T1", set(), "2026-10-20") == "archivo-wt/T1"
    hay = {"archivo-wt/T1", "archivo-wt/T1-2026-10-20"}
    assert A.nombre_rama("T1", hay, "2026-10-20") == "archivo-wt/T1-2026-10-20-2"


def test_archivar_guarda_cambios_y_archivos_nuevos(tmp_path):
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "a.txt").write_text("uno cambiado\n")
    (wt / "nuevo.txt").write_text("trabajo del agente\n")
    (wt / ".next").mkdir()
    (wt / ".next" / "cache.bin").write_text("regenerable")
    assert A.sucio(str(wt)) == 2
    ok, rama = A.archivar(str(wt), "T1", "2026-10-20")
    assert ok and rama == "archivo-wt/T1"
    assert A.sucio(str(wt)) == 0
    assert _g(repo, "show", "archivo-wt/T1:a.txt") == "uno cambiado\n"
    assert _g(repo, "show", "archivo-wt/T1:nuevo.txt") == "trabajo del agente\n"
    assert ".next" not in _g(repo, "ls-tree", "-r", "--name-only", "archivo-wt/T1")
    # La rama de la tarea no se toca.
    assert _g(repo, "show", "ola/T1:a.txt") == "uno\n"
    # Limpio, git ya deja quitarlo sin --force.
    _g(repo, "worktree", "remove", str(wt))
    assert not wt.exists()


def _hay_ref(ruta, ref):
    return subprocess.run(["git", "-C", str(ruta), "rev-parse", "-q", "--verify", ref],
                          capture_output=True).returncode == 0


def _g_y_conflicto(ruta, *args):
    """Un comando que deja conflicto termina con código 1 (no es un fallo); lo demás sí es error."""
    r = subprocess.run(["git", "-C", str(ruta)] + A.AUTOR + list(args),
                       capture_output=True, text=True)
    assert r.returncode in (0, 1), "git %s: %s" % (" ".join(args), r.stdout + r.stderr)


def _repo_a_medias(tmp_path, comando):
    """La rama del worktree con un commit propio y otra que choca: git deja el comando a medias."""
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "a.txt").write_text("la tarea lo escribió\n")
    _g(wt, "add", "-A")
    _g(wt, "commit", "-q", "-m", "en T1")
    _g(repo, "checkout", "-q", "-b", "otro", "main")
    (repo / "a.txt").write_text("otro lo pisó\n")
    _g(repo, "add", "-A")
    _g(repo, "commit", "-q", "-m", "de otro")
    sha = _g(repo, "rev-parse", "otro").strip()
    _g(repo, "checkout", "-q", "main")
    _g_y_conflicto(wt, comando, sha)  # conflicto: a.txt lo escriben los dos
    assert _hay_ref(wt, "CHERRY_PICK_HEAD" if comando == "cherry-pick" else "REVERT_HEAD")
    return repo, wt, sha


def test_cherry_pick_a_medias_se_archiva_con_las_marcas(tmp_path):
    repo, wt, sha = _repo_a_medias(tmp_path, "cherry-pick")
    assert _hay_ref(wt, "CHERRY_PICK_HEAD")
    ok, rama = A.archivar(str(wt), "T1", "2026-10-20")
    assert ok and rama == "archivo-wt/T1"
    assert not _hay_ref(wt, "CHERRY_PICK_HEAD")
    guardado = _g(repo, "show", "archivo-wt/T1:a.txt")
    assert "la tarea lo escribió" in guardado and "otro lo pisó" in guardado
    assert "<<<<<<<" in guardado, "el archivo con conflicto se tal cual, con sus marcas"
    assert "estaba a mitad del cherry-pick de %s" % sha in _g(repo, "log", "-1", "--format=%B", rama)
    assert A.sucio(str(wt)) == 0
    _g(repo, "worktree", "remove", str(wt))
    assert not wt.exists()


def test_revert_a_medias_se_archiva_igual(tmp_path):
    repo, wt, sha = _repo_a_medias(tmp_path, "revert")
    assert _hay_ref(wt, "REVERT_HEAD")
    ok, rama = A.archivar(str(wt), "T1", "2026-10-20")
    assert ok and rama == "archivo-wt/T1"
    assert not _hay_ref(wt, "REVERT_HEAD")
    assert "estaba a mitad del revert de %s" % sha in _g(repo, "log", "-1", "--format=%B", rama)
    assert A.sucio(str(wt)) == 0
    _g(repo, "worktree", "remove", str(wt))


def _secuenciador(wt):
    p = _g(wt, "rev-parse", "--git-path", "sequencer").strip()
    return p if os.path.isabs(p) else os.path.join(str(wt), p)


def test_cherry_pick_sin_commit_de_varios_a_medias_se_archiva(tmp_path):
    """(SUP0811J) Lo que dejó el integrador en 8 worktrees de verdad (08-11): `cherry-pick -n` de VARIOS
    commits con conflicto. git guarda `sequencer/` y NO escribe CHERRY_PICK_HEAD (con --no-commit no lo
    hace), pero `switch` se niega igual: «cannot switch branch while cherry-picking»."""
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "a.txt").write_text("la tarea lo escribió\n")
    _g(wt, "add", "-A")
    _g(wt, "commit", "-q", "-m", "en T1")
    _g(repo, "checkout", "-q", "-b", "otro", "main")
    (repo / "a.txt").write_text("otro lo pisó\n")
    _g(repo, "add", "-A")
    _g(repo, "commit", "-q", "-m", "de otro 1")
    sha1 = _g(repo, "rev-parse", "HEAD").strip()
    (repo / "b.txt").write_text("de otro 2\n")
    _g(repo, "add", "-A")
    _g(repo, "commit", "-q", "-m", "de otro 2")
    sha2 = _g(repo, "rev-parse", "HEAD").strip()
    _g(repo, "checkout", "-q", "main")
    _g_y_conflicto(wt, "cherry-pick", "-n", sha1, sha2)  # conflicto en el primero: a.txt
    assert not _hay_ref(wt, "CHERRY_PICK_HEAD")
    assert os.path.isdir(_secuenciador(wt))
    tipo, corto = A.a_medias(str(wt))  # `todo` guarda el sha abreviado
    assert tipo == "cherry-pick" and len(corto) >= 7 and sha1.startswith(corto)
    ok, rama = A.archivar(str(wt), "T1", "2026-10-20")
    assert ok and rama == "archivo-wt/T1", rama
    assert not os.path.isdir(_secuenciador(wt))
    guardado = _g(repo, "show", "archivo-wt/T1:a.txt")
    assert "la tarea lo escribió" in guardado and "otro lo pisó" in guardado and "<<<<<<<" in guardado
    assert "estaba a mitad del cherry-pick de %s" % corto in _g(repo, "log", "-1", "--format=%B", rama)
    assert _g(repo, "show", "ola/T1:a.txt") == "la tarea lo escribió\n"  # la rama de la tarea no se toca
    assert A.sucio(str(wt)) == 0
    _g(repo, "worktree", "remove", str(wt))
    assert not wt.exists()


def test_sin_nada_a_medias_no_hay_secuenciador(tmp_path):
    repo, wt = _repo_con_worktree(tmp_path)
    assert A.a_medias(str(wt)) is None
    (wt / "a.txt").write_text("cambio suelto\n")
    assert A.a_medias(str(wt)) is None


def test_archivar_dos_veces_no_pisa_la_rama_anterior(tmp_path):
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "a.txt").write_text("primera\n")
    assert A.archivar(str(wt), "T1", "2026-10-20") == (True, "archivo-wt/T1")
    (wt / "a.txt").write_text("segunda\n")
    ok, rama = A.archivar(str(wt), "T1", "2026-10-20")
    assert ok and rama == "archivo-wt/T1-2026-10-20"
    assert _g(repo, "show", "archivo-wt/T1:a.txt") == "primera\n"


def _ramas_de_archivo(repo):
    return _g(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads/archivo-wt").split()


def test_los_pycache_no_son_trabajo_aunque_falte_el_gitignore(tmp_path, monkeypatch):
    """SUP1207B: un worktree a medio quitar, sin su .gitignore, al que solo le quedan __pycache__."""
    monkeypatch.setattr(A, "RUTA_EXCLUIDOS", str(tmp_path / "excluidos"))
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / ".gitignore").unlink()
    _g(wt, "commit", "-q", "-a", "-m", "sin gitignore")
    (wt / "scripts" / "__pycache__").mkdir(parents=True)
    (wt / "scripts" / "__pycache__" / "x.cpython-314.pyc").write_bytes(b"0")
    assert "__pycache__" in _g(wt, "status", "--porcelain") or "scripts/" in _g(wt, "status", "--porcelain")
    assert A.sucio(str(wt)) == 0
    rc, out = A.git(str(repo), "worktree", "remove", str(wt))
    assert rc == 0, out
    assert not wt.exists() and _ramas_de_archivo(repo) == []


def test_sin_nada_que_guardar_no_se_crea_otra_rama(tmp_path, monkeypatch):
    """SUP1207B: si lo único que queda no entra en el archivo (GUA1113A), repetir no deja una rama por intento."""
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "enorme.bin").write_bytes(b"0" * 64)
    monkeypatch.setattr(A, "_sin_lo_grande", lambda ruta: A.git(ruta, "reset", "-q"))
    for _ in range(3):
        ok, motivo = A.archivar(str(wt), "T1", "2026-12-07")
        assert not ok and motivo.startswith("nada que guardar")
    assert _ramas_de_archivo(repo) == []
    assert _g(wt, "symbolic-ref", "--short", "HEAD").strip() == "ola/T1"
    assert (wt / "enorme.bin").exists()


def test_si_el_commit_falla_el_worktree_vuelve_a_su_rama(tmp_path, monkeypatch):
    repo, wt = _repo_con_worktree(tmp_path)
    (wt / "nuevo.txt").write_text("trabajo del agente\n")
    real = A.git
    monkeypatch.setattr(A, "git", lambda ruta, *a, **k: (1, "no pude") if a[0] == "commit" else real(ruta, *a, **k))
    ok, motivo = A.archivar(str(wt), "T1", "2026-12-07")
    assert (ok, motivo) == (False, "commit: no pude")
    assert _ramas_de_archivo(repo) == []
    assert _g(wt, "symbolic-ref", "--short", "HEAD").strip() == "ola/T1"
    assert (wt / "nuevo.txt").read_text() == "trabajo del agente\n"
    monkeypatch.setattr(A, "git", real)
    assert A.archivar(str(wt), "T1", "2026-12-07") == (True, "archivo-wt/T1")


def test_liberables_dir1126f():
    """DIR1126F: los intentos fallidos («pendiente») y los reasignados se liberan; lo vivo no."""
    progreso = {
        "P1": {"estado": "pendiente"}, "R1": {"estado": "reasignada"}, "C1": {"estado": "en_curso"},
        "L1": {"estado": "pendiente"}, "N1": {"estado": "pendiente"}, "X1": {"estado": "pendiente"},
        "X10": {"estado": "pendiente"},
    }
    nombres = ["P1", "R1", "C1", "L1", "N1", "X1", "X10", "_traer", "SIN"]
    ps = ["opencode run --dir /Users/a/Documents/starseed-wt/X1 algo"]
    edades = {n: 3600 for n in nombres}
    edades["N1"] = 30  # recién creado: aún no ha latido
    salen = A.liberables(progreso, nombres, ps, {"L1"}, edades, min_edad_s=600)
    assert salen == ["P1", "R1", "X10"]


def test_exceso_no_activas_tope_trabajadores_mas_2():
    """ENJ1126B: con 3 trabajadores se admiten 5 worktrees no activos; sobran los más viejos."""
    nombres = ["A%d" % i for i in range(8)] + ["VIVA"]
    progreso = {n: {"estado": "pendiente"} for n in nombres}
    progreso["VIVA"] = {"estado": "en_curso"}
    edades = {n: 1000 + i for i, n in enumerate(nombres)}  # A7 el más viejo
    salen = A.exceso_no_activas(progreso, nombres, [], set(), edades, trabajadores=3)
    assert salen == ["A7", "A6", "A5"]
    assert A.exceso_no_activas(progreso, nombres[:5], [], set(), edades, trabajadores=3) == []


def test_liberar_no_vivas_solo_una_tarea_archiva_y_poda(tmp_path, monkeypatch):
    repo, wt = _repo_con_worktree(tmp_path)
    olas = repo / "starseed_memory_root" / "olas"
    olas.mkdir(parents=True)
    (olas / "progreso.json").write_text('{"T1": {"estado": "pendiente"}}')
    (wt / "nuevo.txt").write_text("a medias\n")
    monkeypatch.setattr(A, "RAIZ", str(repo))
    monkeypatch.setattr(A, "WT", str(wt.parent))
    monkeypatch.setattr(A.H, "CERROJO", str(tmp_path / "integrar.lock"))
    monkeypatch.setattr(A.H, "_procesos", lambda: [])
    podados = A.liberar_no_vivas(min_edad_s=0, decir=lambda m: None, solo={"OTRA"}, espera_s=2)
    assert podados == [] and wt.exists()  # no era la tarea pedida
    podados = A.liberar_no_vivas(min_edad_s=0, decir=lambda m: None, solo={"T1"}, espera_s=2)
    assert podados == ["T1"] and not wt.exists()
    assert _g(repo, "show", "archivo-wt/T1:nuevo.txt") == "a medias\n"


def test_solo_mensajes():
    """(SUP1130B) Solo una carpeta sin .git con el mensaje del director se aparta."""
    assert A.solo_mensajes(["MENSAJES-DEL-DIRECTOR.md"], False) is True
    assert A.solo_mensajes([".DS_Store", "MENSAJES-DEL-DIRECTOR.md"], False) is True
    assert A.solo_mensajes(["MENSAJES-DEL-DIRECTOR.md"], True) is False
    assert A.solo_mensajes([], False) is False
    assert A.solo_mensajes(["MENSAJES-DEL-DIRECTOR.md", "otro.txt"], False) is False


def test_solo_mensajes_con_los_enlaces_del_worktree():
    """(SUP1206B) Los enlaces que pone el orquestador no son trabajo; una carpeta de verdad, sí."""
    resto = ["MENSAJES-DEL-DIRECTOR.md", "node_modules", ".env.local"]
    assert A.solo_mensajes(resto, False, ["node_modules", ".env.local"]) is True
    assert A.solo_mensajes(resto, False, ["node_modules"]) is False  # un .env.local de verdad se queda
    assert A.solo_mensajes(resto, False) is False
    assert A.solo_mensajes(resto + ["src"], False, ["node_modules", ".env.local", "src"]) is False
    assert A.solo_mensajes(resto, True, ["node_modules", ".env.local"]) is False


def test_liberar_no_vivas_aparta_el_resto_con_enlaces(tmp_path, monkeypatch):
    """(SUP1206B) VID1205B-d2-d1b: mensaje y dos enlaces, sin .git → a cuarentena; lo enlazado ni se toca."""
    main = tmp_path / "main"
    (main / "node_modules").mkdir(parents=True)
    (main / ".env.local").write_text("X=1\n", encoding="utf-8")
    wt = tmp_path / "wt"
    (wt / "T9").mkdir(parents=True)
    (wt / "T9" / "MENSAJES-DEL-DIRECTOR.md").write_text("hola\n", encoding="utf-8")
    (wt / "T9" / "node_modules").symlink_to(main / "node_modules")
    (wt / "T9" / ".env.local").symlink_to(main / ".env.local")
    olas = main / "starseed_memory_root" / "olas"
    olas.mkdir(parents=True)
    (olas / "progreso.json").write_text('{"T9": {"estado": "sustituida"}}', encoding="utf-8")
    monkeypatch.setattr(A, "RAIZ", str(main))
    monkeypatch.setattr(A, "WT", str(wt))
    monkeypatch.setattr(A, "CUARENTENA", str(tmp_path / "cuarentena"))
    monkeypatch.setattr(A.H, "CERROJO", str(tmp_path / "cerrojos" / "integrar"))
    monkeypatch.setattr(A.H, "_procesos", lambda: [])
    monkeypatch.setattr(A.H, "tareas_que_laten", lambda olas: set())
    dichos = []
    assert A.liberar_no_vivas(min_edad_s=0, decir=dichos.append, espera_s=2) == ["T9"]
    assert not (wt / "T9").exists()
    assert (main / "node_modules").is_dir() and (main / ".env.local").read_text(encoding="utf-8") == "X=1\n"
    assert not any("SE QUEDA" in d for d in dichos)


def test_apartar_solo_mensajes_copia_verifica_y_mueve(tmp_path):
    """(SUP1130B) Copia con sha256 igual, mueve entera, manifiesto y sufijo si ya existe."""
    from pathlib import Path
    import json

    ruta = tmp_path / "wt" / "T9"
    ruta.mkdir(parents=True)
    (ruta / "MENSAJES-DEL-DIRECTOR.md").write_text("hola director\n", encoding="utf-8")
    base = tmp_path / "cuarentena"
    destino = A.apartar_solo_mensajes(str(ruta), "T9", "2026-11-30", destino_base=str(base))
    assert destino is not None
    assert not ruta.exists()
    destino = Path(destino)
    assert (destino / "copia" / "MENSAJES-DEL-DIRECTOR.md").read_text(
        encoding="utf-8") == "hola director\n"
    assert (destino / "carpeta-original" / "MENSAJES-DEL-DIRECTOR.md").read_text(
        encoding="utf-8") == "hola director\n"
    manifiesto = json.loads((destino / "MANIFIESTO.json").read_text(encoding="utf-8"))
    assert manifiesto["origen"] == str(ruta)
    assert manifiesto["cuando"] == "2026-11-30"
    assert isinstance(manifiesto["sha256"], str) and len(manifiesto["sha256"]) == 64
    assert manifiesto["motivo"]

    ruta2 = tmp_path / "wt2" / "T9"
    ruta2.mkdir(parents=True)
    (ruta2 / "MENSAJES-DEL-DIRECTOR.md").write_text("otra\n", encoding="utf-8")
    destino2 = A.apartar_solo_mensajes(str(ruta2), "T9", "2026-11-30", destino_base=str(base))
    assert destino2 is not None and destino2.endswith("T9-2")


def test_liberar_no_vivas_aparta_solo_mensajes_sin_git(tmp_path, monkeypatch):
    """(SUP1130B) Sin .git: solo mensajes → cuarentena; con más archivos → se queda; git no se llama."""
    wt = tmp_path / "wt"
    (wt / "T9").mkdir(parents=True)
    (wt / "T9" / "MENSAJES-DEL-DIRECTOR.md").write_text("hola\n", encoding="utf-8")
    (wt / "T8").mkdir()
    (wt / "T8" / "MENSAJES-DEL-DIRECTOR.md").write_text("hola\n", encoding="utf-8")
    (wt / "T8" / "otro.txt").write_text("otro\n", encoding="utf-8")
    repo = tmp_path / "repo"
    olas = repo / "starseed_memory_root" / "olas"
    olas.mkdir(parents=True)
    (olas / "progreso.json").write_text('{"T9": {"estado": "commit"}, "T8": {"estado": "commit"}}')
    cuarentena = tmp_path / "cuarentena"
    monkeypatch.setattr(A, "RAIZ", str(repo))
    monkeypatch.setattr(A, "WT", str(wt))
    monkeypatch.setattr(A.H, "CERROJO", str(tmp_path / "integrar.lock"))
    monkeypatch.setattr(A.H, "_procesos", lambda: [])
    monkeypatch.setattr(A, "CUARENTENA", str(cuarentena))

    def _git_prohibido(*_a, **_k):
        raise AssertionError("git no debe llamarse para una carpeta sin .git")

    monkeypatch.setattr(A, "git", _git_prohibido)
    podados = A.liberar_no_vivas(min_edad_s=0, decir=lambda m: None, espera_s=2)
    assert podados == ["T9"]
    assert not (wt / "T9").exists()
    assert (wt / "T8" / "otro.txt").exists()
    assert (wt / "T8" / "MENSAJES-DEL-DIRECTOR.md").exists()
    apartadas = list(cuarentena.glob("*-wt-sin-git/T9"))
    assert len(apartadas) == 1
    assert (apartadas[0] / "carpeta-original" / "MENSAJES-DEL-DIRECTOR.md").exists()
