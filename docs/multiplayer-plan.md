# Plan: Peer-to-Peer-Multiplayer

Ziel: Bis zu 4 Spieler laufen gemeinsam durch dieselbe Welt. Das Spiel bleibt eine reine statische Seite
auf GitHub Pages. Es gibt keinen eigenen Server und kein Konto.

## Grundidee

- **Ein Gastgeber, bis zu 3 Gäste.** Der Gastgeber öffnet einen Raum und bekommt einen kurzen Code
  (z. B. `K7PM`) oder einen Link mit `?raum=K7PM`. Gäste geben den Code ein oder öffnen den Link.
- **Jeder steuert seinen eigenen Fuchs selbst.** Die Steuerung reagiert dadurch ohne Verzögerung. Die anderen
  bekommen die Position etwa 12-mal pro Sekunde und sehen eine weich geglättete Bewegung.
- **Der Gastgeber entscheidet über die Welt**. Könige, Dornenhecken und Tageszeit sind bereits gemeinsam.
  Wilde Tiere, Futter und Beeren sind noch lokal. Gäste zeigen nur an, was er schickt, und schicken Anfragen („Ich habe Tier 37 gebissen“).
- **Jeder behält seinen eigenen Speicherstand:** Level, XP, Familie, Glückspilze. Jeder Raum hat eine eigene Welt.
  EP, Futter und die Familie gehen mit nach Hause. Solo-Könige bleiben getrennt.
