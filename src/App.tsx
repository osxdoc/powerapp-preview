import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Database,
  FolderOpen,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  RotateCw,
  Smartphone,
  Tablet,
  Upload,
} from 'lucide-react';
import { extractMsappsFromArchive, loadMsapp, type ArchiveAppEntry } from './msapp/loader';
import type { ParsedApp } from './msapp/types';
import { PowerAppRuntime } from './engine/runtime';
import { synthesizeMockDatabase, type MockDbRelation } from './mock/synthesizer';
import { CanvasStage, type DeviceMode, type DeviceOrientation } from './renderer/CanvasStage';
import { DataDrawer, type DrawerTab } from './components/DataDrawer';
import { analyzeAppCompatibility } from './utils/diagnostics';
import { detectInitialLang, LANG_STORAGE_KEY, TRANSLATIONS, type Lang } from './i18n';

const DEFAULT_USER = {
  FullName: 'Max Mustermann',
  Email: 'max.mustermann@example.com',
  Image: '',
};

function mockDbStorageKey(appName: string): string {
  return `powerapp-preview-mockdb-v5::${appName}`;
}

export function App() {
  const [runtime, setRuntime] = useState<PowerAppRuntime | null>(null);
  const [relations, setRelations] = useState<MockDbRelation[]>([]);
  const [, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [scaleMode, setScaleMode] = useState<'fit' | 'actual'>('fit');
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('phone');
  const [orientation, setOrientation] = useState<DeviceOrientation>('portrait');
  const [showDeviceFrame, setShowDeviceFrame] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('data');
  const [pendingArchiveApps, setPendingArchiveApps] = useState<ArchiveAppEntry[] | null>(null);
  const [lang, setLang] = useState<Lang>(detectInitialLang);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevAppRef = useRef<ParsedApp | null>(null);
  const t = TRANSLATIONS[lang];

  const compatReport = useMemo(
    () => (runtime ? analyzeAppCompatibility(runtime.app) : null),
    [runtime]
  );
  const circularRefCount = compatReport?.circularReferences.length ?? 0;

  const handleSetLang = useCallback((nextLang: Lang) => {
    setLang(nextLang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const renderLangSwitch = (extraClass = '') => (
    <div
      className={`device-switcher lang-switcher ${extraClass}`.trim()}
      role="group"
      aria-label={t.langSwitchAria}
    >
      <button
        type="button"
        className={`device-seg ${lang === 'de' ? 'active' : ''}`}
        onClick={() => handleSetLang('de')}
      >
        DE
      </button>
      <button
        type="button"
        className={`device-seg ${lang === 'en' ? 'active' : ''}`}
        onClick={() => handleSetLang('en')}
      >
        EN
      </button>
    </div>
  );

  // Subscribe to runtime state changes
  useEffect(() => {
    if (!runtime) return;
    return runtime.subscribe(() => setTick((t) => t + 1));
  }, [runtime]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => prevAppRef.current?.dispose();
  }, []);

  const persistMockDb = useCallback((rt: PowerAppRuntime) => {
    try {
      localStorage.setItem(mockDbStorageKey(rt.app.metadata.name), JSON.stringify(rt.dataSources));
    } catch {
      // ignore quota/private-mode errors
    }
  }, []);

  const openParsedMsapp = useCallback(async (buf: ArrayBuffer | Uint8Array | Blob | File, fileName: string) => {
    const parsed = await loadMsapp(buf, fileName);
    prevAppRef.current?.dispose();
    prevAppRef.current = parsed;

    const synth = synthesizeMockDatabase(parsed, DEFAULT_USER, { rowsPerTable: 8 });
    setRelations(synth.relations);

    // Restore previously saved Mock-DB edits for this app if present, merged with synthesized tables
    let initialTables = synth.tables;
    try {
      const saved = localStorage.getItem(mockDbStorageKey(parsed.metadata.name));
      if (saved) {
        const parsedSaved = JSON.parse(saved);
        if (parsedSaved && typeof parsedSaved === 'object') {
          initialTables = { ...synth.tables, ...parsedSaved };
        }
      }
    } catch {
      // ignore corrupted saved snapshot
    }

    const rt = new PowerAppRuntime(parsed, initialTables, DEFAULT_USER);
    rt.start();

    const isPhone =
      parsed.metadata.appType === 'Phone' ||
      (parsed.metadata.orientation === 'portrait' && parsed.metadata.width <= 750);
    const isTablet = !isPhone && (parsed.metadata.appType === 'Tablet' || parsed.metadata.width <= 1200);
    setDeviceMode(isPhone ? 'phone' : isTablet ? 'tablet' : 'desktop');
    setOrientation(parsed.metadata.orientation);
    setShowDeviceFrame(true);
    setRuntime(rt);
  }, []);

  const openMsappBuffer = useCallback(
    async (buf: ArrayBuffer | Uint8Array | Blob | File, fileName: string) => {
      setLoading(true);
      setError(null);
      try {
        const extracted = await extractMsappsFromArchive(buf, fileName);
        if (!extracted.directZip && extracted.entries.length > 1) {
          setPendingArchiveApps(extracted.entries);
          return;
        }
        if (!extracted.directZip && extracted.entries.length === 1) {
          await openParsedMsapp(extracted.entries[0].bytes, extracted.entries[0].name);
        } else {
          await openParsedMsapp(buf, fileName);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        if (msg.includes('FLOW_ONLY_ARCHIVE')) {
          setError(t.errFlowOnlyArchive);
        } else if (msg.includes('Keine gültige PowerApp')) {
          setError(t.errInvalidFile);
        } else {
          setError(msg || t.errLoadArchive);
        }
      } finally {
        setLoading(false);
      }
    },
    [openParsedMsapp, t.errFlowOnlyArchive, t.errInvalidFile, t.errLoadArchive]
  );

  const handleResetMockDb = useCallback(
    (rowsPerTable: number) => {
      if (!runtime) return;
      const synth = synthesizeMockDatabase(runtime.app, runtime.user, { rowsPerTable });
      setRelations(synth.relations);
      for (const [k, v] of Object.entries(synth.tables)) {
        runtime.setDataSourceRows(k, v);
      }
      runtime.start();
      try {
        localStorage.removeItem(mockDbStorageKey(runtime.app.metadata.name));
      } catch {
        // ignore
      }
    },
    [runtime]
  );

  const handleFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.msapp') && !file.name.toLowerCase().endsWith('.zip')) {
        setError(t.errInvalidFile);
        return;
      }
      openMsappBuffer(file, file.name);
    },
    [openMsappBuffer, t.errInvalidFile]
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const mockTableCount = runtime ? Object.keys(runtime.dataSources).length : 0;

  return (
    <div
      className="app-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".msapp,.zip"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {runtime && (
        <header className="topbar">
          <div className="topbar-left">
            {runtime.app.metadata.logoUrl ? (
              <img src={runtime.app.metadata.logoUrl} alt="" className="app-logo" />
            ) : (
              <div className="app-logo-placeholder">PA</div>
            )}
            <div className="app-title-group">
              <span className="app-title">{runtime.app.metadata.name}</span>
              <span className="app-dims">
                {runtime.app.metadata.width}×{runtime.app.metadata.height} · {runtime.app.screens.length}{' '}
                {t.screensSuffix}
              </span>
            </div>
          </div>

          <div className="topbar-center">
            <label className="screen-picker">
              <span>{t.screenLabel}</span>
              <select
                value={runtime.activeScreenName}
                onChange={(e) => runtime.navigateTo(e.target.value)}
              >
                {runtime.app.screens.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="device-switcher" role="group" aria-label={t.deviceAria}>
              <button
                type="button"
                className={`device-seg ${deviceMode === 'phone' ? 'active' : ''}`}
                onClick={() => {
                  setDeviceMode('phone');
                  setOrientation('portrait');
                }}
                title={t.devicePhoneTitle}
              >
                <Smartphone size={14} />
                <span>{t.devicePhone}</span>
              </button>
              <button
                type="button"
                className={`device-seg ${deviceMode === 'tablet' ? 'active' : ''}`}
                onClick={() => {
                  setDeviceMode('tablet');
                  setOrientation('landscape');
                }}
                title={t.deviceTabletTitle}
              >
                <Tablet size={14} />
                <span>{t.deviceTablet}</span>
              </button>
              <button
                type="button"
                className={`device-seg ${deviceMode === 'desktop' ? 'active' : ''}`}
                onClick={() => {
                  setDeviceMode('desktop');
                  setOrientation('landscape');
                }}
                title={t.deviceDesktopTitle}
              >
                <Monitor size={14} />
                <span>{t.deviceDesktop}</span>
              </button>
            </div>

            {deviceMode !== 'desktop' && (
              <button
                type="button"
                className="tool-btn"
                onClick={() => setOrientation((o) => (o === 'portrait' ? 'landscape' : 'portrait'))}
                title={orientation === 'portrait' ? t.rotateToLandscape : t.rotateToPortrait}
              >
                <RotateCw size={14} />
              </button>
            )}
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className={`tool-btn ${showDeviceFrame ? 'active' : ''}`}
              onClick={() => setShowDeviceFrame((v) => !v)}
              title={t.frameTitle}
            >
              <span>{t.frameLabel}</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => setScaleMode((m) => (m === 'fit' ? 'actual' : 'fit'))}
              title={scaleMode === 'fit' ? t.scaleToActualTitle : t.scaleToFitTitle}
            >
              {scaleMode === 'fit' ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
              <span>{scaleMode === 'fit' ? t.scaleFit : t.scaleActual}</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => runtime.start()}
              title={t.restartTitle}
            >
              <RotateCcw size={15} />
              <span>{t.restartLabel}</span>
            </button>
            {circularRefCount > 0 && (
              <button
                type="button"
                className="tool-btn danger"
                onClick={() => {
                  setDrawerTab('diagnostics');
                  setDrawerOpen(true);
                }}
                title={t.circularRefsBtnTitle}
              >
                <AlertCircle size={15} />
                <span>{t.circularRefsBtnLabel}</span>
                <span className="pill-badge danger">{circularRefCount}</span>
              </button>
            )}
            <button
              type="button"
              className={`tool-btn ${drawerOpen ? 'active' : ''}`}
              onClick={() => {
                if (!drawerOpen) setDrawerTab('data');
                setDrawerOpen((o) => !o);
              }}
              title={t.mockDbTitle}
            >
              <Database size={15} />
              <span>{t.mockDbLabel}</span>
              {mockTableCount > 0 && <span className="pill-badge">{mockTableCount}</span>}
            </button>
            <button
              type="button"
              className="tool-btn primary"
              onClick={() => fileInputRef.current?.click()}
              title={t.importTitle}
            >
              <FolderOpen size={15} />
              <span>{t.importLabel}</span>
            </button>
            {renderLangSwitch()}
          </div>
        </header>
      )}

      <main className="workspace-main">
        {!runtime ? (
          <div className={`landing ${dragOver ? 'drag-over' : ''}`}>
            <div className="landing-card">
              {renderLangSwitch('landing-lang-bar')}
              <div className="landing-icon">
                <Upload size={32} />
              </div>
              <h1>{t.landingTitle}</h1>
              <p>
                {t.landingDescBeforeMsapp}
                <code>.msapp</code>
                {t.landingDescBetween}
                <code>.zip</code>
                {t.landingDescAfterZip}
              </p>

              <div className="landing-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={loading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FolderOpen size={16} />
                  {loading ? t.landingLoading : t.landingChooseBtn}
                </button>
              </div>

              {error && <div className="error-banner">{error}</div>}

              <div className="landing-hints">
                <span>{t.landingHintLocal}</span>
                <span>•</span>
                <span>{t.landingHintDevices}</span>
                <span>•</span>
                <span>{t.landingHintMockDb}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="player-layout">
            <CanvasStage
              runtime={runtime}
              deviceMode={deviceMode}
              orientation={orientation}
              scaleMode={scaleMode}
              showDeviceFrame={showDeviceFrame}
              lang={lang}
            />
            {drawerOpen && (
              <DataDrawer
                runtime={runtime}
                relations={relations}
                compatReport={compatReport ?? undefined}
                activeTab={drawerTab}
                onTabChange={setDrawerTab}
                onSaveMockDb={() => persistMockDb(runtime)}
                onResetMockDb={handleResetMockDb}
                onClose={() => setDrawerOpen(false)}
                lang={lang}
              />
            )}
          </div>
        )}
      </main>

      {dragOver && runtime && (
        <div className="drop-overlay">
          <div className="drop-overlay-box">
            <Upload size={28} />
            <span>{t.dropOverlayText}</span>
          </div>
        </div>
      )}

      {pendingArchiveApps && (
        <div className="picker-modal-backdrop" onClick={() => setPendingArchiveApps(null)}>
          <div className="picker-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t.pickerTitle}</h2>
            <p>{t.pickerDesc}</p>
            <div className="picker-list">
              {pendingArchiveApps.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  className="picker-item"
                  onClick={async () => {
                    setPendingArchiveApps(null);
                    setLoading(true);
                    try {
                      await openParsedMsapp(entry.bytes, entry.name);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : t.errLoadApp);
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  <strong>{entry.name.replace(/\.msapp$/i, '')}</strong>
                  <span>{entry.path}</span>
                </button>
              ))}
            </div>
            <button type="button" className="btn-sm" onClick={() => setPendingArchiveApps(null)}>
              {t.pickerCancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
