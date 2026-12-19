<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Die Wörter, die dir begegnen — und was sie hier bedeuten

Diese Datei ist für **dich, die Person, die die App baut**. Du musst sie nicht
vorab lesen: Sie ist da, damit ein Wort, das dir im Gespräch begegnet, eine
klare Bedeutung hat, die du nachschlagen kannst. Der Agent erklärt dir ein
solches Wort ohnehin im selben Satz, in deiner Sprache.

Sie ist die deutsche Fassung von [`glossary.md`](glossary.md). Weichen beide
voneinander ab, gilt die englische — sie ist die, nach der der Agent arbeitet.

Jeder Eintrag beantwortet, wo es darauf ankommt, drei Dinge: was es ist, ob es
nur deinen Rechner oder die Außenwelt betrifft, und ob es sich rückgängig machen
lässt.

## Die Werkzeuge

- **Terminal (Kommandozeile)** — ein Fenster, in dem Programme gestartet werden,
  indem man ihren Namen tippt statt ein Symbol anzuklicken. Dein KI-Programm
  läuft in einem. Du tippst dort fast nie selbst: Der Agent führt die Befehle
  aus und sagt dir, was zurückkam. Bittet er dich doch einmal, etwas zu tippen,
  sagt er warum, und die Ausgabe landet im Gespräch.
- **Coding-Agent / KI-Programm** — Claude Code, Codex, Antigravity oder
  OpenCode: das Programm, mit dem du sprichst. Es kann die Dateien dieses
  Projekts lesen und ändern und Befehle auf deinem Rechner ausführen. Es sieht
  deinen Bildschirm nicht und weiß nicht, was du außerhalb des Gesprächs getan
  hast.
- **Skill** — eine schriftliche Anleitung für einen Abschnitt des Projekts (die
  App bauen, Digistore24 anschließen, live gehen). Der Agent liest sie, wenn der
  Abschnitt beginnt. `node run.mjs journey` sagt, in welchem du gerade bist.
- **Node.js und npm** — das Programm, auf dem die App läuft, und das Werkzeug,
  das ihre Bausteine holt. Einmal installiert, nur auf deinem Rechner.
- **Docker** — eine Möglichkeit, die Datenbank in einer abgeschlossenen Box auf
  deinem Rechner laufen zu lassen. Optional: Ohne Docker kommt die Datenbank aus
  einem Paket, sonst ändert sich nichts.
- **git · Repository (Repo) · Commit** — git bewahrt die Geschichte des Projekts
  auf. Das Repository ist der Ordner mit dieser Geschichte; ein Commit ist ein
  gespeicherter Stand mit Datum und einem Satz. **Jeder fertige Schritt ist ein
  Commit, deshalb ist jeder frühere Stand noch da** — alles, was der Agent
  geändert hat, lässt sich auf jeden gespeicherten Schritt zurücksetzen. Nichts,
  was du im Gespräch sagst, löscht einen.
- **Branch · Pull Request** — ein Branch ist ein eigener Strang des Projekts, so
  kann gearbeitet werden, ohne das Vorhandene anzufassen; ein Pull Request ist
  der Vorschlag, ihn wieder zusammenzuführen. Nur manche Arbeitsweisen nutzen
  das; tut deine es, sagt der Agent es dir, und nichts wird überschrieben,
  während du draufschaust.
- **Checkpoint / Zurückspulen** — in Claude Code ist jede Nachricht, die du
  schickst, ein Punkt, zu dem das Gespräch zurückkehren kann. Die Übergabe am
  Ende einer Baustufe ist mit Absicht so ein Punkt.

## Dein Projekt

- **`.env` — die Einstellungsdatei** — eine Textdatei neben `run.mjs` mit den
  Werten, die nur dir gehören: Schlüssel, Passwörter, Adressen. Sie bleibt auf
  deinem Rechner und wird nie veröffentlicht, nie committet. Ein Schlüssel
  gehört in diese Datei und nirgendwo sonst hin — **nie ins Gespräch**.
- **Umgebungsvariable** — eine Zeile dieser Datei: ein Name, ein
  Gleichheitszeichen, ein Wert. `APP_URL=https://…` ist eine.
- **Secret · API-Schlüssel · Token** — ein Passwort für ein Programm statt für
  einen Menschen. Wer es hat, kann bei diesem Dienst in deinem Namen handeln.
  Deshalb gehört es in `.env` (lokal) oder in den Secret-Speicher des Hosts
  (live). Ist eines je in einem Chat, einem Screenshot oder einem Commit
  gelandet, wird es bei dem Dienst ersetzt, der es ausgegeben hat.
- **Token (die andere Bedeutung)** — eine vorausbezahlte Einheit, die ein Kunde
  DEINER App kauft und verbraucht, falls deine App so verkauft. Auch die
  Einheit, nach der KI-Firmen abrechnen. Der Satz drumherum sagt, welche gemeint
  ist.
- **Datenbank · Postgres** — wo die App aufbewahrt, was Menschen eingeben:
  Konten, Bestellungen, Inhalte. Postgres ist die Art von Datenbank. Lokal ist
  es eine Kopie auf deinem Rechner; live betreibt der Host sie für dich.