- **Technik:** [Trystero](https://github.com/dmotz/trystero) 0.26 (MIT) liegt gebündelt in `vendor/trystero.js`.
  Die Browser finden sich über öffentliche Nostr-Relays. Danach gehen alle Daten direkt und verschlüsselt
  von Browser zu Browser. Der Raum-Code ist zugleich das Passwort für den Verbindungsaufbau.
- **Kinderschutz:** kein Text-Chat. Übertragen werden Tiername, Art, Fellfarbe, Level, Bewegungs- und Kampfdaten sowie feste Emotes
  (👋 ❤️ 😄 🎉). Mitspielen kann nur, wer den Code kennt.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Spielerzahl | höchstens 4 (Gastgeber + 3 Gäste) |
| Fortschritt der Gäste | EP, Futter und Familienentwicklung bleiben bei der aktiven Familie |
| Dornenhecken | gemeinsamer Raumfortschritt ab der Sonnenwiese |
| Name über dem Kopf | der Tiername wird angezeigt |

## Phasen

### Phase 0: Vorbereitung ✅
- `src/net.js`: Raum öffnen/beitreten/verlassen, Nachrichten, Versionsprüfung. Trystero wird erst geladen,
  wenn jemand zusammen spielen will. Das Einzelspiel lädt nichts zusätzlich.
- `src/coop.js`: Sitzung mit Mitspielern, Senden der eigenen Position, Anzeige der anderen.

### Phase 1: „Wir sehen uns“ ✅
- Titelmenü: 🐾 **Zusammen spielen** mit „Raum öffnen“ und „Beitreten“. Im Pausenmenü: „Freunde einladen“
  bzw. „Raum verlassen“.
- Fremde Füchse mit Art, Fellfarbe, Laufanimation und Namensschild. Sie erscheinen auf Minikarte und Karte als Tier-Symbol in ihrer Fellfarbe, auf der Minikarte am Rand, wenn sie weiter weg sind.
- Emote-Knöpfe 👋 ❤️ 😄 🎉 (Tasten 1–4).
- Gemeinsame Tageszeit (der Gastgeber gibt sie vor).
- In dieser Phase hat noch jeder seine eigenen Tiere.

### Phase 2: „Eine gemeinsame Welt“
- Feste Nummern für Tiere, Futter und Beerenbüsche.
- Die Liste der Bedrohungen (`game.threats`) enthält auch fremde Füchse. Tiere denken in der Nähe *jedes* Spielers.
- Der Gastgeber berechnet die Tier-KI und schickt etwa 10-mal pro Sekunde die Tiere in der Nähe der Gäste.
  Gäste schalten ihre eigene Tier-KI ab.
- Zuschnappen und Sprungangriff der Gäste sind Anfragen an den Gastgeber, der das Ergebnis zurückmeldet.
- Futter und Beeren: wer zuerst kommt. Der Gastgeber entscheidet.
- Treffer durch grummelige Tiere an Gästen werden als Ereignis geschickt.

### Phase 3: „Könige gemeinsam besiegen“ ✅
- Der Gastgeber simuliert alle sieben Arenen, auch bei geöffnetem Menü und außerhalb der eigenen Sicht.
  Gäste schicken Angriffe und die Positionen ihrer kämpfenden Rudelmitglieder. Der Gastgeber prüft
  Reichweite und Abklingzeit und berechnet den Schaden aus Tierart, Level und Angriff.
- Aktive Spieler innerhalb von 24 Einheiten um die Arena bekommen bei einem Sieg einmalig EP und
  eigene Futterbündel. Alle im Raum bekommen den offenen Weg. Ein späterer Beitritt gewährt keine EP.
- Ein Familienwechsel ersetzt Spieler und Rudel. Die Raum-Könige und die Uhr bleiben bestehen.
  Eine laufende Nummer pro Spieler verhindert, dass verspätete Treffer die nächste Familie treffen.
- Der lokale Spielstand enthält keine Raum-Könige. EP, Futter, Partner, Junge und Familienaufgaben
  bleiben erhalten. Für neu geborene Junge ohne eigenes Solo-Nest wird eine zugängliche Höhle gewählt.
- Beim Verlassen des Raums oder wenn der Gastgeber geht, wird die eigene Einzelspielerwelt wiederhergestellt.

### Phase 4: Feinschliff
- Familien aller Mitspieler sichtbar ✅ Jeder meldet in `hi` seine Familie samt Zustand (fit, umgefallen, ruht).
  Nur dort als fit gemeldete Mitglieder zählen im Kampf. Laufwege rechnet jeder Client selbst,
  Positionen, Bisse und Lebenspunkte des Rudels werden nur im Kampf übertragen.
- Wiederverbinden, wenn das Handy kurz im Hintergrund war.
- Datenmenge und Rechenlast auf dem Handy begrenzen.

## Nachrichten

| Name | Richtung | Inhalt |
|---|---|---|
| `hi` | an alle | `{ v, rev, host, name, species, palette, level, avatar, family }` (`v` = Spielversion, `rev` = laufende Nummer), erneut bei jeder Änderung von Level oder Familie. `family` = `{ pack: [[Platz, Fellfarbe, Zustand]], babies: [Fellfarbe], den }` |
| `st` | an alle, ~12/s | `[x, y, z, heading, speed, flags, bites, avatar, pack]`, `pack` nur im Kampf: `[Platz, x, z, heading, bites, hp %]` |
| `bs` | Gastgeber → alle, ~12/s | Nummer und Zustände der sieben Könige inkl. Warnungen, `null` nach Sieg |
| `hit` | Gast → Gastgeber | Angriff mit Königsnummer, Rudelplatz und Angriffsart |
| `hurt` | Gastgeber → Gast | Schaden an Spieler oder Rudelmitglied |
| `win` | Gastgeber → Teilnehmer der Arena | Einmalige Belohnung und Position des Königs |
| `tm` | Gastgeber → alle, alle 2 s | Tageszeit |
| `em` | an alle | Emote-Nummer |
| `full` | Gastgeber → Neuer | Raum ist voll |

Spieler mit einer anderen Spielversion werden nicht angezeigt. Beide bekommen einen Hinweis, das Spiel neu zu laden.

## Testen

- Lokal: `python3 -m http.server 8000`, dann zwei Fenster öffnen, eines davon privat, sonst teilen
  sich beide den Speicherstand.
- Automatisch: `node tools/coop_test.mjs` öffnet zwei Browser, verbindet sie und prüft, dass der Fuchs aus
  Fenster A in Fenster B ankommt.
- `node tools/families_coop_test.mjs http://127.0.0.1:8000/` testet die Kampflogik und Spielstände
  über einen lokalen Ersatz für Trystero.
- Echt: nach jeder Phase zwei Handys im WLAN und über Mobilfunk.

## Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Manche Netze (vor allem Mobilfunk) lassen keine direkte Verbindung zu | klare Meldung, WLAN empfehlen; später ggf. ein TURN-Dienst |
| Öffentliche Relays fallen aus | Trystero nutzt mehrere Relays gleichzeitig |
| Schummeln | unter Freunden unwichtig |
| Schwaches Gastgeber-Handy | stärkeres Gerät als Gastgeber nehmen |
