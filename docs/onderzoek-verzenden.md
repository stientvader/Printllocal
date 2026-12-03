# Onderzoek: verzenden binnen Nederland

*Bureauonderzoek van 3 december 2026, gedaan door een AI-onderzoeksassistent. De prijspagina's van PostNL, MyParcel en Sendcloud konden niet direct worden geopend; de bedragen komen uit zoekresultaten met tekst uit die pagina's en pdf's. Bedragen gemarkeerd als **niet geverifieerd** moeten nog worden nagekeken. PostNL meldt nieuwe prijzen per 1 januari 2027; die zijn hier nog niet verwerkt.*

## Formaten

| Formaat | Max. afmeting | Max. gewicht |
|---|---|---|
| PostNL brievenbuspakje | 38 × 26,5 × 3,2 cm | 2 kg |
| PostNL klein pakket | 34 × 28 × 15 cm | 3 kg |
| PostNL pakket | 100 × 50 × 50 cm | 10 kg |
| DHL brievenbuspakje | 38 × 26,5 × 3,2 cm | 2 kg (zakelijk en via platforms 1 kg) |
| DHL pakket (consument) | 80 × 50 × 35 cm | 20 kg |

## Prijzen

Retail is inclusief btw, platformprijzen zijn exclusief btw.

| Formaat | Retail | Sendcloud (gratis plan) | MyParcel (geen abonnement) |
|---|---|---|---|
| PostNL brievenbuspakje | € 4,55 online, € 5,85 balie | € 4,35 | € 3,74 (48 uur), € 4,55 (24 uur) |
| PostNL pakket ≤ 10 kg | € 6,95 naar PostNL-punt, € 7,45 naar huis | € 7,20 | € 6,90 (niet geverifieerd) |
| DHL pakket | € 6,05 naar ServicePoint, € 6,55 naar huis | € 6,12 | niet geverifieerd |

- Piektoeslag (15 november tot 31 december): € 0,32 per pakket, € 0,18 per brievenbuspakje.
- Sendcloud en MyParcel: gratis account, betalen per label, API beschikbaar. Of de API in het gratis plan van Sendcloud zit: niet geverifieerd.
- Bij lage aantallen is een los pakket via een platform niet goedkoper dan retail. Het voordeel is de API: labels en track & trace automatisch.

## Verpakking

- **Brievenbuspakje:** de print past als hij (gesorteerd L ≥ B ≥ H) binnen **330 × 230 × 20 mm** blijft. Tel 50 g op voor het doosje.
- **Pakket:** reken 50 mm per maat extra voor doos en vulmateriaal, en 150 tot 300 g.

## Track & trace

Sendcloud (webhook `parcel_status_changed`) en MyParcel (webhook `shipment_status_change`) melden ook "bezorgd". Of een brievenbuspakje altijd een bezorgscan krijgt, is niet geverifieerd; houd daarom een vaste termijn na verzending aan als terugval.

## Wat in de app zit

Zoals bij Vinted: je kiest een pakketmaat, elke maat heeft een vaste prijs. Printllocal koopt het label.

| Maat | Past in (na verpakking) | Klantprijs | Waarop gebaseerd |
|---|---|---|---|
| Klein | brievenbus: 330 × 230 × 20 mm, tot 1 kg | **€ 5,95** | brievenbuspakje € 3,74 tot € 4,35 + piektoeslag + verpakking, incl. btw |
| Middel | schoenendoos: 400 × 300 × 200 mm, tot 5 kg | **€ 9,95** | pakket € 6,12 tot € 7,20 + piektoeslag + verpakking, incl. btw |
| Groot | verhuisdoos: 950 × 450 × 450 mm, tot 20 kg | **€ 14,95** | aanname: pakket boven 10 kg of groot formaat is duurder; nog niet onderzocht |

- **Met een 3D-bestand** stelt de app de kleinste maat voor waar de print in past. Kleiner kiezen kan niet, groter wel.
- **Bij een idee zonder bestand** geeft de klant de grootte ongeveer aan; de aanbieder bevestigt de maat in zijn offerte. Verzenden komt bovenop de offerte.
- **Te groot voor "groot"**: alleen ophalen.
- De aanbieder krijgt de printprijs min commissie; het verzendgeld is voor het label.

De maten en prijzen staan in `shared/estimate.js` (`PACKAGES`). Laat de btw op verzendkosten bevestigen door de boekhouder.

## Bronnen

- PostNL tarievenboekje 12 juli 2026: https://www.postnl.nl/api/assets/blt43aa441bfc1e29f2/blt5e65605bca8690e0/tarievenboekje-12-juli-2026.pdf
- PostNL afmetingen en gewicht: https://www.postnl.nl/klantenservice/verzendopties/afmetingen-gewicht/
- DHL eCommerce consumententarieven: https://www.dhlecommerce.nl/nl/consument/support/verzenden/tarieven
- MyParcel tarieven 2026: https://www.myparcel.nl/app/uploads/myparcel-tarieven-2026-nl.pdf
- MyParcel webhooks: https://developer.myparcel.nl/api-reference/10.webhooks.html
- Sendcloud pricing: https://www.sendcloud.com/pricing/
- Sendcloud PostNL-voorwaarden: https://support.sendcloud.com/hc/en-us/articles/360025883671-PostNL-shipping-conditions-Netherlands
- Sendcloud piekseizoen 2026: https://support.sendcloud.com/hc/en-us/articles/39178783087377-Peak-season-2026
- Sendcloud webhook: https://sendcloud.dev/api/v2/webhooks/parcel-status-changed
