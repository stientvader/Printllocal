# Onderzoek: betalen en uitbetalen in de startfase

*Bureauonderzoek van 3 december 2026, gedaan door een AI-onderzoeksassistent. De sites van DNB, Stripe en Mollie konden niet direct worden geopend; hun inhoud is gelezen via zoekresultaten met citaten uit de officiële pagina's. Alles gemarkeerd als **niet geverifieerd** moet nog worden nagekeken. Dit is geen juridisch of fiscaal advies: laat de conclusies toetsen door een belastingadviseur en een jurist.*

## Kort antwoord

- **Klantgeld zelf vasthouden en later doorbetalen mag niet zonder vergunning.** Dat is een betaaldienst (art. 2:3a Wft). De uitzondering voor handelsagenten werkt bijna nooit voor een marktplaats.
- **Een kwitantie lost dat niet op.** Een kwitantie gaat over het papier tussen printer en klant, niet over wie het geld vasthoudt.
- **Wat wel kan:**
  - **Fase 0:** Printllocal is zelf de verkoper en koopt het printwerk in bij printers, die een kwitantie geven. Of de klant betaalt de printer direct.
  - **Daarna:** een betaalprovider met vergunning die het geld vasthoudt. **OPP** of **Stripe Connect** passen het best. **Mollie** werkt niet met particuliere verkopers.

## 1. Klantgeld vasthouden

- DNB: een handelsplatform dat zelf betaaldiensten verleent, heeft een vergunning nodig, of moet werken met een betaalprovider die er een heeft.
- De handelsagent-uitzondering (PSD2 art. 3(b)) geldt alleen als het platform voor **één partij** optreedt en echt mag onderhandelen. Een platform dat voor koper én verkoper werkt, valt erbuiten (PSD2, overweging 11).
- De nieuwe EU-regels (PSR/PSD3, politiek akkoord november 2025) maken dit nog strenger. Datum van formele aanneming: niet geverifieerd.
- Handhaving: last onder dwangsom of boete. Voorbeelden: Betaal Garant Nederland (dwangsom, maximum € 50.000 betaald) en een boete van € 250.000 die de rechtbank Rotterdam in 2015 in stand hield.

**Conclusie:** gebruik niet de eigen bankrekening als tussenrekening voor geld van printers.

## 2. Betaalproviders

| | OPP (NL) | Stripe Connect | Mollie Connect | Mangopay | Adyen |
|---|---|---|---|---|---|
| Particulier zonder KvK | Ja | Ja, sinds mei 2026, alleen accounts zonder Stripe-dashboard | Nee (Marketplaces: alleen rechtspersonen) | Ja | Ja (Marketplaces) |
| Geld vasthouden | Ja, 1 tot 365 dagen | Ja; maximale termijn niet geverifieerd | Ja, tot 90 dagen | Ja | Ja |
| iDEAL | vanaf € 0,25 | € 0,29 | € 0,32 | niet openbaar | niet geverifieerd |
| Platform- en uitbetaalkosten | uitbetalen en onboarding gratis (Standard) | € 2 per actieve verkoper per maand + 0,25% + € 0,10 per uitbetaling | niet openbaar | niet openbaar | niet openbaar |
| Geschikt voor een kleine start | **Goed** | **Goed** | Ongeschikt | Matig | Slecht |

Uitbetaaltermijnen naar de bank zijn per provider niet geverifieerd: vraag ze schriftelijk op.

## 3. Kwitantiemodel en belastingen

- **Kwitantie:** betaalbewijs van een particulier zonder KvK of btw-nummer (omschrijving, bedrag, datum, namen, adressen, handtekening). Aan consumenten hoeft voor de btw sowieso geen factuur.
- Het verschil zit in **wie de verkoper is**:
  - **Printllocal verkoopt zelf** en koopt het printwerk in bij de printer (kwitantie). Dan is het eigen omzet: geen betaaldienst. Nadelen: btw over het hele bedrag, en Printllocal is aansprakelijk tegenover de klant.
  - **Printllocal bemiddelt in naam van de printer.** Dan is het geld van de printer en moet het via een betaalprovider met vergunning.
- **Is de printer ondernemer?**
  - Btw: wie zelfstandig en regelmatig tegen betaling levert, kan btw-ondernemer zijn, ook als hij het een hobby noemt (Kamerantwoorden februari 2024). Een paar betaalde opdrachten per maand is waarschijnlijk btw-ondernemerschap (inschatting).
  - Inkomstenbelasting: hobby (niet belast), resultaat uit overige werkzaamheden of winst uit onderneming (beide box 1). Voor de meeste printers waarschijnlijk resultaat uit overige werkzaamheden.
  - KvK: verplicht bij zelfstandig, regelmatig werk met winstoogmerk voor meerdere klanten.
  - KOR: tot € 20.000 omzet per jaar geen btw rekenen; wel aanmelden, minstens 4 weken vooraf. Grens voor 2027 niet officieel bevestigd.
