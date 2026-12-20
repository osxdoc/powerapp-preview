export type Lang = 'de' | 'en';

export const LANG_STORAGE_KEY = 'powerapp-preview-lang';

export function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'de' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de')) {
    return 'de';
  }
  return 'en';
}

export interface Translations {
  // App.tsx - Errors & General
  errLoadArchive: string;
  errLoadApp: string;
  errInvalidFile: string;
  errFlowOnlyArchive: string;
  langSwitchAria: string;

  // App.tsx - Topbar
  screensSuffix: string;
  screenLabel: string;
  deviceAria: string;
  devicePhone: string;
  devicePhoneTitle: string;
  deviceTablet: string;
  deviceTabletTitle: string;
  deviceDesktop: string;
  deviceDesktopTitle: string;
  rotateToLandscape: string;
  rotateToPortrait: string;
  frameLabel: string;
  frameTitle: string;
  scaleToActualTitle: string;
  scaleToFitTitle: string;
  scaleFit: string;
  scaleActual: string;
  restartLabel: string;
  restartTitle: string;
  mockDbLabel: string;
  mockDbTitle: string;
  importLabel: string;
  importTitle: string;

  // App.tsx - Landing & Drop & Picker
  landingTitle: string;
  landingDescBeforeMsapp: string;
  landingDescBetween: string;
  landingDescAfterZip: string;
  landingLoading: string;
  landingChooseBtn: string;
  landingHintLocal: string;
  landingHintDevices: string;
  landingHintMockDb: string;
  dropOverlayText: string;
  pickerTitle: string;
  pickerDesc: string;
  pickerCancel: string;

  // CanvasStage.tsx
  noScreensFound: string;

  // DataDrawer.tsx - Tabs & Header
  tabMockDb: string;
  tabRuntime: string;
  tabDiagnose: string;
  closeTitle: string;

  // DataDrawer.tsx - Mock DB Tab
  mockDbSummaryTitle: string;
  tablesWord: string;
  rowsWord: string;
  relationSingular: string;
  relationPlural: string;
  rowsPresetTitle: string;
  presetCompact: string;
  presetStandard: string;
  presetLarge: string;
  regenLabel: string;
  regenTitle: string;
  exportLabel: string;
  exportTitle: string;
  mockUserTitle: string;
  userFullNamePlaceholder: string;
  userEmailPlaceholder: string;
  applyAndRestart: string;
  addRowLabel: string;
  addRowTitle: string;
  importFileTitle: string;
  emptySourcePrefix: string;
  emptySourceFallback: string;
  deleteRowTitle: string;
  errJsonShape: string;
  errJsonInvalid: string;
  errImportFailed: string;

  // DataDrawer.tsx - State & Log Tab
  connectorCallsTitle: string;
  noConnectorCalls: string;
  screenContextTitle: string;
  globalVarsTitle: string;
  collectionsTitle: string;

  // DataDrawer.tsx - Diagnose Tab
  clockTitle: string;
  realtimeLabel: string;
  realtimeTitle: string;
  triggerLabel: string;
  beforeDatePrefix: string;
  fromDatePrefix: string;
  thresholdsTitle: string;
  autoSatisfyThresholds: string;
  setHealthyTitle: (val: number) => string;
  triggerAlertTitle: (val: number) => string;
  triggerBtnPrefix: string;
  environmentTitle: string;
  onlineSuffix: string;
  offlineSuffix: string;
  paramPlaceholder: string;
  applyParamsAndRestart: string;
  compatTitle: string;
  controlsWord: string;
  formulasWord: string;
  unknownControlsTitle: string;
  allControlsSupported: string;
  unsupportedFunctionsTitle: string;
  allFunctionsSupported: string;
  runtimeErrorsTitle: string;
  noRuntimeErrors: string;
  circularRefsBtnLabel: string;
  circularRefsBtnTitle: string;
  circularRefsTitle: string;
  noCircularRefs: string;
  circularRefsHint: string;
}

