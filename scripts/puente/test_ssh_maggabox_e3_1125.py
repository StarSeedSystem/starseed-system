import unittest
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch, MagicMock

sys.path.append(str(Path(__file__).resolve().parent))

class TestSSHMaggabox(unittest.TestCase):
    def test_captura_aparatos_ssh_options(self):
        import captura_aparatos
        with patch.object(subprocess, 'run') as mock_run:
            mock_run.return_value = MagicMock(stdout="")
            captura_aparatos._ssh("test-command")
            args = mock_run.call_args[0][0]
        self.assertEqual(args[0], "ssh")
        self.assertIn("AddressFamily=inet", args)
        self.assertIn("IdentitiesOnly=yes", args)
        self.assertIn("ConnectTimeout=8", args)

    def test_pruebas_malla_ssh_options(self):
        import pruebas_malla
        args = pruebas_malla._comando_ssh("test-command")
        self.assertEqual(args[0], "ssh")
        self.assertIn("AddressFamily=inet", args)
        self.assertIn("IdentitiesOnly=yes", args)
        self.assertIn("ConnectTimeout=8", args)

if __name__ == "__main__":
    unittest.main()