- **Btw van Printllocal:**
  - Als bemiddelaar in naam van de printer: 21% btw alleen over de eigen vergoedingen (commissie en servicekosten). Bij € 20 met 12% commissie en € 1,50 servicekosten: € 0,68 btw als de bedragen inclusief btw zijn.
  - Als commissionair (in eigen naam, voor rekening van de printer): btw over de hele € 20, zo'n € 3,47. **Vermijden.**

## 4. DAC7

- Eerste rapportage over 2027, uiterlijk 31 januari 2028. Eerst registreren als platformexploitant.
- Per particuliere verkoper: naam, woonadres, BSN, geboortedatum, IBAN, btw-nummer (als dat er is), en per kwartaal de vergoeding, het aantal transacties en de ingehouden commissie.
- De drempel "minder dan 30 verkopen en maximaal € 2.000" geldt alleen voor **goederen**. Voor persoonlijke diensten geldt geen drempel. Of 3D-printen op maat goederen of een dienst is, is niet duidelijk: verzamel de gegevens van alle printers.
- Als Printllocal zelf verkoopt, vallen printers waarschijnlijk niet onder DAC7 (niet geverifieerd); mogelijk geldt dan de opgaaf uitbetalingen aan derden.

## 5. Advies

**Fase 0 (20 tot 30 opdrachten): Printllocal is zelf de verkoper.**
- De klant betaalt Printllocal via een gewoon Mollie- of Stripe-account. Printllocal betaalt de printer na de bevestiging van de klant of na de termijn; de printer geeft een kwitantie.
- Zelfde klantervaring als escrow, juridisch zuiver. Btw over het hele bedrag, bij zo'n kleine omzet weinig (of nul met de KOR).
- Voorwaarden waarin Printllocal duidelijk de verkoper is.

**Platformversie (vanaf maand 3 tot 6): Printllocal bemiddelt via een betaalprovider.**
- OPP of Stripe Connect. In de voorwaarden: bemiddeling in naam en voor rekening van de printer, niet als commissionair.

**Volgorde:**
1. Rechtsvorm kiezen, KvK-inschrijving, zakelijke rekening.
2. Belastingadviseur: verkoper- of bemiddelaarsmodel, KOR voor Printllocal, btw over commissie en servicekosten.
3. Fase 0 regelen: voorwaarden, kwitantie-sjabloon, inkoopadministratie, infoblad voor printers over btw, KOR, inkomstenbelasting en KvK.
4. Offertes en sandbox bij OPP en Stripe; schriftelijk laten bevestigen: particulieren zonder KvK, escrowtermijn, uitbetaaltermijn, kosten, minimum.
5. Onboarding die DAC7-gegevens (BSN, geboortedatum, IBAN) verzamelt; registratie als platformexploitant.
6. Voorwaarden voor de platformversie laten toetsen door een jurist.

## Bronnen (geraadpleegd 3-12-2026)

- DNB, elektronische handelsplatformen en PSD2: https://www.dnb.nl/voor-de-sector/open-boek-toezicht/wet-regelgeving/psd2/elektronische-handelsplatformen-e-commerce-platforms-psd2
- DNB, diensten waarvoor geen vergunning nodig is: https://www.dnb.nl/voor-de-sector/open-boek-toezicht-sectoren/betaalinstellingen/vergunningaanvraag-betaaldiensten-overzichtspagina/diensten-waarvoor-geen-vergunning-nodig-is
- DNB, last onder dwangsom Betaal Garant Nederland: https://www.dnb.nl/algemeen-nieuws/handhavingsmaatregel-2022/dnb-heeft-eind-2020-een-last-onder-dwangsom-opgelegd-aan-betaal-garant-nederland/
- Rechtbank Rotterdam, ECLI:NL:RBROT:2015:4231
- PSD2, richtlijn (EU) 2015/2366, overweging 11 en art. 3(b)
- Taylor Wessing over PSR/PSD3 (november 2025): https://www.taylorwessing.com/en/insights-and-events/insights/2025/11/eu-lawmakers-strike-a-deal-on-payments-reforms
- Mollie Connect: https://docs.mollie.com/docs/connect-onboard-merchants en https://www.mollie.com/pricing
- Stripe Connect: https://stripe.com/en-nl/connect/pricing en https://docs.stripe.com/connect/upcoming-requirements-updates
- OPP: https://onlinepaymentplatform.com/pricing en https://docs.onlinepaymentplatform.com/
- Mangopay: https://docs.mangopay.com/guides/users/verification/requirements
- Adyen: https://docs.adyen.com/marketplaces/onboard-users
- Belastingdienst, KOR: https://belastingdienst.nl/wps/wcm/connect/nl/btw/content/kor-voorwaarden
- Kamerantwoorden over hobby en btw (februari 2024): https://zoek.officielebekendmakingen.nl/ah-tk-20232024-994.pdf
- KvK, wanneer inschrijven: https://kvk.nl/starten/moet-ik-mijn-bedrijf-inschrijven-bij-kvk/
- Belastingdienst, DAC7: https://www.belastingdienst.nl/wps/wcm/connect/nl/ondernemers/content/informatie-voor-platformexploitanten-dac7
