# Printllocal

Marktplaats waar particulieren hun 3D-printer aanbieden en klanten een model laten printen.
Een klant uploadt een STL- of OBJ-bestand, ziet direct een prijs per aanbieder, kiest er een en betaalt.
Klant en aanbieder kunnen berichten sturen en na afloop beoordeelt de klant de aanbieder.

Dit is een eerste werkende versie. **Betalingen zijn gesimuleerd**: er gaat geen echt geld om.

## Starten

Nodig: Node.js 22.13 of nieuwer.

```bash
npm install
```

```bash
npm start
```

Open daarna <http://localhost:3000>. Bij de eerste start wordt voorbeelddata aangemaakt
(zeven aanbieders, bestellingen in elke fase, beoordelingen). Op de inlogpagina staan twee demo-accounts:

| Rol | E-mail | Wachtwoord |
| --- | --- | --- |
| Klant (Mila) | `klant@demo.nl` | `demo1234` |
| Aanbieder (Sanne) | `aanbieder@demo.nl` | `demo1234` |

Opnieuw beginnen: stop de server en verwijder de map `data/`.

```bash
npm test
```

draait de tests: het inlezen en meten van modellen, de prijsformule, en de hele keten via HTTP
(profiel aanmaken → uploaden → bestellen → betalen → printen → ontvangen → beoordelen), inclusief
controles dat buitenstaanders niet bij andermans bestellingen, bestanden of gesprekken kunnen.

## Wat erin zit

- **Aanbieders**: profiel met printers (techniek en bouwvolume), materialen (prijs per kg, kleuren),
  uurtarief, starttarief, levertijd, ophalen/verzenden en een aan/uit-schakelaar voor beschikbaarheid.
  Een nieuwe aanbieder staat pas in de lijst als er een printer, een materiaal en bevestigde tarieven
  zijn en hij zichzelf aanzet; een checklist en een rekenvoorbeeld helpen daarbij.
- **Klanten**: upload met 3D-voorbeeld. De klant hoeft niets van 3D-printen te weten: hij kiest waar het
  voor is ("voor buiten", "moet tegen een stootje kunnen") en krijgt een materiaaladvies in gewone taal.
  Wie het wel weet, kiest zelf materiaal, kwaliteit, stevigheid en schaal. De klant kiest ophalen of
  verzenden en ziet per aanbieder de prijs inclusief die keuze, standaard gesorteerd op afstand.
  Wie nog geen 3D-bestand heeft, krijgt op de uploadpagina een paar aanwijzingen.
- **Aanvragen en offertes**: wie geen bestand heeft of eerst wil overleggen, beschrijft wat hij nodig
  heeft. Eén tekstveld is genoeg; foto's, een belangrijke maat, belasting, afwerking, datum en budget
  zijn optioneel. Aanbieders sturen een offerte met prijs, levertijd en toelichting; de klant kiest en
  betaalt, en daarna loopt het als elke bestelling.
- **Geschillen**: komen klant en aanbieder er niet uit, dan doen ze los van elkaar hun verhaal (binnen
  48 uur, pas zichtbaar als beide er zijn) en beslist een beheerder van Printllocal op `/beheer`:
  opnieuw printen, (deels) geld terug of klacht afwijzen. Een deel terug gaat van de printprijs af en
  de commissie geldt dan alleen over wat de aanbieder overhoudt; het verzendlabel is al gebruikt.
  Bij een geschil ziet de beheerder ook de bestelling, de foto's en het gesprek. Beheerders staan in
  `ADMIN_EMAILS` (of `users.is_admin`); in de demo is dat `beheer@demo.nl`.
- **Zelflerend prijsmodel**: de schatting rekent steunmateriaal onder overhangen mee en corrigeert zich
  met de slicerwaarden die aanbieders bij het accepteren doorgeven (`src/services/calibration.js`).
  De factoren staan op de beheerpagina.
