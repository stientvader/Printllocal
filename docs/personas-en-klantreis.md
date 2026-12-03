# Printlocal – personas en klantreis (concept v0.1)

*Opgesteld op basis van de interviewrondes van 3 december 2026. Aannames zijn gemarkeerd met ⚠️ en moeten getest worden.*

## Uitgangspunten (besluiten tot nu toe)

| Onderwerp | Keuze |
|---|---|
| Eerste klant | Iemand **met een bestand, zonder printer** |
| Wat ze laten printen | Huisspullen, hobby-onderdelen, decoratie/cadeaus, speelgoed/spellen |
| Waarom Printlocal | **Snel en dichtbij** + **goedkoop** |
| Budget per opdracht | **€10–€25** ⚠️ |
| Hoe ze ons vinden | **Google**: "3D print laten maken" |
| Levering | **Ophalen óf verzenden**, klant kiest |
| Geen bestand? | **Vanaf dag 1**: "wij maken het ontwerp" (AI + ontwerper) |
| Matching | **Printers doen een bod** (offertemodel) |
| Grootste zorg | **Kwaliteit valt tegen** |
| Printers | **Hobbyist thuis** en **serieuze bijverdiener** |
| Motivatie printers | Geld, geen gedoe, erkenning, vaste stroom opdrachten |

---

## Persona's – vraagzijde

### 1. "Sanne", heeft een bestand (primaire persona)
- 25–45, digitaal vaardig, scrolt op MakerWorld/Pinterest/TikTok en ziet handige prints.
- Heeft geen printer en wil er (nog) geen kopen: "voor één of twee dingetjes niet de moeite".
- Zoekt op Google "3D print laten maken" en vindt nu printbureaus met onduidelijke prijzen of JLC3DP met lange levertijd uit China.
- **Wil:** binnen 1–3 dagen, €10–€25, weten wat ze krijgt (kleur, materiaal, foto).
- **Angst:** dat het er goedkoop/slordig uitziet, of dat ze moet uitleggen wat ze bedoelt in vaktaal.
- ⚠️ Let op licenties: veel modellen zijn "niet-commercieel". Bestand moet eigen werk zijn of commercieel printen toestaan.

### 2. "Mark", heeft een probleem of idee, geen bestand (tweede persona, dag 1)
- 35–65, kapot onderdeel in huis of een idee voor een cadeau/oplossing op maat.
- Heeft geen idee wat STL is.
- **Wil:** foto + maten uploaden en horen "dit kan, kost zoveel".
- **Angst:** dat het niet past en hij voor niets betaalt.
- Hogere prijs acceptabel omdat er ontwerpwerk in zit ⚠️.

## Persona's – aanbodzijde

### 3. "Jeroen", hobbyist thuis
- Heeft 1–2 Bambu/Prusa-printers, print vooral voor zichzelf, printer staat vaak stil.
- Heeft geen KvK, wil de printer en het filament terugverdienen.
- **Wil:** af en toe een leuke opdracht, geen gedoe met betalen, klantcontact en belasting.
- **Angst:** klagende klanten, betalingsrisico, gedoe met pakketjes.

### 4. "Fatima", serieuze bijverdiener
- Heeft 3–10 printers en een eigen KvK. Adverteert nu op Marktplaats met een "3D printservice".
- **Wil:** vaste stroom opdrachten zonder zelf te adverteren, reviews die haar zichtbaar maken.
- **Angst:** prijsbederf door hobbyisten die alles voor kostprijs doen.

## Persona – ontwerpers

