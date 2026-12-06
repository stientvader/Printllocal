# Printllocal – design

Dit bestand beschrijft de huisstijl van Printllocal: kleuren, letters, vormen, onderdelen en toon.
Gebruik het als bron bij nieuwe schermen, marketing of als je een ontwerptool of AI-assistent instrueert.
De waarden komen uit `public/css/app.css`; bij twijfel is die stylesheet leidend.

## Kern

**Motto:** laag voor laag, bij jou om de hoek.

**Het idee:** een 3D-print wordt laag voor laag opgebouwd. Dat is het terugkerende motief: kaarten,
knoppen en het logo rusten op gestapelde gekleurde strepen, als de lagen van een print.

**Gevoel:** vriendelijk, lokaal, een beetje speels, nooit technisch. Het moet voelen als iets lenen
bij de buren, niet als een fabriek of een webshop.

**Uitgangspunten**

- **Mobiel eerst.** Het meeste gebruik is op de telefoon; brede schermen krijgen een aangepaste lay-out.
- **Geen vaktaal.** De klant hoeft niets van 3D-printen te weten. "Voor buiten" in plaats van "ASA",
  "stevig" in plaats van "30% infill".
- **Eén ding tegelijk.** Elke pagina heeft één duidelijke hoofdknop.
- **Toegankelijk.** Tekst haalt minstens WCAG AA (contrast 4,5:1), knoppen zijn minstens 44 px hoog,
  alles werkt met het toetsenbord.

## Kleuren

Vier hoofdkleuren: dennengroen, tompouce-roze, botergeel en crème. Alleen een lichte stijl; er is
(nog) geen donkere modus.

| Naam | Token | Hex | Gebruik |
| --- | --- | --- | --- |
| Dennengroen | `--pine` | `#0f3f36` | Tekst, randen, hoofdknoppen, tabbalk, hero |
| Dennengroen diep | `--pine-deep` | `#0a2b25` | Schaduw onder groene knoppen |
| Dennengroen zacht | `--pine-soft` | `#dcebe4` | Chips, "gelukt"-meldingen, tegels |
| Roze | `--pink` | `#ff9bb8` | Accentknop, actief tabblad, eerste printlaag, focusrand van velden |
| Roze diep | `--pink-deep` | `#e77a9b` | Hover en nadruk op roze |
| Roze zacht | `--pink-soft` | `#ffe3ec` | Info-labels, hover in de navigatie |
| Geel | `--sun` | `#ffd25e` | Tweede printlaag, tellers, waarschuwingslabels, nadruk in de hero |
| Geel diep | `--sun-deep` | `#e9b23a` | Nadruk op geel |
| Geel zacht | `--sun-soft` | `#fff1c9` | Rekenvoorbeelden, waarschuwingen, code |
| Crème | `--cream` | `#fff7ea` | Achtergrond van de pagina |
| Wit | `--paper` | `#ffffff` | Kaarten en invoervelden |
| Gedempt | `--muted` | `#4f6b63` | Bijschriften, hulpteksten, datums |
| Lijn | `--line` | `rgba(15,63,54,.16)` | Scheidingslijnen binnen een kaart |
| Fout | `--danger` | `#a3241c` | Foutmeldingen, verwijderen |
| Fout zacht | `--danger-soft` | `#fde5e2` | Achtergrond van foutmeldingen |

**Contrast (gemeten)**

| Combinatie | Verhouding |
| --- | --- |
| Groen op crème / wit | 11,1 / 11,8 |
| Crème op groen | 11,1 |
| Groen op roze | 6,0 |
| Groen op geel | 8,2 |
| Gedempt op crème / wit | 5,5 / 5,8 |
| Fout op fout zacht | 6,2 |
| Geel op groen (hero) | 8,2 |
| Placeholder `#8ba39b` op wit | 2,7 (te laag voor tekst; alleen voor voorbeeldtekst in een leeg veld) |

**Regels**

- Tekst is altijd groen of crème. Nooit roze of gele tekst op een lichte achtergrond.
- Roze en geel zijn vlakken, geen tekstkleuren. Uitzondering: geel woord in de groene hero.
- Gebruik op één scherm maar één roze hoofdknop.

