#!/usr/bin/env python3
"""Jacht-scout: zoekt op jachtplatformen naar nieuwe kansen om mee te jagen.

Leest bronnen uit sources.toml, haalt per bron de overzichtspagina op, haalt
daar de advertenties uit, onthoudt wat al gezien is en schrijft de nieuwe
vondsten (met een eerste inschatting) naar out/nieuwe_leads.json en
out/digest.md. Alleen standaardbibliotheek, Python 3.11+.

Gebruik:
    python3 scout.py                 # alle bronnen controleren
    python3 scout.py --bron hvv      # alleen bronnen waarvan de id 'hvv' bevat
    python3 scout.py --droog         # niets als 'gezien' opslaan
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path

HIER = Path(__file__).resolve().parent
USER_AGENT = "jacht-scout/1.0 (persoonlijke zoekhulp, 1 verzoek per bron per dag)"
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
ONZICHTBAAR = {"script", "style", "noscript", "template", "svg", "head"}
NAVIGATIE = {"nav", "header", "footer"}


# ---------------------------------------------------------------- HTML -> boom

@dataclass
class Knoop:
    tag: str
    attrs: dict
    ouder: "Knoop | None" = None
    kinderen: list = field(default_factory=list)  # Knoop of str

    def tekst(self) -> str:
        delen = []
        stapel = [self]
        while stapel:
            k = stapel.pop()
            if isinstance(k, str):
                delen.append(k)
            elif k.tag not in ONZICHTBAAR:
                stapel.extend(reversed(k.kinderen))
        return re.sub(r"\s+", " ", " ".join(delen)).strip()

    def links(self) -> set:
        """Verschillende link-doelen (zonder #anker) binnen dit blok."""
        doelen, stapel = set(), [self]
        while stapel:
            k = stapel.pop()
            if isinstance(k, str):
                continue
            if k.tag == "a" and k.attrs.get("href"):
                doelen.add(k.attrs["href"].split("#")[0])
            stapel.extend(k.kinderen)
        return doelen

    def in_navigatie(self) -> bool:
        k = self.ouder
        while k is not None:
            if k.tag in NAVIGATIE:
                return True
            k = k.ouder
        return False


class BoomBouwer(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.wortel = Knoop("wortel", {})
        self.huidig = self.wortel
        self.ankers: list[Knoop] = []

    def handle_starttag(self, tag, attrs):
        knoop = Knoop(tag, dict(attrs), self.huidig)
        self.huidig.kinderen.append(knoop)
        if tag == "a":
            self.ankers.append(knoop)
        if tag not in VOID:
            self.huidig = knoop

    def handle_startendtag(self, tag, attrs):
        self.huidig.kinderen.append(Knoop(tag, dict(attrs), self.huidig))

    def handle_endtag(self, tag):
        k = self.huidig
        while k is not None and k.tag != tag:
            k = k.ouder
        if k is not None and k.ouder is not None:  # onbekende sluittag negeren
            self.huidig = k.ouder

    def handle_data(self, data):
        if data.strip():
            self.huidig.kinderen.append(data)


# ---------------------------------------------------------------- extractie

def advertenties_uit_html(html: str, basis_url: str, bron: dict) -> list[dict]:
    """Haalt kandidaat-advertenties (titel, link, context) uit een overzichtspagina."""
    bouwer = BoomBouwer()
    bouwer.feed(html)
    link_re = re.compile(bron["link_patroon"]) if bron.get("link_patroon") else None
    trefwoorden = [t.lower() for t in bron.get("trefwoorden", [])]
    basis_host = urllib.parse.urlsplit(basis_url).netloc

    gevonden: dict[str, dict] = {}
    for a in bouwer.ankers:
        href = (a.attrs.get("href") or "").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:", "tel:")):
            continue
        url = urllib.parse.urldefrag(urllib.parse.urljoin(basis_url, href)).url
        titel = a.tekst() or (a.attrs.get("title") or "").strip()
        # Context: klim omhoog tot het blok genoeg tekst heeft, maar niet de hele pagina pakt.
        blok, context = a, titel
        while blok.ouder is not None and blok.ouder.tag != "wortel":
            kandidaat = blok.ouder.tekst()
            # Stop zodra het blok te groot wordt of ook andere advertenties bevat.
            if len(kandidaat) > 700 or len(blok.ouder.links()) > 2:
                break
            blok, context = blok.ouder, kandidaat
            if blok.tag in {"li", "article", "tr"}:
                break

        if link_re:
            if not link_re.search(url):
                continue
        else:
            # Zonder link_patroon: alleen links buiten de navigatie waarvan de
            # tekst of het omliggende blok een trefwoord bevat.
            if a.in_navigatie() or len(titel) < 8:
                continue
            if urllib.parse.urlsplit(url).netloc != basis_host and not bron.get("externe_links"):
                continue
            if trefwoorden and not any(t in (titel + " " + context).lower() for t in trefwoorden):
                continue
        if url == basis_url:
            continue

        oud = gevonden.get(url)
        if oud is None or len(titel) > len(oud["titel"]):
            gevonden[url] = {"titel": titel[:200], "url": url, "context": context[:700]}
    return list(gevonden.values())


BLOK = {"div", "p", "li", "ul", "ol", "table", "tbody", "tr", "td", "th", "section", "article", "main", "body",
        "html", "h1", "h2", "h3", "h4", "h5", "h6", "dl", "dd", "dt", "blockquote", "form", "figure"}


def blokken_uit_html(html: str, basis_url: str, bron: dict) -> list[dict]:
    """Voor pagina's zonder link per advertentie: elk tekstblok is een kandidaat.

    De laatste tussenkop (h1/h2) gaat als [rubriek] voor de tekst, zodat de
    inschatting 'Verhuring' van 'Honden' kan onderscheiden.
    """
    bouwer = BoomBouwer()
    bouwer.feed(html)
    uit: list[dict] = []
    kop = [""]

    def blokkinderen(k):
        return [c for c in k.kinderen if isinstance(c, Knoop) and c.tag in BLOK and c.tekst()]

    def loop(k: Knoop):
        if k.tag in ONZICHTBAAR or k.tag in NAVIGATIE:
            return
        kinderen = blokkinderen(k)
        tekst = k.tekst()
        is_eindblok = k.tag in BLOK and len(tekst) <= 900 and all(not blokkinderen(c) for c in kinderen)
        if is_eindblok:
            if k.tag in {"h1", "h2"} or (len(tekst) < 40 and any(c.tag in {"h1", "h2"} for c in kinderen)):
                kop[0] = tekst
            elif len(tekst) >= 40:
                sleutel = hashlib.sha1(tekst.encode()).hexdigest()[:10]
                voorvoegsel = f"[{kop[0]}] " if kop[0] else ""
                uit.append({"titel": (voorvoegsel + tekst)[:110], "url": f"{basis_url}#{sleutel}",
                            "context": (voorvoegsel + tekst)[:900]})
            return
        for c in k.kinderen:
            if isinstance(c, Knoop):
                loop(c)

    loop(bouwer.wortel)
    return uit


# ---------------------------------------------------------------- inschatting

def schat_in(item: dict, bron: dict, profiel: dict) -> tuple[int, list[str]]:
    """Eerste, regelgebaseerde inschatting (0-100). De echte beoordeling volgt daarna."""
    tekst = (item["titel"] + " " + item["context"]).lower()
    score, redenen = 30, []
    regels = profiel.get("inschatting", {})

    def raak(lijst):
        return [w for w in lijst if w.lower() in tekst]

    # concurrent = iemand die zelf jachtgelegenheid zoekt; ruis = geen jachtkans
    for naam, punten in (("type_sterk", 25), ("type_goed", 12), ("regio_dichtbij", 20), ("wild_voorkeur", 8),
                         ("gunstig", 10), ("regio_ver", -20), ("concurrent", -35), ("ruis", -30)):
        treffers = raak(regels.get(naam, []))
        if treffers:
            score += punten
            redenen.append(f"{punten:+d} {naam}: {', '.join(treffers[:4])}")
    score += int(bron.get("gewicht", 0))
    return max(0, min(100, score)), redenen


# ---------------------------------------------------------------- ophalen

_robots: dict[str, urllib.robotparser.RobotFileParser | None] = {}


def mag_ophalen(url: str) -> bool:
    delen = urllib.parse.urlsplit(url)
    basis = f"{delen.scheme}://{delen.netloc}"
    if basis not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            req = urllib.request.Request(basis + "/robots.txt", headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=20) as r:
                rp.parse(r.read().decode("utf-8", "replace").splitlines())
            _robots[basis] = rp
        except Exception:
            _robots[basis] = None  # geen robots.txt bereikbaar: niet blokkeren
    rp = _robots[basis]
    return True if rp is None else rp.can_fetch(USER_AGENT, url)


def haal_op(url: str) -> str:
    req = urllib.request.Request(url, headers={
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "nl,de;q=0.8,fr;q=0.6,en;q=0.4",
    })
    with urllib.request.urlopen(req, timeout=30) as r:
        ruw = r.read(3_000_000)
        charset = r.headers.get_content_charset() or "utf-8"
    return ruw.decode(charset, "replace")


# ---------------------------------------------------------------- hoofdprogramma

def laad_toml(pad: Path) -> dict:
    with pad.open("rb") as f:
        return tomllib.load(f)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--bronnen", default=str(HIER / "sources.toml"))
    p.add_argument("--profiel", default=None, help="standaard profile.toml, anders profile.example.toml")
    p.add_argument("--staat", default=str(HIER / "state" / "gezien.json"))
    p.add_argument("--uit", default=str(HIER / "out"))
    p.add_argument("--bron", default=None, help="alleen bronnen waarvan de id deze tekst bevat")
    p.add_argument("--droog", action="store_true", help="niets als gezien opslaan")
    p.add_argument("--pauze", type=float, default=2.0, help="seconden tussen verzoeken")
    args = p.parse_args(argv)

    profiel_pad = Path(args.profiel) if args.profiel else HIER / "profile.toml"
    if not profiel_pad.exists():
        profiel_pad = HIER / "profile.example.toml"
    profiel = laad_toml(profiel_pad)
    bronnen = [b for b in laad_toml(Path(args.bronnen)).get("bron", []) if b.get("actief", True)]
    if args.bron:
        bronnen = [b for b in bronnen if args.bron in b["id"]]

    staat_pad = Path(args.staat)
    gezien: dict = json.loads(staat_pad.read_text()) if staat_pad.exists() else {}
    nu = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    nieuw, verslag = [], []
    for i, bron in enumerate(bronnen):
        if i:
            time.sleep(args.pauze)
        regel = {"bron": bron["id"], "naam": bron.get("naam", bron["id"]), "url": bron["url"]}
        try:
            if not bron.get("negeer_robots") and not mag_ophalen(bron["url"]):
                regel.update(status="overgeslagen", detail="robots.txt staat ophalen niet toe")
                verslag.append(regel)
                continue
            uittrekker = blokken_uit_html if bron.get("soort") == "pagina" else advertenties_uit_html
            items = uittrekker(haal_op(bron["url"]), bron["url"], bron)
        except urllib.error.HTTPError as e:
            regel.update(status="fout", detail=f"HTTP {e.code}")
            verslag.append(regel)
            continue
        except Exception as e:  # netwerk, time-out, decodeerfout
            regel.update(status="fout", detail=f"{type(e).__name__}: {e}"[:200])
            verslag.append(regel)
            continue

        eerste_keer = not any(v["bron"] == bron["id"] for v in gezien.values())
        aantal_nieuw = 0
        for item in items:
            sleutel = hashlib.sha1(item["url"].encode()).hexdigest()[:16]
            if sleutel in gezien:
                continue
            gezien[sleutel] = {"bron": bron["id"], "url": item["url"], "eerst_gezien": nu}
            score, redenen = schat_in(item, bron, profiel)
            nieuw.append({**item, "bron": bron["id"], "bron_naam": regel["naam"], "land": bron.get("land", "?"),
                          "score": score, "redenen": redenen, "eerst_gezien": nu, "nulmeting": eerste_keer})
            aantal_nieuw += 1
        detail = f"{len(items)} advertenties, {aantal_nieuw} nieuw"
        if not items:
            detail += " - niets herkend: controleer url/link_patroon van deze bron"
        regel.update(status="ok" if items else "leeg", detail=detail)
        verslag.append(regel)

    nieuw.sort(key=lambda x: -x["score"])
    uit = Path(args.uit)
    uit.mkdir(parents=True, exist_ok=True)
    (uit / "nieuwe_leads.json").write_text(json.dumps({"gedraaid": nu, "leads": nieuw, "bronnen": verslag},
                                                     ensure_ascii=False, indent=2))
    (uit / "digest.md").write_text(maak_digest(nu, nieuw, verslag, int(profiel.get("drempel", 50))))
    if not args.droog:
        staat_pad.parent.mkdir(parents=True, exist_ok=True)
        staat_pad.write_text(json.dumps(gezien, ensure_ascii=False, indent=1))

    fouten = [r for r in verslag if r["status"] == "fout"]
    print(f"{len(bronnen)} bronnen, {len(nieuw)} nieuwe advertenties, {len(fouten)} bronnen met fout. Zie {uit / 'digest.md'}")
    return 1 if bronnen and len(fouten) == len(bronnen) else 0


def maak_digest(nu: str, nieuw: list[dict], verslag: list[dict], drempel: int) -> str:
    r = [f"# Jacht-scout {nu[:10]}", ""]
    top = [x for x in nieuw if x["score"] >= drempel and not x["nulmeting"]]
    rest = [x for x in nieuw if x["score"] < drempel and not x["nulmeting"]]
    nul = [x for x in nieuw if x["nulmeting"]]
    r.append(f"## Kansrijk ({len(top)})")
    for x in top:
        r += ["", f"### [{x['score']}] {x['titel']}", f"- Bron: {x['bron_naam']} ({x['land']})", f"- Link: {x['url']}",
              f"- Waarom: {'; '.join(x['redenen']) or 'geen specifieke treffers'}", f"- Tekst: {x['context']}"]
    r += ["", f"## Overig nieuw ({len(rest)})"]
    r += [f"- [{x['score']}] {x['titel']} - {x['bron_naam']} - {x['url']}" for x in rest]
    if nul:
        r += ["", f"## Nulmeting ({len(nul)})",
              "Eerste keer dat deze bron is uitgelezen; dit stond er al en telt niet als nieuw.", ""]
        r += [f"- [{x['score']}] {x['titel']} - {x['bron_naam']} - {x['url']}" for x in nul[:60]]
    r += ["", "## Bronnen"]
    r += [f"- {v['status'].upper()}: {v['naam']} - {v['detail']}" for v in verslag]
    return "\n".join(r) + "\n"


if __name__ == "__main__":
    sys.exit(main())