- **Migration** — eine festgehaltene Änderung an der Form der Datenbank (eine
  neue Tabelle, eine neue Spalte). Sie ist eine Datei im Projekt, wird einmal
  angewendet und ist der Weg, auf dem eine Änderung von hier später die
  Live-Datenbank erreicht.
- **Port** — eine Zahl hinter der Adresse eines Rechners, wie eine Türnummer:
  Die App auf deinem Rechner antwortet unter `http://localhost:3000`, und 3000
  ist der Port.
- **Test · Smoke-Test** — ein Test prüft eine Regel der App automatisch; der
  Smoke-Test öffnet jede Seite einmal und meldet die, die einen Fehler zeigen.
  **Grüne Tests heißen: Die Regeln wurden gezählt, nicht: Die App ist richtig**
  — den Beweis, den du beurteilen kannst, liefert die Seite, die der Agent dich
  öffnen lässt.
- **Modul** — ein größerer Teil, den eine App ganz hat oder gar nicht: ein Kurs,
  eine Community, eine Schnittstelle für eine Handy-App. Module sind schon
  fertig gebaut und werden nur eingeschaltet. `node run.mjs module list` sagt,
  welche diese App hat.
- **Designsystem** — der fertige Satz aus Knöpfen, Formularen, Farben und
  Abständen, aus dem jede Seite gebaut wird, damit nichts Seite für Seite
  entworfen werden muss.

## Wo die App läuft

- **localhost / lokal** — nur auf deinem Rechner. `http://localhost:3000` ist
  deine App, erreichbar von deinem Rechner und von nirgendwo sonst. Niemand kann
  dort etwas kaufen; Käufe sind Testkäufe.
- **Tunnel (Cloudflare Quick Tunnel)** — eine vorübergehende öffentliche
  Adresse, die zu EINER Tür der App auf deinem Rechner führt: der, an die
  Digistore24 Kaufbenachrichtigungen schickt. **Solange er läuft, erreicht jeder
  mit dieser Adresse diese Tür und sonst nichts** — nicht die Anmeldeseite,
  nicht das Dashboard, nichts anderes auf deinem Rechner. Von Cloudflare — einer
  großen Internetfirma — nutzt diese App nur diese kostenlose Adresse: kein
  Konto, keine Rechnung. Nur die Kaufbenachrichtigung läuft hindurch; deine
  Seiten und deine Anmeldung bleiben auf deinem Rechner. `node run.mjs stop`
  schließt ihn; `node run.mjs status` zeigt, ob einer offen ist.
- **DEV · STAGING · PROD** — die drei Umgebungen. DEV ist dein Rechner. PROD ist
  die Live-App, für die deine Kunden bezahlen. STAGING ist eine optionale
  Live-Kopie zum Ausprobieren mit Testkäufen. Produkte und Datenbank sind in
  jeder getrennt.
- **Deploy** — den aktuellen Stand des Projekts auf den Server kopieren, damit
  sich die Live-App ändert. Nichts erreicht deine Kunden vor einem Deploy.
- **Host · Hosting · Server** — die Firma, deren Rechner deine Live-App
  betreibt, für einen Monatspreis (hier Render, außer du hast schon einen). Der
  Skill `setup-hosting` nennt den Preis, bevor etwas gebucht wird.
- **Domain** — die Adresse, die Menschen eintippen, `deineapp.de`. Bei einem
  Registrar gekauft und auf den Host gerichtet.
- **Mailversand (Brevo, Postmark, SMTP)** — der Dienst, der die eigenen Mails der
  App verschickt, vor allem die Anmeldelinks. Live startet die App ohne ihn
  nicht, und er braucht eine Absenderadresse auf deiner eigenen Domain —
  deshalb kommt die Domain vor dem ersten Deploy.
- **SMTP** — der alte, direkte Weg, eine Mail an einen Mailserver zu übergeben.
  Manche Hosts sperren ihn in ihren günstigeren Tarifen; Brevo und Postmark
  senden stattdessen über das Web, und das sperrt kein Host auf diese Weise.

## Geld

- **Digistore24-Verkäuferkonto** — dein Verkäuferkonto. Digistore24 betreibt
  die Bestellseite, nimmt die Zahlung entgegen, kümmert sich um Mehrwertsteuer
  und Erstattungen und berechnet eine Gebühr pro Verkauf (der aktuelle Satz
  steht auf deren Website). Deine App berührt nie Kartendaten.
- **Produkt · Zahlplan · Product Key** — ein Produkt ist das, was Digistore24
  verkauft; ein Zahlplan ist eine Art, dafür zu bezahlen (monatlich, jährlich,
  einmal); der Product Key ist der kurze Name in der App, den ein Kauf
  freischaltet.
- **Upsell** — ein zweites Angebot auf einer eigenen Seite, direkt nachdem
  jemand das erste Produkt bezahlt hat und noch vor der Danke-Seite; ein Klick
  auf Ja, und Digistore24 berechnet es als eigene Bestellung. Eingerichtet im
  *Conversion Cockpit* von Digistore24 (`docs/digistore-upsells.md`).
