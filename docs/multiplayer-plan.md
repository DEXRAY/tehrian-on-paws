# Plan: Peer-to-Peer-Multiplayer

Ziel: Bis zu 4 Spieler laufen gemeinsam durch dieselbe Welt. Das Spiel bleibt eine reine statische Seite
auf GitHub Pages. Es gibt keinen eigenen Server und kein Konto.

## Grundidee

- **Ein Gastgeber, bis zu 3 Gäste.** Der Gastgeber öffnet einen Raum und bekommt einen kurzen Code
  (z. B. `K7PM`) oder einen Link mit `?raum=K7PM`. Gäste geben den Code ein oder öffnen den Link.
- **Jeder steuert seinen eigenen Fuchs selbst.** Die Steuerung reagiert dadurch ohne Verzögerung. Die anderen
  bekommen die Position etwa 12-mal pro Sekunde und sehen eine weich geglättete Bewegung.
- **Der Gastgeber entscheidet über die Welt** (ab Phase 2): wilde Tiere, Könige, Futter, Beeren, Tageszeit,
  Dornenhecken. Gäste zeigen nur an, was er schickt, und schicken Anfragen („Ich habe Tier 37 gebissen“).
- **Jeder behält seinen eigenen Speicherstand:** Level, XP, Familie, Glückspilze. Ein Gast „besucht“ die Welt
  des Gastgebers und nimmt seine Erfahrung mit nach Hause.
- **Technik:** [Trystero](https://github.com/dmotz/trystero) 0.26 (MIT) liegt gebündelt in `vendor/trystero.js`.
  Die Browser finden sich über öffentliche Nostr-Relays. Danach gehen alle Daten direkt und verschlüsselt
  von Browser zu Browser. Der Raum-Code ist zugleich das Passwort für den Verbindungsaufbau.
- **Kinderschutz:** kein Text-Chat. Übertragen werden nur Tiername, Art, Fellfarbe, Level und feste Emotes
  (👋 ❤️ 😄 🎉). Mitspielen kann nur, wer den Code kennt.

## Entscheidungen

| Frage | Entscheidung |
|---|---|
| Spielerzahl | höchstens 4 (Gastgeber + 3 Gäste) |
| Fortschritt der Gäste | XP, Futter und König-Belohnungen gehen in den eigenen Speicherstand, die Familie bleibt zu Hause |
| Dornenhecken | im gemeinsamen Spiel gilt der Fortschritt des Gastgebers (ab Phase 3) |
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

### Phase 3: „Könige gemeinsam besiegen“
- Position, Zustand, Lebensleiste und angekündigte Angriffe der Könige werden übertragen.
- Jeder Mitspieler, der beim Sieg dabei war, bekommt die Belohnung in seinen Speicherstand.
- Dornenhecken folgen dem Fortschritt des Gastgebers.

### Phase 4: Feinschliff
- Rudel der Gäste (Partner und Junge) sichtbar.
- Wiederverbinden, wenn das Handy kurz im Hintergrund war.
- Der Gastgeber geht: Hinweis, Fortschritt sichern, zurück in die eigene Welt.
- Datenmenge und Rechenlast auf dem Handy begrenzen.

## Nachrichten (Phase 1)

| Name | Richtung | Inhalt |
|---|---|---|
| `hi` | an neue Mitspieler | `{ v, host, name, species, palette, level }` (`v` = Spielversion) |
| `st` | an alle, ~12/s | `[x, y, z, heading, speed, flags, hp]` |
| `tm` | Gastgeber → alle, alle 2 s | Tageszeit |
| `em` | an alle | Emote-Nummer |
| `full` | Gastgeber → Neuer | Raum ist voll |

Spieler mit einer anderen Spielversion werden nicht angezeigt. Beide bekommen einen Hinweis, das Spiel neu zu laden.

## Testen

- Lokal: `python3 -m http.server 8000`, dann zwei Fenster öffnen, eines davon privat, sonst teilen
  sich beide den Speicherstand.
- Automatisch: `node tools/coop_test.mjs` öffnet zwei Browser, verbindet sie und prüft, dass der Fuchs aus
  Fenster A in Fenster B ankommt.
- Echt: nach jeder Phase zwei Handys im WLAN und über Mobilfunk.

## Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Manche Netze (vor allem Mobilfunk) lassen keine direkte Verbindung zu | klare Meldung, WLAN empfehlen; später ggf. ein TURN-Dienst |
| Öffentliche Relays fallen aus | Trystero nutzt mehrere Relays gleichzeitig |
| Schummeln | unter Freunden unwichtig |
| Schwaches Gastgeber-Handy | stärkeres Gerät als Gastgeber nehmen |
