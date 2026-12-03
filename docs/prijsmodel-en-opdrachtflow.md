# Printlocal – startversie: prijsmodel en opdrachtflow (v0.2)

*Vervangt v0.1. Uitgangspunt: **zo simpel mogelijk** voor klant en printer. Alle bedragen zijn aannames en moeten getest worden.*

## Wat er in de startversie zit (en wat niet)

| Wel | Nog niet (later) |
|---|---|
| Klant **met een bestand** (STL/3MF of MakerWorld/Printables-link) | Ontwerpers/catalogus met royalty |
| **Eén stad** | Landelijk |
| **PLA en PETG**, een handvol kleuren | Resin, nylon, speciale materialen |
| **Vaste prijs**, berekend door Printlocal | Eigen tarieven per printer, biedingen |
| Ophalen of verzenden | Afhaalpunten |
| Klant kiest printer op **rating, kleuren, afstand, levertijd** | Automatisch toewijzen |
| "Geen bestand?" → simpel formulier, **handmatig** afgehandeld | AI-ontwerp in het platform |

**Waarom vaste prijzen in het begin?**
- Printer hoeft **niets uit te rekenen of in te stellen**: alleen zijn kleuren en of hij ophalen/verzenden doet.
- Klant ziet **één duidelijke prijs**, wie hij ook kiest. Hij kiest dan op wat er echt toe doet: rating, kleur, afstand en snelheid.
- Geen prijsbederf tussen printers, geen biedingen, geen wachttijd.
- Later kunnen goede printers een eigen (hogere) prijs krijgen.

---

## 1. De prijs

**Printprijs** = €3,00 start + €0,06 per gram (PLA) / €0,08 per gram (PETG) + €1,00 per printuur
- Minimum printprijs: **€8,50**
- Gewicht en printtijd rekent het platform automatisch uit het bestand.

**Klant betaalt**: printprijs + **€1,50 servicekosten** + verzending (alleen bij verzenden, ca. €4,50–5,00)

**Printer ontvangt**: printprijs − **12% commissie** (verzendlabel betaalt het platform uit de verzendkosten)

### Voorbeeld: kabelhouder, PLA, 40 g, 2 uur, ophalen
| | Bedrag |
|---|---|
| Printprijs (€7,40 → minimum) | €8,50 |
| Servicekosten | €1,50 |
| **Klant betaalt** | **€10,00** |
| Printer ontvangt | €7,48 (≈ €6,60 na filament en stroom) |
| Printlocal (na ca. €0,29 betaalkosten) | €2,23 |

### Voorbeeld: tabletop-terrein, PLA, 150 g, 8 uur, verzenden
| | Bedrag |
|---|---|
| Printprijs | €20,00 |
| Servicekosten + verzending | €1,50 + ≈ €5,00 |
| **Klant betaalt** | **≈ €26,50** |
| Printer ontvangt | €17,60 (≈ €14,35 na filament en stroom) |
| Printlocal | €3,61 |

---

## 2. Wat de klant ziet

### Stap 1 – Uploaden
Bestand slepen of link plakken → 3D-voorbeeld + afmetingen + **prijs direct zichtbaar**.

### Stap 2 – Kiezen
- Materiaal: **PLA** (standaard) of **PETG** ("sterker, voor buiten of warmte")
- Kleur: kies een kleur **of "Kleur maakt niet uit"**
- Ophalen of verzenden

### Stap 3 – Printer kiezen
Een lijst van printers in de buurt die het bestand kunnen printen:

> **Jeroen** · ★ 4,8 (23 reviews) · 1,2 km · ophalen
> Kleuren: ⚫ zwart ⚪ wit 🔴 rood 🔵 blauw 🟢 groen
> Klaar uiterlijk **zaterdag 6 december**
> **€10,00** · [Kies Jeroen]

- Bij een gekozen kleur zie je **alleen printers die die kleur hebben**.
- Bij **"Kleur maakt niet uit"** zie je alle printers, gesorteerd op snelst klaar; de printer kiest een kleur die hij heeft en die komt op de foto vóór levering.
- Nieuwe printers zonder reviews krijgen een label **"Nieuw – getest door Printlocal"** (testprint goedgekeurd).
- Prijs is bij elke printer gelijk.

### Stap 4 – Betalen
iDEAL. Geld blijft bij Printlocal tot de klant akkoord geeft.

### Zekerheden voor de klant
- ✔ Vaste prijs, alles inbegrepen
- ✔ Klaar uiterlijk op de getoonde datum
- ✔ Steunmateriaal verwijderd, schoongemaakt
- ✔ Foto van je print vóór ophalen/verzenden
- ✔ Niet goed? Gratis opnieuw of geld terug
- ✔ Zegt de printer nee of reageert hij niet? Je kiest een andere printer (zelfde prijs) of krijgt direct je geld terug.

---

## 3. Wat de printer ziet

### Aanmelden (5 minuten)
- Naam, postcode, ophalen en/of verzenden
- Welke printer(s) – bepaalt bouwvolume
- Welke **kleuren PLA/PETG** hij op voorraad heeft (aanvinken)
- Testprint maken en foto's uploaden → goedgekeurd = actief
- **Aan/uit-knop** (vakantie of druk)

### Opdrachtkaart
> **Nieuwe opdracht – reageer vóór morgen 10:00**
> [3D-voorbeeld]
> Kabelhouder · PLA · kleur: zwart · 40 g · ca. 2 uur
> Ophalen · klaar uiterlijk zaterdag
> **Jij verdient: €7,48**
> **[ Ja, ik print het ]**   [ Nee ]

### Spelregels (kort)
| Regel | Inhoud |
|---|---|
| **Reactietijd** | **12 uur** (nachten tellen niet mee na 22:00 tot 08:00) |
| **Levertijd** | Klaar binnen **3 dagen** na "ja" |
| **Nee zeggen** | Mag altijd, geen straf |
| **Niet reageren** | Vaak niet reageren → automatisch op "uit" gezet, met een berichtje |
| **Kwaliteit** | Steun weg, schoon, kleur en materiaal zoals besteld |
| **Foto** | Verplicht vóór levering |
| **Uitbetaling** | Na akkoord klant, of automatisch 48 uur na levering |
| **Klacht terecht** | Opnieuw printen of geen uitbetaling |

---

## 4. Hoe te beginnen (voorstel)

**Fase 0 – Handmatig testen (2–4 weken), nog zonder platform**
- Simpele website: bestand uploaden, kleur kiezen, "ophalen/verzenden", contactgegevens.
- Prijs uitrekenen en printer koppelen doe je zelf (slicer + WhatsApp met 5–10 printers).
- Doel: 20–30 betaalde opdrachten. Leren: welke prijs werkt, wat mensen laten printen, waar het misgaat.

**Fase 1 – Startversie van het platform (één stad)**
- Upload met automatische prijs, printerlijst met rating en kleuren, iDEAL, opdrachtkaart met ja/nee, foto-upload, reviews.
- 20–30 printers, waarvan een deel uit fase 0.

**Fase 2 – Uitbreiden**
- Meer steden, meer materialen, eigen prijzen voor topprinters, ontwerp op maat, later ontwerpers/catalogus.

## Open punten
- Is €10 minimum acceptabel voor klanten? (testen in fase 0)
- Welke stad eerst?
- Welke kleuren als standaardlijst (bijv. 8 basiskleuren)?
- Verzendpartner (bijv. Sendcloud/MyParcel) ⚠️
- Btw en DAC7 voor printers zonder KvK – laten toetsen door een boekhouder ⚠️