export const TRANSLATIONS: Record<Lang, Translations> = {
  de: {
    errLoadArchive: 'Konnte .msapp / .zip-Datei nicht laden.',
    errLoadApp: 'App konnte nicht geladen werden.',
    errInvalidFile: 'Bitte eine gültige .msapp- oder PowerApps-Export-.zip-Datei auswählen.',
    errFlowOnlyArchive: 'Dieses ZIP enthält nur einen Power-Automate-Flow, keine Canvas PowerApp.',
    langSwitchAria: 'Sprache wählen',

    screensSuffix: 'Screens',
    screenLabel: 'Screen',
    deviceAria: 'Geräteansicht',
    devicePhone: 'Smartphone',
    devicePhoneTitle: 'Smartphone-Ansicht',
    deviceTablet: 'Tablet',
    deviceTabletTitle: 'Tablet-Ansicht',
    deviceDesktop: 'Desktop',
    deviceDesktopTitle: 'Desktop-Ansicht',
    rotateToLandscape: 'Ins Querformat drehen',
    rotateToPortrait: 'Ins Hochformat drehen',
    frameLabel: 'Rahmen',
    frameTitle: 'Geräterahmen ein-/ausblenden',
    scaleToActualTitle: 'Auf 100% wechseln',
    scaleToFitTitle: 'An Fenster anpassen',
    scaleFit: 'Fit',
    scaleActual: '100%',
    restartLabel: 'Restart',
    restartTitle: 'App neu starten (App.OnStart)',
    mockDbLabel: 'Mock-DB',
    mockDbTitle: 'Automatische Mockup-Datenbank & Runtime State',
    importLabel: 'Import',
    importTitle: 'Andere .msapp oder .zip importieren',

    landingTitle: 'PowerApps .msapp / .zip Preview',
    landingDescBeforeMsapp: 'Ziehe eine PowerApps Canvas-App (',
    landingDescBetween: ') oder ein Export-Paket / eine Solution (',
    landingDescAfterZip: ') hierher. Datenquellen, Relationen und Testdaten werden automatisch als editierbare Mockup-Datenbank erzeugt.',
    landingLoading: 'Wird geladen…',
    landingChooseBtn: '.msapp / .zip auswählen',
    landingHintLocal: '100% lokal im Browser',
    landingHintDevices: 'Smartphone / Tablet / Desktop',
    landingHintMockDb: 'Auto-Mockup-Datenbank',
    dropOverlayText: '.msapp / .zip hier ablegen zum Laden',
    pickerTitle: 'Canvas-App im .zip-Archiv auswählen',
    pickerDesc: 'Dieses Export-Paket enthält mehrere Apps. Welche möchtest du in der Vorschau öffnen?',
    pickerCancel: 'Abbrechen',

    noScreensFound: 'Keine Screens in dieser .msapp-Datei gefunden.',

    tabMockDb: 'Mock-DB',
    tabRuntime: 'State & Log',
    tabDiagnose: 'Diagnose',
    closeTitle: 'Schließen',

    mockDbSummaryTitle: 'Auto-Mockup-Datenbank',
    tablesWord: 'Tabellen',
    rowsWord: 'Zeilen',
    relationSingular: 'Relation',
    relationPlural: 'Relationen',
    rowsPresetTitle: 'Anzahl automatisch generierter Zeilen pro Tabelle',
    presetCompact: 'Kompakt (5)',
    presetStandard: 'Standard (8)',
    presetLarge: 'Umfangreich (18)',
    regenLabel: 'Neu',
    regenTitle: 'Mock-Datenbank neu generieren',
    exportLabel: 'Export',
    exportTitle: 'Gesamte Mock-DB als JSON exportieren',
    mockUserTitle: 'Mock-Benutzer',
    userFullNamePlaceholder: 'FullName',
    userEmailPlaceholder: 'Email',
    applyAndRestart: 'Übernehmen & Neustart',
    addRowLabel: 'Zeile',
    addRowTitle: 'Neue Mock-Zeile hinzufügen',
    importFileTitle: 'JSON (Tabelle oder ganze DB) oder CSV importieren',
    emptySourcePrefix: 'Keine Einträge in',
    emptySourceFallback: 'dieser Quelle',
    deleteRowTitle: 'Zeile löschen',
    errJsonShape: 'JSON muss ein Array, { value: [...] } oder ein Tabellen-Objekt sein.',
    errJsonInvalid: 'Ungültiges JSON-Format.',
    errImportFailed: 'Import fehlgeschlagen',

    connectorCallsTitle: 'Connector-Aufrufe',
    noConnectorCalls: 'Noch keine externen Connector-Aufrufe.',
    screenContextTitle: 'Screen-Context',
    globalVarsTitle: 'Globale Variablen',
    collectionsTitle: 'Collections',

    clockTitle: 'App-Datum & Uhrzeit',
    realtimeLabel: 'Echtzeit',
    realtimeTitle: 'Auf aktuelle Systemzeit zurücksetzen',
    triggerLabel: 'Trigger',
    beforeDatePrefix: 'Vor',
    fromDatePrefix: 'Ab',
    thresholdsTitle: 'Schwellwerte & Minimalwerte',
    autoSatisfyThresholds: 'Minimalwerte automatisch erfüllen',
    setHealthyTitle: (val) => `Auf gültigen Wert (${val}) setzen`,
    triggerAlertTitle: (val) => `Warnung/Trigger auslösen (${val})`,
    triggerBtnPrefix: 'Auslösen',
    environmentTitle: 'Umgebung',
    onlineSuffix: 'true (Online)',
    offlineSuffix: 'false (Offline)',
    paramPlaceholder: 'Deep-Link Parameter (eine Zeile pro key=value)\nz.B. itemId=42',
    applyParamsAndRestart: 'Parameter anwenden & Neustart',
    compatTitle: 'Kompatibilitäts-Analyse',
    controlsWord: 'Controls',
    formulasWord: 'Formeln',
    unknownControlsTitle: 'Unbekannte / Fallback-Controls',
    allControlsSupported: 'Alle Controls dieser App werden unterstützt.',
    unsupportedFunctionsTitle: 'Nicht unterstützte Funktionen',
    allFunctionsSupported: 'Alle verwendeten Power-Fx-Funktionen werden unterstützt.',
    runtimeErrorsTitle: 'Laufzeitfehler',
    noRuntimeErrors: 'Keine Laufzeitfehler aufgetreten.',
    circularRefsBtnLabel: 'Zirkelreferenz',
    circularRefsBtnTitle: 'Statische Zirkelreferenzen gefunden (Power Apps Studio lehnt diese ab) — Diagnose öffnen',
    circularRefsTitle: 'Zirkelreferenzen (Studio-Check)',
    noCircularRefs: 'Keine statischen Zirkelreferenzen gefunden.',
    circularRefsHint: 'Power Apps Studio prüft Abhängigkeiten statisch über alle If-/Switch-Zweige gleichzeitig und lehnt Zyklen als Fehler ab.',
  },
  en: {
    errLoadArchive: 'Could not load .msapp / .zip file.',
    errLoadApp: 'Could not load app.',
    errInvalidFile: 'Please select a valid .msapp or PowerApps export .zip file.',
    errFlowOnlyArchive: 'This ZIP contains only a Power Automate flow, not a Canvas Power App.',
    langSwitchAria: 'Select language',

    screensSuffix: 'Screens',
    screenLabel: 'Screen',
    deviceAria: 'Device viewport',
    devicePhone: 'Phone',
    devicePhoneTitle: 'Phone viewport',
    deviceTablet: 'Tablet',
    deviceTabletTitle: 'Tablet viewport',
    deviceDesktop: 'Desktop',
    deviceDesktopTitle: 'Desktop viewport',
    rotateToLandscape: 'Rotate to landscape',
    rotateToPortrait: 'Rotate to portrait',
    frameLabel: 'Frame',
    frameTitle: 'Toggle device frame',
    scaleToActualTitle: 'Switch to 100%',
    scaleToFitTitle: 'Fit to window',
    scaleFit: 'Fit',
    scaleActual: '100%',
    restartLabel: 'Restart',
    restartTitle: 'Restart app (App.OnStart)',
    mockDbLabel: 'Mock DB',
    mockDbTitle: 'Auto-generated mock database & runtime state',
    importLabel: 'Import',
    importTitle: 'Import another .msapp or .zip',

    landingTitle: 'PowerApps .msapp / .zip Preview',
    landingDescBeforeMsapp: 'Drop a PowerApps Canvas App (',
    landingDescBetween: ') or an export package / solution (',
    landingDescAfterZip: ') here. Data sources, relationships, and sample records are automatically synthesized into an editable mock database.',
    landingLoading: 'Loading…',
    landingChooseBtn: 'Select .msapp / .zip',
    landingHintLocal: '100% local in browser',
    landingHintDevices: 'Phone / Tablet / Desktop',
    landingHintMockDb: 'Auto Mock Database',
    dropOverlayText: 'Drop .msapp / .zip here to load',
    pickerTitle: 'Select Canvas App in .zip archive',
    pickerDesc: 'This export package contains multiple apps. Which one would you like to preview?',
    pickerCancel: 'Cancel',

    noScreensFound: 'No screens found in this .msapp file.',

    tabMockDb: 'Mock DB',
    tabRuntime: 'State & Log',
    tabDiagnose: 'Diagnostics',
    closeTitle: 'Close',

    mockDbSummaryTitle: 'Auto Mock Database',
    tablesWord: 'tables',
    rowsWord: 'rows',
    relationSingular: 'relation',
    relationPlural: 'relations',
    rowsPresetTitle: 'Number of auto-generated rows per table',
    presetCompact: 'Compact (5)',
    presetStandard: 'Standard (8)',
    presetLarge: 'Large (18)',
    regenLabel: 'Regenerate',
    regenTitle: 'Regenerate mock database',
    exportLabel: 'Export',
    exportTitle: 'Export entire mock DB as JSON',
    mockUserTitle: 'Mock User',
    userFullNamePlaceholder: 'FullName',
    userEmailPlaceholder: 'Email',
    applyAndRestart: 'Apply & Restart',
    addRowLabel: 'Row',
    addRowTitle: 'Add new mock row',
    importFileTitle: 'Import JSON (table or full DB) or CSV',
    emptySourcePrefix: 'No records in',
    emptySourceFallback: 'this data source',
    deleteRowTitle: 'Delete row',
    errJsonShape: 'JSON must be an array, { value: [...] }, or a table map object.',
    errJsonInvalid: 'Invalid JSON format.',
    errImportFailed: 'Import failed',

    connectorCallsTitle: 'Connector Calls',
    noConnectorCalls: 'No external connector calls yet.',
    screenContextTitle: 'Screen Context',
    globalVarsTitle: 'Global Variables',
    collectionsTitle: 'Collections',

    clockTitle: 'App Date & Time',
    realtimeLabel: 'Real-time',
    realtimeTitle: 'Reset to current system time',
    triggerLabel: 'Trigger',
    beforeDatePrefix: 'Before',
    fromDatePrefix: 'From',
    thresholdsTitle: 'Thresholds & Minimum Values',
    autoSatisfyThresholds: 'Auto-satisfy minimum values',
    setHealthyTitle: (val) => `Set to valid value (${val})`,
    triggerAlertTitle: (val) => `Trigger warning/threshold (${val})`,
    triggerBtnPrefix: 'Trigger',
    environmentTitle: 'Environment',
    onlineSuffix: 'true (Online)',
    offlineSuffix: 'false (Offline)',
    paramPlaceholder: 'Deep-link parameters (one key=value per line)\ne.g. itemId=42',
    applyParamsAndRestart: 'Apply Params & Restart',
    compatTitle: 'Compatibility Analysis',
    controlsWord: 'Controls',
    formulasWord: 'Formulas',
    unknownControlsTitle: 'Unknown / Fallback Controls',
    allControlsSupported: 'All controls in this app are supported.',
    unsupportedFunctionsTitle: 'Unsupported Functions',
    allFunctionsSupported: 'All Power Fx functions used in this app are supported.',
    runtimeErrorsTitle: 'Runtime Errors',
    noRuntimeErrors: 'No runtime errors occurred.',
    circularRefsBtnLabel: 'Circular Ref',
    circularRefsBtnTitle: 'Static circular references detected (rejected by Power Apps Studio) — open Diagnostics',
    circularRefsTitle: 'Circular References (Studio Check)',
    noCircularRefs: 'No static circular references detected.',
    circularRefsHint: 'Power Apps Studio validates dependencies statically across all If/Switch branches and rejects cycles as errors.',
  },
};
