# Printlocal – prijsmodel en opdrachtflow (concept v0.1)

*Alle bedragen zijn **aannames** om mee te rekenen en moeten getest worden. Betaalkosten (iDEAL) en verzendtarieven zijn globale schattingen.*

## Doelen
1. **Klant weet direct waar hij aan toe is**: één alles-in prijs, een vaste uiterlijke leverdatum en wat hij krijgt, nog vóór hij betaalt.
2. **Printer kent de kaders**: hij krijgt alleen opdrachten die passen bij zijn eigen instellingen, ziet direct wat hij netto verdient, en zegt met één tik ja of nee.

---

## 1. De drie partijen

| Partij | Levert | Wordt betaald door | Verdient |
|---|---|---|---|
| **Klant** (Sanne, Mark) | Opdracht + betaling | – | – |
| **Printer** (Jeroen, Fatima) | Print + afwerking + levering | Klant via platform | Printprijs min commissie |
| **Ontwerper** (Lisa) | Het model (catalogus) of een ontwerp op maat | Klant via platform | Royalty per print of ontwerptarief |
| **Printlocal** | Matching, betaling, garantie, regels | Klant + printer + ontwerper | Servicekosten + commissie |

**Lisa staat aan geen van beide kanten: ze is een derde partij.** Net als de printer is ze een leverancier van de klant: de printer levert het fysieke product, Lisa levert het ontwerp. Printlocal is daarmee een *driezijdige* marktplaats. In de praktijk kan één persoon beide rollen hebben (een printer die ook ontwerpt).

---

## 2. Prijsopbouw

### Wat de printer eenmalig instelt (tariefformule)
| Onderdeel | Voorbeeld (hobbyist) |
|---|---|
| Starttarief per opdracht (voorbereiden, schoonmaken) | €3,00 |
| Prijs per gram PLA | €0,06 |
| Prijs per gram PETG | €0,08 |
| Prijs per printuur | €1,00 |
| Extra afwerking (schuren/grondverf) | eigen tarief of niet aangeboden |

Het platform biedt **standaardtarieven** als startpunt aan, zodat een nieuwe printer niets hoeft uit te zoeken.

### Wat het platform automatisch berekent
- **Gewicht en printtijd** van het bestand, via een slicer op de server (PrusaSlicer/OrcaSlicer zonder scherm) met een standaardprofiel.
- **Printprijs per printer** = starttarief + gram × €/gram + uren × €/uur, met een **minimum van €8,50**.
- **Royalty** van de ontwerper (vast bedrag dat de ontwerper zelf instelt), indien van toepassing.

### Wat de klant betaalt
**Printprijs + royalty + servicekosten €1,50 + verzending (alleen als hij niet ophaalt)**

### Wat Printlocal inhoudt
- **12% commissie** op de printprijs (bij de printer).
- **20% commissie** op ontwerpopdrachten op maat.
- **0% op royalty** in het begin, om ontwerpers aan te trekken.
- Betaalkosten ca. €0,29 per transactie zijn voor Printlocal.

---

## 3. Drie voorbeeldopdrachten

### A. Sanne: kabelhouder met eigen bestand (PLA, 40 g, 2 uur, ophalen)
| | Berekening | Bedrag |
|---|---|---|
| Formule printer | €3 + 40 × €0,06 + 2 × €1 | €7,40 |
| Printprijs (minimum) | | **€8,50** |
| Servicekosten | | €1,50 |
| **Klant betaalt** | | **€10,00** |
| Printer ontvangt | €8,50 − 12% | €7,48 |
| ↳ min materiaal en stroom | ca. €0,80 + €0,06 | **≈ €6,60 netto** |
| Printlocal | €1,02 + €1,50 − €0,29 | **€2,23** |

### B. Sanne: Warhammer-terrein van Lisa via de catalogus (PLA, 150 g, 8 uur, verzenden)
| | Berekening | Bedrag |
|---|---|---|
| Printprijs | €3 + 150 × €0,06 + 8 × €1 | €20,00 |
| Royalty Lisa | | €2,00 |
| Servicekosten | | €1,50 |
| Verzending (pakket) | | ≈ €5,00 |
| **Klant betaalt** | | **≈ €28,50** |
| Printer ontvangt | €20 − 12% (+ verzendlabel betaald) | €17,60 |
| ↳ min materiaal en stroom | ca. €3,00 + €0,24 | **≈ €14,35 netto** |
| Lisa ontvangt | | **€2,00** |
| Printlocal | €2,40 + €1,50 − €0,29 | **€3,61** |

### C. Mark: knop wasmachine, ontwerp nodig (PETG, 15 g, 1 uur, inclusief proefprint, ophalen)
| | Berekening | Bedrag |
|---|---|---|
| Ontwerp op maat (vast tarief "eenvoudig onderdeel", incl. 1 proefprint) | | €15,00 |
| Printprijs (minimum) | €3 + 15 × €0,08 + 1 × €1 = €5,20 → minimum | €8,50 |
| Servicekosten | | €1,50 |
| **Klant betaalt** | | **€25,00** |
| Ontwerper ontvangt | €15 − 20% | **€12,00** |
| Printer ontvangt | €8,50 − 12% | **€7,48** |
| Printlocal | €3,00 + €1,02 + €1,50 − €0,29 | **€5,23** |

