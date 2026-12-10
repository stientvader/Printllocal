"""Draait scout.py tegen een lokale nepsite: python3 -m unittest discover -s tests"""
import functools, http.server, json, sys, tempfile, threading, unittest
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER.parent))
import scout  # noqa: E402


class ScoutTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        class Stil(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a, **k):
                pass
        handler = functools.partial(Stil, directory=str(HIER / "site"))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.basis = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "sources.toml").write_text(f'''
[[bron]]
id = "zoekertjes"
naam = "Nep zoekertjes"
land = "BE"
url = "{self.basis}/zoekertjes.html"
trefwoorden = ["medejager", "jachtgelegenheid", "jachtrecht"]

[[bron]]
id = "suche"
land = "DE"
url = "{self.basis}/suche.html"
link_patroon = '/s-anzeige/'

[[bron]]
id = "verboden"
land = "NL"
url = "{self.basis}/verboden/index.html"
trefwoorden = ["combinant"]

[[bron]]
id = "kapot"
land = "NL"
url = "{self.basis}/bestaat-niet.html"
''')

    def draai(self, *extra):
        code = scout.main(["--bronnen", str(self.tmp / "sources.toml"),
                           "--profiel", str(HIER.parent / "profile.example.toml"),
                           "--staat", str(self.tmp / "state" / "gezien.json"),
                           "--uit", str(self.tmp / "out"), "--pauze", "0", *extra])
        return code, json.loads((self.tmp / "out" / "nieuwe_leads.json").read_text())

    def test_eerste_run_vindt_en_beoordeelt(self):
        code, uit = self.draai()
        self.assertEqual(code, 0)
        leads = {l["url"].rsplit("/", 1)[-1]: l for l in uit["leads"]}
        # trefwoord-modus: navigatie, footer, script en korte links vallen af
        self.assertEqual({k for k, l in leads.items() if l["bron"] == "zoekertjes"},
                         {"101-medejager-kempen", "102-zoek-jacht", "103-kijker"})
        # link_patroon-modus: dubbele link (#fotos) wordt een advertentie, /hilfe valt af
        self.assertEqual({k for k, l in leads.items() if l["bron"] == "suche"}, {"2901", "2902"})
        self.assertEqual(leads["2901"]["titel"], "Begehungsschein Kreis Kleve zu vergeben")
        # context blijft binnen de eigen advertentie
        self.assertNotIn("Jungjäger", leads["2901"]["context"])
        self.assertIn("1.200 EUR", leads["2901"]["context"])
        self.assertIn("Turnhout", leads["101-medejager-kempen"]["context"])
        # aanbod scoort hoog, zoekende jager en koopwaar laag
        self.assertGreaterEqual(leads["101-medejager-kempen"]["score"], 70)
        self.assertGreaterEqual(leads["2901"]["score"], 70)
        self.assertLess(leads["102-zoek-jacht"]["score"], 50)
        self.assertLess(leads["2902"]["score"], 50)
        self.assertLess(leads["103-kijker"]["score"], 50)
        status = {b["bron"]: b["status"] for b in uit["bronnen"]}
        self.assertEqual(status, {"zoekertjes": "ok", "suche": "ok", "verboden": "overgeslagen", "kapot": "fout"})
        self.assertTrue(all(l["nulmeting"] for l in uit["leads"]))

    def test_tweede_run_meldt_alleen_nieuwe(self):
        self.draai()
        _, uit = self.draai()
        self.assertEqual(uit["leads"], [])
        pagina = HIER / "site" / "suche.html"
        origineel = pagina.read_text()
        try:
            pagina.write_text(origineel.replace('<div id="results">', '<div id="results"><article><a href="/s-anzeige/'
                              'jagdbeteiligung-viersen/3000">Jagdbeteiligung Viersen frei</a><p>Mitpächter gesucht, Rehwild</p></article>'))
            _, uit = self.draai()
        finally:
            pagina.write_text(origineel)
        self.assertEqual([l["url"].rsplit("/", 1)[-1] for l in uit["leads"]], ["3000"])
        self.assertFalse(uit["leads"][0]["nulmeting"])
        self.assertIn("Jagdbeteiligung Viersen frei", (self.tmp / "out" / "digest.md").read_text().split("## Overig")[0])

    def test_droog_slaat_niets_op(self):
        self.draai("--droog")
        _, uit = self.draai()
        self.assertEqual(len(uit["leads"]), 5)

    def test_alles_stuk_geeft_foutcode(self):
        code, _ = self.draai("--bron", "kapot")
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main()
