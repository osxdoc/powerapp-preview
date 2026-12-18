# PowerApps `.msapp` / `.zip` Preview

[English](README.md) | **Deutsch**

> **Live-Demo:** https://osxdoc.github.io/powerapp-preview/

Eine zu **100 % clientseitige** Browser-Vorschau und interaktive Laufzeitumgebung für Microsoft Power Apps Canvas-Apps (`.msapp`), Power Apps Export-Pakete (`.zip`) und Power Platform Solution-Archive (`.zip`).

Ziehe einfach eine App-Datei in den Browser, um Screens zu testen, Power-Fx-Logik interaktiv auszuführen, zwischen Smartphone-, Tablet- und Desktop-Ansicht zu wechseln und mit einer automatisch erzeugten relationalen Mockup-Datenbank zu arbeiten — komplett lokal, ohne Upload auf einen Server.

---

## Funktionen im Überblick

- **Direkter `.msapp`- & `.zip`-Import**
  - Lädt `.msapp`-Canvas-Apps direkt im Browser (inkl. Windows-Archivpfaden, UTF-8-BOM, Themes/Farbpaletten und eingebetteten Medien-Assets).
  - Unterstützt Power Apps Export-Pakete (`.zip` inkl. `manifest.json`-Anzeigenamen) sowie Solution-`.zip`-Archive mit einer oder mehreren Canvas-Apps inklusive Auswahl-Dialog.
- **Interaktive Power-Fx-Engine**
  - Eigener Pratt-Parser und Evaluator für `App.OnStart`, `App.StartScreen`, `App.Formulas` (Named Formulas & benutzerdefinierte Funktionen), Canvas-Component-Inputs/-Outputs/-Behavior-Events, responsive `Screen.Size`-/`ScreenSize`-Breakpoints, `ThisItem.IsSelected`, Collections (`Collect`, `ClearCollect`, `Remove`, `UpdateIf`, `Patch`), Offline-Funktionen (`SaveData`, `LoadData`, `ClearData`), `GUID`/`JSONFormat`/`Validate`, Navigation, Timer, Formulare (`NewForm`, `EditForm`, `ViewForm`, `ResetForm`, `SubmitForm`, `Valid`, `Unsaved`, `Updates`, `LastSubmit`) und über 115 Power-Fx-Funktionen.
  - Externe Connector-Aufrufe werden sicher abgefangen und im Tab **State & Log** protokolliert.
- **Classic- & Modern-Controls + Responsive Ansicht**
  - Rendert Classic- und Modern-Controls (Galleries inkl. Flexible Height, scrollbare `FluidGrid`-Container, Forms & DataCards, Rich-Text-Editor, durchsuchbare & Multi-Select-ComboBox, DatePicker, NumberInput, Attachments, PenInput, PDFViewer, Media-/Camera-Controls, Slider, Toggle, Modern `Header`, `ProgressBar`, `Avatar`, `InfoButton`, Icons sowie eingebettete Bilder).
  - Umschaltbare Ansichten für **Smartphone**, **Tablet** und **Desktop**, Hoch-/Querformat-Drehung, ein-/ausblendbarer Geräterahmen sowie **Fit**- und **100 %**-Skalierung.
- **Automatische relationale Mockup-Datenbank**
  - Analysiert Datenquellen, Schemas, `LookUp`-Schlüssel, `Filter`-Bedingungen und `Substitute()`-Template-Muster und erzeugt daraus automatisch editierbare Mock-Tabellen, Relationen und passende Platzhalter-Datensätze.
  - Direkte Tabellenbearbeitung, Zeilen hinzufügen/löschen, Zeilenanzahl-Presets (Kompakt / Standard / Umfangreich), konfigurierbarer Mock-Benutzer (`User()`), JSON-Export sowie JSON-/CSV-Import.
  - Änderungen werden pro App lokal im `localStorage` gespeichert.