- **Verzenden**: zoals bij Vinted kies je een pakketmaat (klein € 5,95, middel € 9,95, groot € 14,95).
  Met een 3D-bestand stelt de app de kleinste maat voor die past; bij een idee geeft de klant de grootte
  aan en bevestigt de aanbieder die. Printllocal regelt het label. Zie `docs/onderzoek-verzenden.md`.
- **Opleveren en afhandelen**: de aanbieder levert op met een foto van de print, en bij verzenden met
  een track & trace-code. De klant bevestigt de ontvangst of meldt een probleem; dan gaat de bestelling
  terug naar de aanbieder en blijft de betaling vaststaan. Zonder reactie wordt de aanbieder betaald:
  bij ophalen 48 uur na de overhandiging, bij verzenden 5 dagen na verzending.
- **Rechten**: bij bestellen verklaart de klant dat hij het model mag laten printen (veel modellen op
  MakerWorld, Printables en Thingiverse zijn alleen voor niet-commercieel gebruik).
- **Materiaalvoorstel**: de aanbieder ziet waar de print voor is en kan vóór het accepteren een ander
  materiaal voorstellen, met uitleg en de nieuwe prijs. Er verandert pas iets als de klant akkoord is;
  een verschil wordt bijbetaald of teruggestort.
- **Bestellen**: afrekenen, (demo)betaling, statusverloop met acties voor beide kanten, download van het
  bestand voor de aanbieder.
- **Berichten**: één gesprek per klant en aanbieder; statuswijzigingen verschijnen er automatisch in.
- **Beoordelingen**: 1 tot 5 sterren met toelichting, alleen na een afgeronde bestelling.

## Huisstijl (versie 2)

"Laag voor laag, bij jou om de hoek." Het terugkerende motief is de laag van een 3D-print.

- **Kleuren**: dennengroen `#0F3F36`, tompouce-roze `#FF9BB8`, botergeel `#FFD25E`, crème `#FFF7EA` en wit.
  Ze staan als variabelen bovenaan `public/css/app.css`.
- **Lagen**: kaarten rusten op twee gestapelde strepen (roze en geel), knoppen op een donkere laag die
  indrukt als je erop tikt. De voortgang van een bestelling groeit als een print van onder naar boven,
  en het 3D-voorbeeld toont het model in roze met zichtbare printlagen op een bouwplaat met stippen.
- **Beeldmerk**: een locatiepin die uit geprinte lagen is opgebouwd; in het woordmerk krijgt de dubbele l
  dezelfde twee lagen als onderstreping.
- **Letters**: Bricolage Grotesque voor koppen en Figtree voor lopende tekst, allebei open source
  (SIL OFL, zie `public/fonts/OFL.txt`) en vanaf de eigen server geladen.
- **Illustraties**: met Dreamina (Seedream 5.5) gegenereerde beelden in `public/img/dreamina/`. Zolang die
  map ontbreekt, gebruikt de app de getekende SVG's in `public/img/` in dezelfde kleuren.
- **Ontwerpen**: de interface-ontwerpen uit Dreamina staan in `docs/ontwerp/`. Daaruit komen onder
  meer de stappen als ronde tegels op de homepage en de compacte offertekaarten.

## Hoe de prijs tot stand komt

1. Het model wordt gemeten: volume, oppervlak en afmetingen (`shared/mesh.js`).
2. Daaruit volgt een schatting van gewicht en printtijd (`shared/estimate.js`): wanden plus vulling
   maal de dichtheid van het materiaal, en het materiaalvolume gedeeld door een gemiddelde printsnelheid.
3. Per aanbieder: `gewicht × prijs per kg + printtijd × uurtarief + starttarief`. Alleen aanbieders
   die het materiaal hebben én een printer waar het model in past, worden getoond.

De doelen en het materiaal dat erbij hoort staan in `PURPOSES` in `shared/estimate.js`.

Het platform houdt 10% commissie in op de printprijs (`platformFeePct` in `src/config.js`).