### 5. "Lisa", ontwerper op MakerWorld/Printables
- Publiceert modellen op MakerWorld, Printables of Thangs; soms duizenden downloads.
- Verdient daar weinig (punten/beloningen, tips, betaalde modellen).
- Veel van haar modellen hebben een **niet-commerciële licentie**: anderen mogen ze niet zomaar printen en verkopen.
- **Wil:** geld verdienen als iemand haar ontwerp laat printen, bekendheid, en controle over wie haar werk commercieel print.
- **Rol voor Printlocal:**
  1. **Gelicentieerde catalogus**: Lisa zet haar modellen op Printlocal; bij elke print krijgt zij een vast bedrag of percentage (royalty). Dat lost het licentieprobleem op voor Sanne én de printers.
  2. **Ontwerper voor Mark**: Lisa kan ontwerpopdrachten aannemen (foto/idee → model).
  3. **Marketingkanaal**: Lisa linkt vanaf haar MakerWorld-pagina naar "laat dit printen via Printlocal".
- ⚠️ Controleren: wat staan de voorwaarden van MakerWorld/Printables toe over links naar externe printdiensten?

---

## Klantreis – Sanne (met bestand)

| Fase | Wat Sanne doet | Wat Printlocal doet | Risico / oplossing |
|---|---|---|---|
| **1. Ontdekken** | Googlet "3D print laten maken [stad]" | SEO-pagina per stad, Google Ads op die zoekterm | Concurrentie van bureaus → "vandaag aanvragen, morgen ophalen" |
| **2. Uploaden** | Sleept STL/3MF in de site, of plakt een MakerWorld-link | Automatische check (printbaar, maat), 3D-voorbeeld, **richtprijs** direct zichtbaar | Onduidelijke prijs → altijd een indicatie tonen, ook in het biedmodel |
| **3. Specificeren** | Kiest kleur, materiaal (simpele taal: "stevig", "voor buiten"), afwerking, ophalen/verzenden, deadline | Vertaalt keuzes naar technische eisen | Vaktaal → standaardpakketten |
| **4. Biedingen** | Krijgt binnen X uur 1–5 biedingen van printers in de buurt | Stuurt opdracht naar geschikte printers; toont prijs, levertijd, afstand, reviews, foto's eerder werk | Te traag → maximaal 2–4 uur reactietijd; na timeout automatisch een vaste-prijsaanbod ⚠️ |
| **5. Betalen** | Kiest bod, betaalt via iDEAL | Geld in **escrow** tot acceptatie | Vertrouwen → betaling pas vrijgeven na goedkeuring |
| **6. Productie** | Ziet statusupdates | Printer uploadt **foto vóór verzending/ophalen** | Kwaliteit → klant keurt foto's goed |
| **7. Ontvangen** | Haalt op (adres pas na betaling) of ontvangt per post | Ophaalcode / verzendlabel via platform | Ophalen bij onbekende → optie afhaalpunt ⚠️ |
| **8. Beoordelen** | Geeft akkoord + review | Betaalt printer uit, vraagt review | Klacht → herprint of geld terug, kosten bij printer als het zijn fout is |
| **9. Terugkomen** | Ziet meer prints, bestelt opnieuw | E-mail met "populair in jouw stad", favoriete printer | — |

## Klantreis – Mark (geen bestand)

Verschilt in stap 2–4:
1. Mark uploadt **foto's met referentie** (munt/liniaal) + 2–3 maten + omschrijving.
2. AI maakt een conceptmodel; **printers met CAD-ervaring of een Printlocal-ontwerper** doen een bod op *ontwerp + print*.
3. Mark keurt een 3D-voorbeeld goed. Bij passende onderdelen eerst **één proefprint**.
4. Daarna verder als Sanne vanaf stap 5.

## Printerreis – Jeroen/Fatima

