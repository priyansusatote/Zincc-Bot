"""Deterministic checks at the parsed-table / dashboard boundary."""
import unittest

from worker import analyze


class ReleaseAnalytics(unittest.TestCase):
    def test_cells_filters_units_and_source_ordinals(self):
        cells = [
            ("1,250.50", "1250.50"), ("-12.50", "-12.50"), ("+3", "3"),
            ("0", "0"), ("0.00000001", "0.00000001"), (" 12 ", "12"),
            ("", None), ("—", None), ("N/A", None), ("2,50", "error"),
            ("12 USD", "error"), ("1e3", "error"),
        ]
        for cell, expected in cells:
            for selected in (None, "North", "South", "Absent"):
                with self.subTest(cell=cell, selected=selected):
                    result = analyze({"rows": [["Region", "Value", "Currency"],
                                               ["North", cell, "USD"], ["South", "2", "EUR"]],
                                      "column": 1, "category": 0, "selected": selected,
                                      "unit": "EUR" if selected in ("South", None) else "USD"})
                    if selected == "South":
                        self.assertEqual((result["total"], result["rows"]), ("2", [2]))
                    elif selected == "Absent":
                        self.assertEqual((result["total"], result["rows"]), ("0", []))
                    elif expected == "error":
                        self.assertEqual(result, {"error": "ambiguous_number", "row": 2})
                    elif selected is None and expected is not None:
                        self.assertEqual(result, {"error": "mixed_or_mismatched_units"})
                    else:
                        self.assertEqual(result["total"], expected or ("0" if selected else "2"))
                        self.assertEqual(result["missing"], int(expected is None))
                        self.assertEqual(result["rows"], [1] if selected else [1, 2])


if __name__ == "__main__":
    unittest.main()
