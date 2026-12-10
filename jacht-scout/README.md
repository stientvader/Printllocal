# Jacht-scout

Zoekt op jachtplatformen in Nederland, Duitsland (NRW, Nedersaksen) en België naar
nieuwe kansen: meejagen, combinant/medejager gezocht, Begehungsschein, verpachting,
afschot- en faunabeheerverzoeken.

## Gebruik

```bash
cp profile.example.toml profile.toml   # invullen; staat in .gitignore
python3 scout.py                       # alle bronnen
python3 scout.py --bron kleinanzeigen  # een deel
python3 -m unittest discover -s tests  # tests tegen een lokale nepsite
```

Resultaat: `out/digest.md` (leesbaar) en `out/nieuwe_leads.json` (voor de
beoordeling en het opstellen van mails). `state/gezien.json` onthoudt wat al
gemeld is. De eerste run per bron is een nulmeting: wat er dan al staat telt
niet als nieuw.

Geen externe pakketten nodig (Python 3.11+). De scraper doet één verzoek per
bron per run, houdt zich aan `robots.txt` en meldt per bron of het gelukt is.

## Status van de bronnen

Geen van de adressen in `sources.toml` is live gecontroleerd (`bevestigd = false`).
Bij de eerste echte run laat de digest per bron zien of er advertenties herkend
zijn; bij `LEEG` of `FOUT` moet `url` of `link_patroon` van die bron worden
bijgesteld.

## Twee sporen

1. **Scraper** (deze map) voor sites zonder eigen meldingen: jagersverenigingen,
   staatsbossen (Wald und Holz NRW, Niedersächsische Landesforsten, Staatsbosbeheer,
   ANB), Deutsches Jagdportal, HVV-zoekertjes.
2. **E-mailmeldingen** voor de grote advertentiesites (Marktplaats, 2dehands,
   Kleinanzeigen): die weren scrapers vaak, maar bieden zelf "zoekopdracht
   opslaan" met mail bij nieuwe advertenties. Die mails kunnen samen met de
   digest worden beoordeeld.

Zoektermen voor opgeslagen zoekopdrachten:
`jachtgelegenheid`, `combinant`, `medejager`, `jachtveld`, `jachtrecht`,
`Begehungsschein`, `Jagdgelegenheit`, `Jagdbeteiligung`, `Mitpächter`.
