import unittest
from scripts.utilidades.validar_id import validar_id


class TestValidarId(unittest.TestCase):
    def test_ids_validos(self):
        self.assertTrue(validar_id("AG1201"))
        self.assertTrue(validar_id("XT9999"))
        self.assertTrue(validar_id("AB1234"))
        self.assertTrue(validar_id("ABC1234"))
        self.assertTrue(validar_id("ABCD1234"))

    def test_ids_invalidos(self):
        self.assertFalse(validar_id("A123"))
        self.assertFalse(validar_id("AB12345"))
        self.assertFalse(validar_id("123456"))
        self.assertFalse(validar_id("ABCDEF1234"))
        self.assertFalse(validar_id("AB12"))
        self.assertFalse(validar_id(""))
        self.assertFalse(validar_id("ab1234"))
        self.assertFalse(validar_id("Ab1234"))
        self.assertFalse(validar_id("AG120"))


if __name__ == "__main__":
    unittest.main()