| Fase | Wat de printer doet | Wat Printlocal doet |
|---|---|---|
| **Aanmelden** | Profiel, printers, materialen, postcode, ophalen/verzenden | Snel formulier, geen KvK verplicht |
| **Testprint** | Print vast testobject, uploadt foto's | Beoordeelt, kent niveau toe (basis / geverifieerd) |
| **Eerste opdracht** | Krijgt een (eventueel door Printlocal betaalde) startopdracht | Zorgt voor eerste review |
| **Bieden** | Ziet opdrachten in de buurt, bidt met prijs + levertijd | Prijs-hulp (gewicht/tijd via slicer) zodat bieden 1 minuut kost |
| **Printen en leveren** | Print, maakt schoon, uploadt foto's, verzendt/laat ophalen | Verzendlabel, ophaalcode, klantcontact via platform |
| **Uitbetaling** | Krijgt geld na acceptatie | Regelt uitbetaling en DAC7-registratie |
| **Groeien** | Verzamelt reviews en badges | Meer opdrachten voor goede printers, "maker van de maand" |

---

## Prijsvorming tussen klant en printer

### Hoe anderen het doen ⚠️ (tarieven globaal, actuele cijfers controleren)
| Platform | Model | Fees |
|---|---|---|
| **Fiverr** | Verkoper zet vaste **pakketten** (Basic/Standard/Premium); klant koopt direct. Maatwerk via een "custom offer" in de chat. | Verkoper betaalt ca. 20%; koper betaalt een servicefee (ca. 5–6%, plus extra bij kleine orders). |
| **Upwork** | Klant plaatst een opdracht; freelancers sturen **voorstellen** (bieden kost "Connects", betaalde credits). Vaste prijs met mijlpalen of uurtarief. | Freelancer betaalt een variabel percentage (ca. 0–15%); klant betaalt een marketplace fee. |
| **Werkspot** | Klant plaatst klus, vakmensen **betalen per lead** om te reageren. | Platform verdient aan de vakman, niet per transactie. |
| **Uber** | Platform bepaalt de prijs, chauffeur accepteert of niet. | Platform neemt een groot percentage. |

### Voorstel voor Printlocal: hybride "Fiverr voor standaard, Upwork voor maatwerk"
1. **Printer stelt eenmalig een tariefformule in**: starttarief + €/gram per materiaal + €/printuur + afwerking + verzendopties.
2. **Platform berekent per printer automatisch de prijs** (gewicht en printtijd via de slicer) en toont de klant direct een lijst met echte prijzen, levertijd, afstand en reviews. Geen wachttijd → past bij "snel".
3. **Biedingen alleen voor maatwerk** (Mark: ontwerp nodig, grote of afwijkende opdrachten). Printers/ontwerpers sturen een voorstel met prijs en levertijd.
4. **Minimumprijs** per opdracht (bijv. €10) om prijsbederf en onrendabele kleine orders te voorkomen.
5. **Fees aan beide kanten, klein houden**: bijv. klant €1,50 servicekosten + printer 10–15% commissie. Royalty voor de ontwerper bovenop de printprijs.

## Spanningen om te bespreken

1. **Biedmodel vs. "snel"**: offertes wachten kost tijd en klanten haken af. PrintLoket werkt ook zo. Mogelijke middenweg: direct een richtprijs, biedingen met een maximale reactietijd, en "direct boeken" bij printers met een vaste prijs.
2. **Goedkoop vs. kwaliteit**: biedingen drukken de prijs, goedkope hobbyisten kunnen de kwaliteit drukken. Oplossing: niveaus + reviews zwaar laten meewegen, minimumprijs.
3. **Twee persona's op dag 1**: Sanne en Mark vragen om andere marketing. Voorstel: één site, twee knoppen ("Ik heb een bestand" / "Ik heb een probleem of idee").
4. **€10–€25 budget vs. verdienmodel**: bij 15% commissie is dat €1,50–€3,75 per opdracht. Servicekosten en ontwerpopdrachten (hogere marge) zijn nodig.

## Open vragen voor de volgende ronde
- Welke stad als eerste?
- Hoe lang mag de klant wachten op biedingen?
- Afhaalpunt of altijd bij de printer thuis ophalen?
- Wie ontwerpt bij Mark: printers zelf, eigen ontwerpers, of AI met controle?
- Wat is de minimale opdrachtwaarde?
