# Printllocal – klanttypes

Drie soorten klanten, ingedeeld naar hoe het ontwerp ontstaat. Aannames zijn gemarkeerd met ⚠️.
De eerste twee komen uit de persona's van 3 december 2026; de derde is nieuw.

| | Sanne | Mark | Sem |
| --- | --- | --- | --- |
| Heeft een bestand? | Ja | Nee, een probleem of idee | Nee, maar maakt het zelf met AI |
| Wie maakt het ontwerp? | Bestond al | Een printer of ontwerper | Een taalmodel, gestuurd door Sem |
| Waar bestelt hij? | Op de site: model uploaden | Op de site: idee voorleggen | In zijn AI-assistent, via de Printllocal-koppeling |
| Grootste angst | Slordige kwaliteit, vaktaal | Het past niet | Het AI-ontwerp is niet printbaar of past niet |

## 1. "Sanne", heeft een bestand (hoofdklant)

- 25–45 jaar en digitaal handig. Ziet leuke prints op MakerWorld, Pinterest of TikTok, maar heeft geen
  printer en wil er geen kopen voor een paar dingen.
- **Wil:** het binnen 1–3 dagen, voor € 10–25 ⚠️, en vooraf weten wat ze krijgt.
- **Angst:** slordige kwaliteit en vaktaal.
- **In de app:** de route "model uploaden".

## 2. "Mark", heeft een probleem of idee, geen bestand

- 35–65 jaar. Heeft een kapot onderdeel in huis of een idee voor een cadeau, en weet niet wat een STL is.
- **Wil:** een foto en een paar maten sturen en horen of het kan en wat het kost.
- **Angst:** dat het niet past. Betaalt waarschijnlijk meer, omdat er tekenwerk in zit ⚠️.
- **In de app:** de ideeënbox ("idee voorleggen").

## 3. "Sem", maakt het zelf met AI en bestelt direct

- 20–45 jaar. Gebruikt elke dag ChatGPT of Claude. Kan niet tekenen in een CAD-programma, maar denkt:
  "dat laat ik de AI toch gewoon maken".
- Beschrijft in gewone taal wat hij nodig heeft: "een muurhouder voor mijn router, 12 cm breed, met twee
  schroefgaten". Het taalmodel maakt het ontwerp, laat een plaatje zien en past het aan als Sem dat vraagt
  ("2 mm dikker", "gat iets groter").
- Via de **Printllocal-koppeling (MCP)** ziet hij in hetzelfde gesprek of het printbaar is en wat het kost
  bij printers in de buurt, en zet hij de opdracht uit. Betalen doet hij zelf, via een link.
- **Wil:** van idee naar besteld in één gesprek, in een paar minuten. Makkelijk aanpassen, meteen een prijs.
- **Angst:**
  - dat het AI-ontwerp niet printbaar is of niet past, en hij betaalt voor een fout van de AI;
  - dat de AI iets bestelt of betaalt zonder dat hij dat wil.
- **Verschil met Mark:** Mark wil dat iemand anders het ontwerp maakt. Sem maakt het zelf, met AI, en wil
  geen tussenpersoon.
- **Verschil met Sanne:** Sanne heeft al een bestand. Bij Sem ontstaat het bestand in het gesprek.
- **In de app:** een nieuwe route, "via je AI-assistent". Na het betalen loopt het als elke bestelling.
- ⚠️ Hoe groot deze groep nu is, weten we niet. Het voordeel: de AI-assistent is het kanaal. Wie de
  koppeling eenmaal heeft, bestelt zonder onze site op te zoeken.

### Klantreis van Sem