- **Affiliate · Promolink** — ein Partner, der dein Produkt mit seinem eigenen
  Link (dem Promolink) bewirbt und an jedem Verkauf darüber eine Provision
  bekommt; Digistore24 ordnet den Verkauf zu und zahlt sie aus. Die Seite für
  Partner ist `/partner` (`docs/digistore-affiliates.md`).
- **Bestelllink** — die Adresse, die ein Kaufen-Knopf öffnet. In DEV ist jeder
  davon automatisch ein Testkauf.
- **IPN (Webhook)** — die Nachricht, die Digistore24 deiner App schickt, sobald
  jemand bezahlt, erstattet bekommt oder eine Zahlung ausfällt. Die App prüft
  ihre Signatur und gibt darauf Zugang frei oder beendet ihn. „Bezahlt, aber
  nichts passiert" ist fast immer eine IPN, die nicht ankam.
- **Berechtigung · Freischaltung** — der Eintrag der App, dass ein Mitglied
  etwas nutzen darf, und seit wann. Ein Kauf legt einen an; eine Erstattung
  beendet ihn.
- **Owner · Moderator · Mitglied** — die drei Rollen. Du bist der Owner
  (Betreiber); ein Mitglied ist ein zahlender Kunde; ein Moderator hält eine
  Community sauber und hat keine Admin-Rechte.
- **Testkauf** — ein Kauf im Testmodus von Digistore24: Der ganze Ablauf läuft,
  kein Geld fließt.

## Die Prüfungen vor dem Start

- **Gateway (UX, Sicherheit, Performance) und compliance-check** — vier
  Prüfungen, die die App bestehen muss, bevor sie live geht. **Ein Gateway ist
  eine Abnahmeprüfung, keine Grenze**: Es misst die App gegen ein Ziel und sagt
  bestanden oder nicht; nichts in der App wird auf die Zahl begrenzt, gegen die
  es prüft.
- **Lasttest · „100 Nutzer"** — das Performance-Gateway schickt der App zwanzig
  Sekunden lang 100 Besucher gleichzeitig und achtet auf Fehler und langsame
  Seiten. 100 ist das **Standardziel**, wenn niemand gesagt hat, was zum Start
  erwartet wird. Es ist keine Obergrenze: Eine App, die besteht, trägt mehr, und
  eine App, die mehr erwartet (eine Start-Mail an eine große Liste, ein Webinar,
  das alle gleichzeitig schickt), wird stattdessen mit dieser Zahl geprüft —
  der Agent fragt einmal, vor dem Test, und der Bericht sagt, welche Zahl
  verwendet wurde.
- **Befund · Schweregrad** — eine Sache, die eine Prüfung gefunden hat,
  eingestuft als 🚨 kritisch, ❌ hoch, ⚠️ mittel oder ℹ️ niedrig. Kritisch und
  hoch werden vor dem Start behoben; den Rest entscheidet ihr gemeinsam, und er
  wird aufgeschrieben.
- **Bericht** — jede Prüfung schreibt eine datierte Datei unter `docs/reports/`,
  damit „Haben wir das schon gemacht?" nächsten Monat eine Antwort hat.

## Was endgültig ist und was nicht

Fast alles lässt sich rückgängig machen: eine Seite, ein Text, eine Farbe, eine
Tabelle, eine Einstellung — alles steht in der Projektgeschichte und lässt sich
zurücknehmen. Die kurze Liste der Handlungen, die sich **von hier aus nicht
rückgängig machen lassen** — der Agent nennt jede davon als solche und wartet
auf dein Ja:

- Produkte in deinem **Live**-Konto bei Digistore24 anlegen oder ändern;
- ein **echter** Kauf, und jede Mail, die tatsächlich an einen echten Menschen
  geht;
- einen von Hand vergebenen Zugang entziehen;
- ein Konto oder seine Daten löschen;
- einen Schlüssel bei einem Dienst ersetzen (der alte hört überall auf zu
  funktionieren).

## Wo die Dinge liegen, in deinen Worten

| Du meinst | Es liegt hier |
|---|---|
| was meine App ist, und wogegen entschieden wurde | `docs/app.md`, und der Plan, nach dem sie gebaut wurde, in `docs/plan.md` |
| meine Preise und was ich verkaufe | `config/digistore-products.json` |
| die Texte, die meine Kunden lesen, pro Sprache | `messages/<sprache>.json` |
| mein Logo und meine Farben | `public/brand/`, festgelegt in `docs/design.md` |
| meine Verkaufsseite | die Startseite, `app/page.tsx` |
| meine Rechtstexte | `content/legal/` |
| meine Schlüssel und Einstellungen | `.env` (nur deine) |
| was die Prüfungen gefunden haben | `docs/reports/` |
| in welchem Abschnitt ich bin | `node run.mjs journey` |
| ob die App läuft, und wo | `node run.mjs status` |
| wie lange die Abschnitte ungefähr dauern | `README.md` → *How long it takes* |