## Letters

| Rol | Lettertype | Gewicht | Grootte |
| --- | --- | --- | --- |
| Koppen (`--display`) | Bricolage Grotesque | 800 | h1 30 px (breed 38 px), h2 21 px, hero 37 px (breed 52 px) |
| Tekst (`--body`) | Figtree | 500 | 16 px, regelhoogte 1,5 |
| Nadruk | Figtree | 750 | — |
| Knoppen | Figtree | 750 | 16 px (klein 14 px, groot 18 px) |
| Labels | Figtree | 750 | 14 px |
| Bijschrift | Figtree | 500 | 13–14 px, kleur gedempt |
| Bedragen en tegels | Bricolage Grotesque | 800 | 19–21 px |

- Beide lettertypes staan lokaal in `public/fonts/` (OFL-licentie), dus geen Google Fonts nodig.
- Koppen krijgen `letter-spacing: -0.02em` (hero `-0.035em`) en `text-wrap: balance`.
- Invoervelden zijn altijd 16 px, anders zoomt iOS in.

## Vorm

| Token | Waarde | Waar |
| --- | --- | --- |
| `--radius` | 22 px | Kaarten |
| — | 28 px | Hero, tabbalk |
| — | 14–16 px | Invoervelden, keuzetegels, meldingen |
| — | 999 px | Knoppen, chips, labels, voortgangsbalk |
| `--edge` | 2 px massief dennengroen | Rand van bijna alles |
| `--layers` | `0 4px 0 roze, 0 8px 0 geel` | De twee printlagen onder een kaart |

**Schaduwen zijn harde strepen, geen vage gloed.** Een knop rust op een groene streep van 4 px. Bij
indrukken zakt hij 3 px omlaag en wordt de streep 1 px: hij voelt als een echte knop.

**Ruimte:** paginarand 16 px, ruimte tussen secties 28 px (breed 36 px), binnen een kaart 16 px,
tussen formuliervelden 16 px. Inhoud is maximaal 720 px breed; de bovenbalk op brede schermen 1040 px.

## Onderdelen

**Knoppen**

| Soort | Uiterlijk | Gebruik |
| --- | --- | --- |
| `btn-primary` | Groen vlak, crème tekst | De hoofdactie: bestellen, opslaan, accepteren |
| `btn-accent` | Roze vlak, groene tekst | De belangrijkste actie op de homepage en "zet me aan" |
| `btn` | Wit vlak, groene rand | Tweede keuze: bericht sturen, terug |
| `btn-quiet` | Geen rand, rode tekst | Verwijderen, annuleren |
| `btn-link` | Onderstreepte tekst | Kleine nevenactie |

Maten: standaard 48 px hoog, klein 38 px, groot 56 px. Op mobiel is de hoofdknop vaak schermbreed
(`btn-block`).

**Kaart** (`card`): wit, groene rand van 2 px, hoek 22 px, met de roze en gele laag eronder. Een
klikbare kaart zakt bij indrukken in de lagen; op een breed scherm komt hij bij hover iets omhoog.

**Hero:** groen vlak met crème tekst, één woord in geel ("Laat het printen bij de *buren*"), een roze
hoofdknop en een foto die zacht in het groen overloopt (geen harde rand).

**Tabbalk (mobiel):** een zwevende groene pil onderaan met vijf tabbladen: Home, Printen,
Bestellingen/Opdrachten, Berichten, Account. Het actieve tabblad krijgt een roze vlak achter het
icoon. Vanaf 800 px verdwijnt de tabbalk en staat de navigatie bovenaan.

**Formulieren:** label boven het veld (14 px, vet), veld 50 px hoog, wit, groene rand, hoek 14 px.
Focus is een roze rand van 3 px. Hulptekst staat onder het veld in gedempt grijsgroen. Een
foutmelding staat bovenaan het formulier waar de fout zit, en wat de gebruiker had ingevuld blijft staan.

**Keuzetegels** (`pill`): voor keuzes als materiaal, doel of levering. Wit met groene rand; gekozen
wordt roze, komt 2 px omhoog en krijgt een groene streep eronder.