| Stap | Wat Sem doet | Wat de AI doet | Wat Printllocal doet |
| --- | --- | --- | --- |
| 1. Koppelen | Voegt Printllocal eenmalig toe in Claude of ChatGPT en logt in | — | Koppelt de assistent aan Sems account |
| 2. Beschrijven | "Ik wil …", met een paar maten | Vraagt naar ontbrekende maten | — |
| 3. Ontwerpen | Kijkt mee | Schrijft een ontwerp als code (OpenSCAD) en stuurt het op | Maakt er een 3D-model van, controleert of het printbaar is en stuurt een plaatje, de maten en het gewicht terug |
| 4. Aanpassen | "Iets dikker", "gat groter" | Past de code aan en stuurt opnieuw | Controleert opnieuw |
| 5. Prijzen | Zegt waarvoor het is en waar hij woont | Vraagt prijzen op | Geeft printers in de buurt met prijs, levertijd en afstand |
| 6. Uitzetten | Kiest een printer en kleur | Zet de bestelling klaar | Maakt de bestelling aan (wacht op betaling) en geeft een betaallink |
| 7. Betalen | Opent de link, ziet nog één keer plaatje, maten en prijs, en betaalt | — | Vanaf hier een gewone bestelling |
| 8. Volgen | Vraagt "waar is mijn houder?" | Vraagt de status op | Geeft de status en de volgende stap |

### Wat de koppeling kan (MCP-tools)

| Tool | Wat het doet | Verandert het iets? |
| --- | --- | --- |
| `ontwerp_controleren` | Neemt OpenSCAD-code of een STL-, 3MF- of OBJ-bestand en geeft een model-id, een plaatje, de maten, het geschatte gewicht en waarschuwingen (te dun, past op geen printer, steun nodig) | Slaat alleen het model op |
| `printers_zoeken` | Printers bij een plaats, met materialen en ophalen of verzenden | Nee |
| `prijzen_opvragen` | Model-id plus keuzes (waarvoor, kwaliteit, aantal, levering) geeft de prijs per printer | Nee |
| `bestelling_klaarzetten` | Model-id, printer, kleur, levering en adres geeft een bestelling en een betaallink | Ja, maar betaalt niet |
| `bestelling_bekijken` | Status, verwachte datum en volgende stap van je eigen bestelling | Nee |

### Spelregels

- **De AI betaalt nooit.** Sem betaalt zelf via de link en ziet daar het plaatje, de maten en de prijs.
- **De printer weet dat het een AI-ontwerp is.** De bestelling krijgt dat label. De printer bekijkt het
  model en mag weigeren of "meer werk dan geschat" melden, net als bij andere bestellingen.
- **Ontwerpfout of printfout.** Klopt het ontwerp niet (verkeerde maat, te dun), dan is dat voor rekening
  van de klant. Is het slecht geprint, dan is het voor de printer. De geschillenregeling bestaat al.
- **Passende onderdelen eerst één keer.** Bij iets dat ergens in of om moet passen, adviseren we eerst één
  exemplaar.
- **Rechten en inhoud.** Sem verklaart dat hij het zelf (met AI) heeft ontworpen. Het inhoudsbeleid geldt
  ook hier: geen wapenonderdelen en dergelijke.
- **Alleen je eigen account.** De koppeling logt in als Sem en kan alleen bij zijn eigen bestellingen.
- **Limieten.** Een maximum aantal modellen per uur, zodat een AI in een lus geen honderden modellen maakt.

### Wat er technisch nodig is

- **Een MCP-server in de bestaande app** (bijvoorbeeld op `/mcp`), met inloggen via OAuth, zodat Claude
  en ChatGPT hem als koppeling kunnen toevoegen.
- **OpenSCAD op de server** om ontwerpcode om te zetten naar een 3D-model en een plaatje. Dat is code van
  buiten, dus het draait afgeschermd: met een tijdslimiet en zonder netwerk.
- **3MF ondersteunen.** Nu accepteert de upload alleen STL en OBJ.
- **Hergebruiken:** de modelcontrole (`shared/mesh.js`), de prijsberekening (`shared/estimate.js` en
  `src/services/quotes.js`), de bestelling en de betaallink bestaan al.

### Open vragen

1. Eerst Claude, ChatGPT of allebei?
2. Alleen ontwerpen als code (handig voor houders, doosjes, onderdelen), of ook bestanden uit
   tekst-naar-3D-tools (figuurtjes, organische vormen)?
3. Controleert Printllocal een AI-ontwerp vóór de betaling, of alleen de printer daarna?
4. Dezelfde prijs als een gewone bestelling, of een kleine toeslag voor de controle?