- **Diagnose, Zeitreise & Schwellwert-Tests**
  - **App-Datum & Uhrzeit (`Now()` / `Today()`)**: Beliebiges Datum simulieren oder automatisch erkannte Datums-Trigger aus Formeln per Klick testen.
  - **Schwellwerte & Minimalwerte**: Erkennt numerische Grenzwerte automatisch, erfüllt Minimalwerte optional standardmäßig und erlaubt das gezielte Auslösen von Warn-/Trigger-Zuständen.
  - **Umgebungs-Simulation**: `Connection.Connected` (Online/Offline) umschalten und `Param()`-Deep-Link-Parameter (`key=value`) übergeben.
  - **Kompatibilitäts-Analyse**: Zeigt Statistik zu Controls & Formeln, unbekannte/Fallback-Controls, nicht unterstützte Funktionen sowie Laufzeitfehler.
- **Zweisprachige Oberfläche (`DE` / `EN`)**
  - Integrierter Sprachumschalter (Deutsch / Englisch) mit Speicherung im `localStorage`.

---

## Datenschutz & Sicherheit

Die Anwendung läuft **vollständig lokal im Browser**:
- `.msapp`-, `.zip`-, `.json`- und `.csv`-Dateien werden ausschließlich clientseitig mit [JSZip](https://stuk.github.io/jszip/) verarbeitet.
- Es gibt keine Telemetrie, kein Tracking und keinen Backend-Server.
- Mock-Daten und Spracheinstellung bleiben lokal im `localStorage` deines Browsers.

---

## Schnellstart

### Voraussetzungen

- [Node.js](https://nodejs.org/) 20+ (CI nutzt Node 22)
- npm

### Lokal starten

```bash
npm install
npm run dev
```

Danach die von Vite ausgegebene URL im Browser öffnen (Standard: `http://localhost:5173`).

### Tests & Production-Build

```bash
npm test
npm run build
```

Die gebaute App lässt sich lokal mit folgendem Befehl testen:

```bash
npm run preview
```

---

## Veröffentlichung über GitHub Pages

Das Repository enthält bereits einen fertigen GitHub-Actions-Workflow (`.github/workflows/deploy.yml`) sowie die relative Asset-Konfiguration (`base: './'` in `vite.config.ts`).

1. Projekt in ein GitHub-Repository auf den Branch `main` pushen.
2. Auf GitHub unter **Settings → Pages** als **Source** die Option **GitHub Actions** auswählen.
3. Bei jedem Push auf `main` (oder manuell per `workflow_dispatch`) werden `npm test` und `npm run build` ausgeführt und der Ordner `dist/` automatisch veröffentlicht.

---

## Projektstruktur

```text
src/
├── App.tsx                  # App-Shell, Datei-Import/Drop, Topbar, Archiv-Auswahl
├── i18n.ts                  # Übersetzungen (DE / EN) & Spracherkennung
├── styles.css               # Layout-, Geräterahmen- und Drawer-Styles
├── msapp/
│   ├── loader.ts            # .msapp / .zip-Extraktion, BOM- & Theme-Handling
│   └── types.ts             # Typen für App, Control-Baum & Schemas
├── engine/
│   ├── ast.ts               # Power-Fx-AST-Definitionen
│   ├── enums.ts             # Power-Apps-Enums (FormMode, ScreenTransition, Layout, ...)
│   ├── parser.ts            # Power-Fx-Tokenizer & Pratt-Parser
│   └── runtime.ts           # Zustandsbehaftete Power-Fx-Runtime, Collections & Overrides
├── mock/
│   └── synthesizer.ts       # Schema-, Relations- & Template-Analyse für Mock-Daten
├── renderer/
│   ├── CanvasStage.tsx      # Viewport-Größen, Skalierung & Geräterahmen
│   ├── ControlRenderer.tsx  # Classic- & Modern-Controls + interaktive Bindings
│   ├── styleUtils.ts        # Auswertung von Farben, Schriften, Rahmen & Layout
│   └── icons.tsx            # Power-Apps-Icon-Mapping
├── utils/
│   ├── diagnostics.ts       # Kompatibilitäts-Report (Controls, Funktionen, Formeln)
│   └── triggers.ts          # Erkennung von Datums-Triggern & Schwellwerten
├── components/
│   └── DataDrawer.tsx       # Mock-DB-Editor, State-&-Log-Ansicht & Diagnose-Tab
└── __tests__/               # Vitest Test-Suite
```

---

## Technologie-Stack

- **React 19** + **TypeScript 5**
- **Vite 6**
- **JSZip** für clientseitiges Lesen von `.msapp` / `.zip`
- **Lucide React** für UI-Icons
- **Vitest** für Unit- und Runtime-Tests
