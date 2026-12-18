# PowerApps `.msapp` / `.zip` Preview

**English** | [Deutsch](README.de.md)

> **Live Demo:** https://osxdoc.github.io/powerapp-preview/

A 100% client-side browser previewer and interactive runner for Microsoft Power Apps Canvas Apps (`.msapp`), Power Apps Export Packages (`.zip`), and Power Platform Solution archives (`.zip`).

Drop an app file directly into the browser to inspect its screens, test Power Fx logic, switch between Phone / Tablet / Desktop viewports, and interact with an automatically synthesized relational mock database — without uploading your app or data to any server.

---

## Key Features

- **Direct `.msapp` & `.zip` Import**
  - Loads `.msapp` Canvas Apps directly in the browser (handling Windows-style archive paths, UTF-8 BOMs, themes/palettes, and embedded media assets).
  - Supports Power Apps Export Packages (`.zip` with `manifest.json` display names) and Solution `.zip` files containing one or multiple Canvas Apps, with an interactive app picker when multiple `.msapp` files are present.
- **Interactive Power Fx Runtime**
  - Pratt parser and evaluator supporting `App.OnStart`, `App.StartScreen`, `App.Formulas` (named formulas & user-defined functions), Canvas Component inputs/outputs/behavior callbacks, responsive `Screen.Size` / `ScreenSize` breakpoints, `ThisItem.IsSelected`, collections (`Collect`, `ClearCollect`, `Remove`, `UpdateIf`, `Patch`), offline `SaveData`/`LoadData`/`ClearData`, `GUID`/`JSONFormat`/`Validate`, navigation, timers, forms (`NewForm`, `EditForm`, `ViewForm`, `ResetForm`, `SubmitForm`, `Valid`, `Unsaved`, `Updates`, `LastSubmit`), and 115+ Power Fx functions.
  - Captures external connector calls in a live log (`State & Log` drawer) instead of hitting real backends.
- **Classic & Modern Controls + Responsive Viewport**
  - Renders Classic and Modern Power Apps controls (galleries incl. flexible height, scrollable `fluidGrid` containers, forms & data cards, rich text editor, searchable & multi-select combo box, date picker, numeric input, attachments, pen input, PDF viewer, media/camera controls, sliders, toggles, modern `Header`, `ProgressBar`, `Avatar`, `InfoButton`, icons, and embedded images).
  - Switch between **Phone**, **Tablet**, and **Desktop** viewports, toggle Portrait/Landscape orientation, show/hide the device frame, and switch between Fit and 100% scale.
- **Automatic Relational Mock Database**
  - Analyzes data sources, schemas, `LookUp` keys, `Filter` conditions, and `Substitute()` template patterns to synthesize realistic editable mock tables, foreign-key relationships, and template records automatically.
  - Inline table editing, row add/delete, row-count presets (Compact / Standard / Large), configurable `User()` identity, JSON snapshot export, and JSON/CSV import.
  - Persists edits per app locally in `localStorage`.
- **Diagnostics, Time Travel & Threshold Testing**
  - **Simulated Clock (`Now()` / `Today()`)**: Jump to any date/time or use auto-detected date trigger shortcuts found in control formulas.
  - **Threshold & Minimum-Value Controls**: Automatically detects numeric guard thresholds and lets you auto-satisfy healthy defaults or manually trigger warning states.
  - **Environment Simulation**: Toggle `Connection.Connected` (Online/Offline) and inject `Param()` deep-link key/value pairs.
  - **Compatibility Analysis**: Reports total controls & formulas, unknown/fallback controls, unsupported functions, and live runtime errors.
- **Bilingual UI (`DE` / `EN`)**
  - Built-in German and English interface switcher persisted in `localStorage`.

---

## Privacy & Security

Everything runs **100% locally in your browser**:
- Files (`.msapp` / `.zip`, `.json`, `.csv`) are parsed client-side using [JSZip](https://stuk.github.io/jszip/).
- No telemetry, no analytics, and no backend server requests leave your machine.
- Mock data and UI language preferences are stored only in your browser's `localStorage`.

---

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) 20+ (CI uses Node 22)
- npm

### Local Development

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default: `http://localhost:5173`).

### Tests & Production Build

```bash
npm test
npm run build
```

You can preview the production bundle locally with:

```bash
npm run preview
```

---

## Deploying to GitHub Pages

The repository includes a ready-to-use GitHub Actions workflow at `.github/workflows/deploy.yml` and relative asset configuration (`base: './'` in `vite.config.ts`).

1. Push the repository to GitHub with `main` as your default branch.
2. In your GitHub repository settings, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` (or manual `workflow_dispatch`) runs `npm test`, builds `dist/`, and publishes the static app to GitHub Pages.

---

## Project Structure

```text
src/
├── App.tsx                  # App shell, file drop/import, topbar, archive app picker
├── i18n.ts                  # DE / EN translations and language detection
├── styles.css               # Workspace, device frame, and drawer styling
├── msapp/
│   ├── loader.ts            # .msapp / .zip archive extraction, BOM & theme handling
│   └── types.ts             # Parsed app, control tree, and schema types
├── engine/
│   ├── ast.ts               # Power Fx AST node definitions
│   ├── enums.ts             # Power Apps enums (FormMode, ScreenTransition, Layout, ...)
│   ├── parser.ts            # Power Fx tokenizer & Pratt parser
│   └── runtime.ts           # Stateful Power Fx evaluator, collections, clock & overrides
├── mock/
│   └── synthesizer.ts       # Schema analysis, relation discovery & mock data synthesis
├── renderer/
│   ├── CanvasStage.tsx      # Viewport sizing, scaling, and device frame wrapper
│   ├── ControlRenderer.tsx  # Classic & Modern control rendering + interactive bindings
│   ├── styleUtils.ts        # Color, font, border, and layout formula evaluation
│   └── icons.tsx            # Power Apps icon mapping
├── utils/
│   ├── diagnostics.ts       # Compatibility report (controls, functions, formulas)
│   └── triggers.ts          # Date trigger & numeric threshold extraction
├── components/
│   └── DataDrawer.tsx       # Mock-DB editor, State & Log viewer, Diagnostics tab
└── __tests__/               # Vitest unit & integration suite
```

---

## Tech Stack

- **React 19** + **TypeScript 5**
- **Vite 6**
- **JSZip** for client-side `.msapp` / `.zip` reading
- **Lucide React** for UI icons
- **Vitest** for unit and runtime tests