**Labels en tellers**

| Soort | Kleur | Voorbeeld |
| --- | --- | --- |
| `badge-warn` | Geel | **Jij bent aan de beurt**: betalen, accepteren, verzenden, ontvangst bevestigen |
| `badge-info` | Roze zacht | De ander is aan de beurt, bijvoorbeeld "Wordt geprint" voor de klant |
| `badge-ok` | Groen | Afgerond, Gekozen |
| `badge-muted` | Crème, grijze rand | Geannuleerd, Nog niet ingediend |
| `badge-count` | Geel bolletje | Aantal nieuwe berichten of open opdrachten |
| `tag-price` / `tag-near` / `tag-top` | Geel / roze / groen | Goedkoopst / Dichtbij / Best beoordeeld |
| `tag-pref` / `tag-over` | Groen zacht / roze zacht | Jouw keuze / Boven je budget |

Dezelfde bestelling kan dus voor de klant roze en voor de printer geel zijn: geel betekent altijd
"hier moet jij iets doen".

**Meldingen** (`notice`): rand van 2 px, hoek 16 px. Gelukt is groen zacht, waarschuwing geel zacht,
fout rood zacht met rode tekst, info wit.

**Voortgang** (`stepper`): vier stappen (Betaald, Wordt geprint, Verzonden of Ligt klaar, Ontvangen).
Gedaan is een groene balk, bezig een roze balk, nog te doen een gestippelde lijn.

**Avatar:** rond met groene rand en initialen in Bricolage Grotesque, op roze, geel, groen of mint.

**Sterren:** 42 px, groene omlijning; gekozen sterren zijn geel.

## Logo en beeld

- **Logo:** een kaartpin in dennengroen, met de onderkant gevuld met roze en gele strepen (printlagen)
  en een crème stip. Het woordmerk is "printllocal" in Bricolage Grotesque 800; de dubbele **ll**
  krijgt een roze en gele streep eronder. Bestand: `public/icon.svg`.
- **Illustraties:** platte SVG's in de vier huiskleuren met groene omlijning (`public/img/*.svg`).
- **Foto's:** gemaakt met Dreamina, warm en huiselijk: printers op een bureau of keukentafel, handen,
  prints in de huiskleuren (`public/img/dreamina/`). Geen fabriekshallen, geen stockfoto's met pakken.
  Ontwerpvoorbeelden staan in `docs/ontwerp/`.
- **Iconen:** eigen lijniconen, 20 px, lijndikte 2, ronde uiteinden, in de kleur van de tekst.

## Toon

- **Je en jij**, kort en concreet. Eén gedachte per zin.
- **Zeg wat er gebeurt en wat je moet doen.** "Je bestelling wordt geprint. Je krijgt bericht zodra
  hij klaarligt." In plaats van "Status gewijzigd".
- **Geld altijd uitgeschreven** met euroteken en komma: € 14,76. Laat zien waar een bedrag uit bestaat.
- **Fouten zonder schuld en met een oplossing:** "Vul je volledige adres in: naam, straat en huisnummer,
  postcode (bijv. 3511 AB) en plaats."
- **Printers zijn "printers" of "buren"**, klanten zijn "klanten". Geen "makers", "hubs" of "vendors".
- **Woorden die we vermijden:** infill, layer height, slicer, G-code en STL zonder uitleg.

## Lay-out per schermbreedte

| Breedte | Wat verandert |
| --- | --- |
| < 480 px | Eén kolom, zwevende tabbalk, knoppen vaak schermbreed |
| ≥ 480 px | Keuzetegels in vier kolommen |
| ≥ 800 px | Navigatie bovenaan, geen tabbalk, hero in twee kolommen, stappen naast elkaar, hover-effecten |

Bij "beperk beweging" (`prefers-reduced-motion`) staan alle overgangen uit.

## Bekende punten

- Placeholdertekst haalt het contrast voor gewone tekst niet (2,7:1). Zet nooit belangrijke informatie
  alleen in een placeholder.
- Er is geen donkere modus.
