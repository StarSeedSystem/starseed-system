import re


def validar_id(id: str) -> bool:
    patron = r'^[A-Za-z]{2,4}\d{4}$'
    return bool(re.match(patron, id))


if __name__ == "__main__":
    import sys

    tests = [
        ("AG1201", True),
        ("XT9999", True),
        ("AB1234", True),
        ("A123", False),
        ("AB12345", False),
        ("123456", False),
        ("ABCD1234", True),
        ("ABC123", False),
    ]

    all_passed = True
    for test_id, expected in tests:
        result = validar_id(test_id)
        status = "OK" if result == expected else "FAIL"
        if result != expected:
            all_passed = False
        print(f"validar_id('{test_id}') = {result} (esperado: {expected}) [{status}]")

    sys.exit(0 if all_passed else 1)