De browser meet het model zelf, zodat de prijs er al staat terwijl het bestand nog uploadt.
Bij het bestellen rekent de server alles opnieuw uit op basis van zijn eigen meting; een prijs uit de
browser wordt nooit vertrouwd.

## Keuzes

- **Eén Node-server met server-gerenderde pagina's** (Express, geen frontend-framework, geen buildstap).
  Weinig bewegende delen, snel op een telefoon, en `npm install && npm start` is genoeg.
- **SQLite via de ingebouwde `node:sqlite`**. Eén bestand in `data/`, geen databaseserver. Express is
  daardoor de enige afhankelijkheid. De module geldt in Node 22 nog als experimenteel; alle
  databasecode zit in `src/db.js`, dus overstappen op Postgres of `better-sqlite3` raakt één bestand.
- **Mobiel eerst**: één kolom, tabbalk onderaan, grote aanraakvlakken, invoervelden van 16 px (geen
  inzoomen op iOS). Op brede schermen verschijnt een menu bovenaan.
- **Betalen via een naad** (`src/services/payments.js`): de rest van de app kent alleen "betaling
  aanmaken / bevestigen / terugstorten". Het geld staat in het model vast tot de klant de ontvangst
  bevestigt en gaat dan naar de aanbieder.
- **Berichten met polling** (elke 4 seconden) in plaats van websockets: eenvoudiger en ruim voldoende.
- **Afstand via een vaste lijst van plaatsen** (`src/cities.js`) in plaats van een externe geocoder.

## Wat nog niet af is

Dit hoort bij een eerste versie, maar moet geregeld zijn vóór echte gebruikers:

- **Echte betalingen.** Zie `docs/onderzoek-betalen.md` voor de opties (verkopersmodel in fase 0, daarna OPP of Stripe Connect). Gebruik voor een marktplaats Mollie Connect of Stripe Connect: die houden het
  geld vast en betalen de aanbieder uit. Geld van klanten op een eigen rekening ontvangen en zelf
  doorbetalen valt doorgaans onder de vergunningplicht voor betaaldiensten; laat dat toetsen voordat je
  live gaat. Aanbieders moeten zich bij zo'n betaalprovider ook identificeren.
- **De schatting is niet gekalibreerd.** De constanten in `shared/estimate.js` zijn vuistregels en nog
  niet vergeleken met echte slicer-uitvoer. Het model wordt ook niet gecontroleerd op waterdichtheid.
- **Geen e-mail**: geen bevestigingen, geen "wachtwoord vergeten", geen verificatie van e-mailadressen.
- **Meldingen alleen in de app**: een nieuwe bestelling, offerte of bericht geeft een teller in het
  menu, maar nog geen e-mail of pushbericht.
- **Uploads worden niet opgeruimd**; bestanden zonder bestelling blijven staan.
- **Juridisch**: algemene voorwaarden, privacyverklaring en btw zijn niet uitgewerkt.

## Indeling

```
server.js              start de server (en de voorbeelddata in demo-modus)
shared/                code die in de browser én op de server draait
  mesh.js              STL/OBJ inlezen en meten
  estimate.js          gewicht, printtijd, prijsformule, materialen
src/
  app.js               Express-app, beveiligingsheaders, foutafhandeling
  db.js                databaseschema en hulpfuncties
  routes/              pagina's en API per onderdeel
  services/            regels: offertes, bestellingen, betalingen, berichten, accounts
  views.js, html.js    layout en templating (alles wordt standaard ge-escapet)
  seed.js              voorbeelddata
public/                css en browser-JavaScript
test/                  tests
```

## Instellingen

| Variabele | Betekenis |
| --- | --- |
| `PORT` | Poort (standaard 3000) |
| `DATA_DIR` | Map voor database en uploads (standaard `data/`); moet bij hosting op een blijvende schijf staan |
| `DEMO=0` | Geen voorbeelddata en geen demo-accounts op de inlogpagina |
| `NODE_ENV=production` | Sessiecookie alleen via https |
| `TRUST_PROXY=1` | Zetten als de app achter een reverse proxy draait |
