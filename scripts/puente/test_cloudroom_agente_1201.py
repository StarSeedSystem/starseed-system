"""(DIR1129H, 01-12) Prueba del agente en segundo plano de Cloudroom."""
import json, os, sys, tempfile, types
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(__file__))
import medio_cloudroom as M

# (DIR1201I) Ninguna prueba toca la carpeta real ~/.starseed: el 01-12 una llamada sin `apagados_dir` dejó
# «dev.cloudroom.preview.abc123.plist» en ~/.starseed/cloudroom-agentes-apagados/ de la Mac de Maggasukha.
M.APAGADOS_DIR = tempfile.mkdtemp(prefix="apagados-prueba-")

AHORA = 1_800_000_000.0


def no_ejecutar(*a, **k):
    raise AssertionError("no debía ejecutar nada: %r" % (a[:1],))


def _montar(d, nivel):
    carpeta, agentes = os.path.join(d, "preview"), os.path.join(d, "LaunchAgents")
    os.makedirs(carpeta); os.makedirs(agentes)
    open(os.path.join(carpeta, "client.py"), "w").close()
    python = os.path.join(d, "python3"); open(python, "w").close()
    open(os.path.join(agentes, "dev.cloudroom.preview.abc123.plist"), "w").close()
    open(os.path.join(agentes, "com.otra.cosa.plist"), "w").close()
    acceso = os.path.join(d, "acceso.json")
    with open(acceso, "w") as f:
        json.dump({"level": nivel}, f)
    return carpeta, agentes, python, acceso


def test_cerrar_app_mueve_plist_a_carpeta_de_apagados():
    """Cuando la app se cierra, los plist del agente se mueven a clouddroom-agentes-apagados/ con fecha."""
    with patch.object(M.sys, "platform", "darwin"), \
         patch.object(M, "nivel_acceso_mac", return_value="off"), \
         patch.object(M.os, "getuid", return_value=501):
        with tempfile.TemporaryDirectory() as d:
            apagados_dir = os.path.join(d, "agentes-apagados")
            agentes_dir = os.path.join(d, "LaunchAgents")
            carpeta_ayudante = os.path.join(d, "preview")
            python_path = os.path.join(d, "python3")
            os.makedirs(carpeta_ayudante); os.makedirs(agentes_dir)
            open(python_path, "w").close()
            open(os.path.join(agentes_dir, "dev.cloudroom.preview.test123.plist"), "w").close()
            
            def run(args, **kw):
                return types.SimpleNamespace(returncode=0, stdout="", stderr="")
            
            result = M.apagar_ayudante(run=run, nivel="off", carpeta=carpeta_ayudante, python=python_path,
                                      agentes=agentes_dir, apagados_dir=apagados_dir)
            
            assert result == "parado"
            assert not os.path.exists(os.path.join(agentes_dir, "dev.cloudroom.preview.test123.plist"))
            archivos = os.listdir(apagados_dir)
            assert any("dev.cloudroom.preview.test123.plist" in f for f in archivos)


def test_cerrar_app_sin_agentes_no_falla():
    """Si no hay plist de agente, no falla."""
    with patch.object(M.sys, "platform", "darwin"), \
         patch.object(M, "nivel_acceso_mac", return_value="off"):
        with tempfile.TemporaryDirectory() as d:
            apagados_dir = os.path.join(d, "agentes-apagados")
            agentes_dir = os.path.join(d, "LaunchAgents")
            carpeta_ayudante = os.path.join(d, "preview")
            python_path = os.path.join(d, "python3")
            os.makedirs(carpeta_ayudante); os.makedirs(agentes_dir)
            open(python_path, "w").close()
            
            result = M.apagar_ayudante(run=lambda a, **k: types.SimpleNamespace(returncode=0, stdout="", stderr=""), 
                                      nivel="off", carpeta=carpeta_ayudante, python=python_path,
                                      agentes=agentes_dir, apagados_dir=apagados_dir)
            assert result == "no hay"


def test_cerrar_app_mantiene_apagado_dir_differente():
    """Puede especificarse una carpeta de apagados diferente (para testing)."""
    with patch.object(M.sys, "platform", "darwin"), \
         patch.object(M, "nivel_acceso_mac", return_value="off"), \
         patch.object(M.os, "getuid", return_value=501):
        with tempfile.TemporaryDirectory() as d:
            custom_apagados = os.path.join(d, "custom-apagados")
            agentes_dir = os.path.join(d, "LaunchAgents")
            carpeta_ayudante = os.path.join(d, "preview")
            python_path = os.path.join(d, "python3")
            os.makedirs(carpeta_ayudante); os.makedirs(agentes_dir)
            open(python_path, "w").close()
            open(os.path.join(agentes_dir, "dev.cloudroom.preview.xyz789.plist"), "w").close()
            
            result = M.apagar_ayudante(run=lambda a, **k: types.SimpleNamespace(returncode=0, stdout="", stderr=""), 
                                      nivel="off", carpeta=carpeta_ayudante, python=python_path,
                                      agentes=agentes_dir, apagados_dir=custom_apagados)
            
            assert result == "parado"
            assert os.path.exists(custom_apagados)