**Conclusie:** Printlocal verdient €2–4 per gewone print en ruim €5 per ontwerpopdracht. Ontwerpopdrachten en grotere orders zijn nodig om rendabel te worden.

### Vaste tarieven voor ontwerp op maat (voorstel)
| Categorie | Voorbeelden | Tarief klant |
|---|---|---|
| Eenvoudig | Knop, kapje, afstandhouder, haakje | €15 |
| Gemiddeld | Beugel, houder met meerdere maten, klipje met veer | €30 |
| Complex | Meerdelig, scharnier, schroefdraad | op offerte (biedmodel) |

---

## 4. Wat de klant ziet vóór hij betaalt

> **Kabelhouder – PLA zwart – 1 stuk**
> **€10,00 alles inbegrepen** (ophalen in Utrecht-Oost, 1,2 km)
> Klaar uiterlijk **vrijdag 5 december 17:00**
> ✔ Steunmateriaal verwijderd en schoongemaakt
> ✔ Je ziet een foto van je print voordat je hem ophaalt
> ✔ Niet goed? Gratis opnieuw geprint of je geld terug

**Lijst met printers** (bij een bestand): elke printer met *eigen prijs*, uiterlijke leverdatum, afstand, sterren en foto's van eerder werk. Standaard gesorteerd op "beste keus" (prijs, reviews en snelheid gecombineerd).

**Prijsgarantie**: de betaalde prijs staat vast. Als de gekozen printer nee zegt, gaat de opdracht naar de volgende passende printer **voor dezelfde of een lagere prijs**; lukt dat niet binnen de reactietijd, dan krijgt de klant direct zijn geld terug.

---

## 5. Kaders voor de printer

### Instellingen in het profiel (bepalen welke opdrachten hij te zien krijgt)
- Printers en bouwvolume (bijv. 256 × 256 × 256 mm)
- Materialen en kleuren **op voorraad**
- Maximale printtijd per opdracht (bijv. 12 uur)
- Maximaal aantal opdrachten per week
- Ophalen en/of verzenden, en straal in km
- Beschikbaarheid: aan/uit en **vakantiestand**
- Doet hij ook ontwerpopdrachten? (ja/nee)
- **Automatisch accepteren** van opdrachten die binnen al deze kaders vallen (aan/uit)

### De opdrachtkaart (één scherm, één tik)
> **Nieuwe opdracht – reageer binnen 2 uur**
> [3D-voorbeeld]
> Kabelhouder · PLA zwart · 40 g · ca. 2 uur printen
> Ophalen · klaar uiterlijk vrijdag 17:00
> **Jij verdient: €7,48**
> **[ Accepteren ]**   [ Weigeren ]

### Spelregels
| Regel | Inhoud |
|---|---|
| **Reactietijd** | 2 uur (tussen 08:00 en 22:00). Geen reactie = automatisch doorgezet. |
| **Weigeren** | Altijd toegestaan, zonder straf. Reden optioneel. |
| **Niet reageren** | Herhaaldelijk niet reageren → lager in de lijst of tijdelijk gepauzeerd. |
| **Annuleren na accepteren** | Telt als strafpunt; bij 3 strafpunten gepauzeerd. |
| **Kwaliteitsnorm** | Steunmateriaal weg, geen zichtbare draadjes of loszittende lagen, kleur en materiaal zoals besteld, maten binnen ±0,3 mm bij passende onderdelen. |
| **Foto vóór levering** | Verplicht, vanuit 2 hoeken; bij passende onderdelen met schuifmaat. |
| **Deadline** | Uiterlijke leverdatum halen; te laat = korting voor de klant ten laste van de printer. |
| **Uitbetaling** | Na akkoord van de klant, of automatisch 48 uur na levering. |
| **Klacht terecht** | Printer print gratis opnieuw of krijgt niet betaald. |

---

## 6. Opdrachtflow in het kort

```
Klant uploadt bestand / kiest catalogusmodel / vraagt ontwerp aan
        │
        ▼
Platform: check printbaarheid → gewicht & printtijd → prijs per passende printer
        │
        ▼
Klant kiest printer en betaalt (geld in bewaring)
        │
        ▼
Printer krijgt opdrachtkaart ──► Weigert / reageert niet ──► volgende printer (zelfde of lagere prijs) of geld terug
        │ Accepteert (of automatisch)
        ▼
Printen → foto uploaden → klant keurt foto goed
        │
        ▼
Ophalen (code) of verzenden (label via platform)
        │
        ▼
Klant akkoord of 48 uur verstreken → uitbetaling printer (+ royalty ontwerper) → review
```

## 7. Open punten
- Minimumprijs €8,50 / klant €10: test of klanten dit accepteren.
- Royalty: vast bedrag per model of percentage? Wie bepaalt de hoogte?
- Reactietijd 2 uur: haalbaar voor hobbyisten? Eventueel kortere tijd beter belonen.
- Verzendtarieven en welk verzendplatform (bijv. Sendcloud/MyParcel) ⚠️.
- Btw: printers zonder KvK vs. met KvK (KOR) en btw over servicekosten/commissie ⚠️ – laten toetsen door een boekhouder.
