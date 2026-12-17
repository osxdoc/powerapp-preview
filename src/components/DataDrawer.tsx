import React, { useMemo, useState } from 'react';
import { Activity, AlertCircle, CalendarClock, Database, Download, Gauge, Plus, RefreshCw, Terminal, Trash2, Upload, User, Wifi, X } from 'lucide-react';
import type { PowerAppRuntime } from '../engine/runtime';
import {
  createMockRowForSchema,
  synthesizeMockDatabase,
  type MockDbRelation,
} from '../mock/synthesizer';
import { analyzeAppCompatibility, type AppCompatibilityReport } from '../utils/diagnostics';
import { TRANSLATIONS, type Lang } from '../i18n';

export type DrawerTab = 'data' | 'runtime' | 'diagnostics';

interface DataDrawerProps {
  runtime: PowerAppRuntime;
  relations: MockDbRelation[];
  compatReport?: AppCompatibilityReport;
  activeTab?: DrawerTab;
  onTabChange?: (tab: DrawerTab) => void;
  onSaveMockDb: () => void;
  onResetMockDb: (rowsPerTable: number) => void;
  onClose: () => void;
  lang: Lang;
}

function parseCsvToRows(csvText: string): Record<string, unknown>[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      const v = vals[i] ?? '';
      if (v.toLowerCase() === 'true') rec[h] = true;
      else if (v.toLowerCase() === 'false') rec[h] = false;
      else rec[h] = v;
    });
    return rec;
  });
}

function formatCellValue(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    if (typeof obj.DisplayName === 'string') return obj.DisplayName;
    if (typeof obj.Value === 'string') return obj.Value;
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

function toDateTimeLocalValue(d: Date | null): string {
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const DataDrawer: React.FC<DataDrawerProps> = ({
  runtime,
  relations,
  compatReport: compatReportProp,
  activeTab,
  onTabChange,
  onSaveMockDb,
  onResetMockDb,
  onClose,
  lang,
}) => {
  const t = TRANSLATIONS[lang];
  const [localTab, setLocalTab] = useState<DrawerTab>(activeTab ?? 'data');
  const tab = activeTab ?? localTab;
  const setTab = (next: DrawerTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const dsNames = Object.keys(runtime.dataSources);
  const [selectedDs, setSelectedDs] = useState<string>(dsNames[0] || '');
  const [rowsPreset, setRowsPreset] = useState<number>(8);
  const [importError, setImportError] = useState<string | null>(null);
  const [userName, setUserName] = useState(runtime.user.FullName);
  const [userEmail, setUserEmail] = useState(runtime.user.Email);
  const [paramText, setParamText] = useState(() =>
    Object.entries(runtime.urlParams)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')
  );

  const computedCompat = useMemo(
    () => compatReportProp ?? analyzeAppCompatibility(runtime.app),
    [compatReportProp, runtime.app]
  );
  const compatReport = computedCompat;
  const issueCount =
    compatReport.circularReferences.length +
    compatReport.unknownControls.length +
    compatReport.unsupportedFunctions.length +
    runtime.runtimeErrors.length;

  const activeDs = dsNames.includes(selectedDs) ? selectedDs : dsNames[0] || '';
  const rows = activeDs ? runtime.dataSources[activeDs] || [] : [];
  const schema = runtime.app.dataSources.find((d) => d.name === activeDs);
  const cols =
    rows.length > 0
      ? Object.keys(rows[0]).filter((k) => !k.startsWith('__'))
      : (schema?.columns.map((c) => c.name) || []);

  const totalRows = dsNames.reduce((sum, n) => sum + (runtime.dataSources[n]?.length ?? 0), 0);

  const handleCellEdit = (rowIdx: number, col: string, rawVal: string | boolean) => {
    const next = rows.map((r, i) => {
      if (i !== rowIdx) return r;
      let parsed: unknown = rawVal;
      if (typeof rawVal === 'string') {
        if (typeof r[col] === 'boolean') parsed = rawVal.toLowerCase() === 'true';
        else if (typeof r[col] === 'number' && rawVal !== '' && !Number.isNaN(Number(rawVal))) parsed = Number(rawVal);
        else if (r[col] && typeof r[col] === 'object' && 'DisplayName' in (r[col] as any)) {
          parsed = { ...(r[col] as Record<string, unknown>), DisplayName: rawVal };
        }
      }
      return { ...r, [col]: parsed };
    });
    runtime.setDataSourceRows(activeDs, next);
    // Mirror live edits into collections copied from this DataSource
    for (const colRows of Object.values(runtime.collections)) {
      if (colRows.length === rows.length && colRows[rowIdx] && col in colRows[rowIdx]) {
        colRows[rowIdx][col] = next[rowIdx][col];
      }
    }
    runtime.notifyChange();
    onSaveMockDb();
  };

  const handleAddRow = () => {
    if (!activeDs) return;
    const newRow = createMockRowForSchema(schema, rows, runtime.user, activeDs);
    const next = [...rows, newRow];
    runtime.setDataSourceRows(activeDs, next);
    onSaveMockDb();
  };

  const handleDeleteRow = (rowIdx: number) => {
    if (!activeDs) return;
    const next = rows.filter((_, i) => i !== rowIdx);
    runtime.setDataSourceRows(activeDs, next);
    onSaveMockDb();
  };

  const handleExportDb = () => {
    const blob = new Blob([JSON.stringify(runtime.dataSources, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${runtime.app.metadata.name || 'powerapp'}-mockdb.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileImport = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const parsed = parseCsvToRows(text);
        runtime.setDataSourceRows(activeDs, parsed);
      } else {
        const json = JSON.parse(text);
        if (Array.isArray(json)) {
          runtime.setDataSourceRows(activeDs, json);
        } else if (Array.isArray(json?.value)) {
          runtime.setDataSourceRows(activeDs, json.value);
        } else if (json && typeof json === 'object') {
          // Multi-table Mock-DB JSON snapshot
          let importedAny = false;
          for (const [tblName, tblRows] of Object.entries(json)) {
            if (Array.isArray(tblRows)) {
              runtime.setDataSourceRows(tblName, tblRows as Record<string, unknown>[]);
              importedAny = true;
            }
          }
          if (!importedAny) throw new Error(t.errJsonShape);
        } else {
          throw new Error(t.errJsonInvalid);
        }
      }
      runtime.start();
      onSaveMockDb();
    } catch (e) {
      setImportError(e instanceof Error ? e.message : t.errImportFailed);
    }
  };

  const handleApplyUser = () => {
    const nextUser = { FullName: userName, Email: userEmail, Image: '' };
    runtime.setUser(nextUser);
    const fresh = synthesizeMockDatabase(runtime.app, nextUser, { rowsPerTable: rowsPreset });
    for (const [k, v] of Object.entries(fresh.tables)) {
      runtime.setDataSourceRows(k, v);
    }
    runtime.start();
    onSaveMockDb();
  };

  return (
    <aside className="data-drawer">
      <div className="drawer-header">
        <div className="drawer-tabs">
          <button
            type="button"
            className={`drawer-tab ${tab === 'data' ? 'active' : ''}`}
            onClick={() => setTab('data')}
          >
            <Database size={14} /> {t.tabMockDb}
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'runtime' ? 'active' : ''}`}
            onClick={() => setTab('runtime')}
          >
            <Terminal size={14} /> {t.tabRuntime}
            {runtime.connectorLogs.length > 0 && (
              <span className="pill-badge">{runtime.connectorLogs.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`drawer-tab ${tab === 'diagnostics' ? 'active' : ''}`}
            onClick={() => setTab('diagnostics')}
          >
            <Activity size={14} /> {t.tabDiagnose}
            {issueCount > 0 && (
              <span className={`pill-badge ${compatReport.circularReferences.length > 0 ? 'danger' : 'warn'}`}>
                {issueCount}
              </span>
            )}
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} title={t.closeTitle}>
          <X size={16} />
        </button>
      </div>

      {tab === 'data' ? (
        <div className="drawer-body">
          <section className="mockdb-summary">
            <div className="mockdb-stats">
              <strong>{t.mockDbSummaryTitle}</strong>
              <span>
                {dsNames.length} {t.tablesWord} · {totalRows} {t.rowsWord}
                {relations.length > 0
                  ? ` · ${relations.length} ${relations.length === 1 ? t.relationSingular : t.relationPlural}`
                  : ''}
              </span>
            </div>
            <div className="mockdb-controls">
              <select
                value={rowsPreset}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setRowsPreset(n);
                  onResetMockDb(n);
                }}
                title={t.rowsPresetTitle}
              >
                <option value={5}>{t.presetCompact}</option>
                <option value={8}>{t.presetStandard}</option>
                <option value={18}>{t.presetLarge}</option>
              </select>
              <button
                type="button"
                className="btn-sm"
                onClick={() => onResetMockDb(rowsPreset)}
                title={t.regenTitle}
              >
                <RefreshCw size={12} /> {t.regenLabel}
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={handleExportDb}
                title={t.exportTitle}
              >
                <Download size={12} /> {t.exportLabel}
              </button>
            </div>
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">
              <User size={13} /> {t.mockUserTitle} (<code>User()</code>)
            </div>
            <div className="user-form">
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder={t.userFullNamePlaceholder}
              />
              <input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder={t.userEmailPlaceholder}
              />
              <button type="button" className="btn-sm" onClick={handleApplyUser}>
                {t.applyAndRestart}
              </button>
            </div>
          </section>

          <section className="drawer-card flex-grow">
            <div className="ds-toolbar">
              <select value={activeDs} onChange={(e) => setSelectedDs(e.target.value)}>
                {dsNames.map((n) => (
                  <option key={n} value={n}>
                    {n} ({runtime.dataSources[n]?.length ?? 0})
                  </option>
                ))}
              </select>

              <button type="button" className="btn-sm" onClick={handleAddRow} title={t.addRowTitle}>
                <Plus size={13} /> {t.addRowLabel}
              </button>

              <label className="btn-sm file-btn" title={t.importFileTitle}>
                <Upload size={13} /> {t.importLabel}
                <input
                  type="file"
                  accept=".json,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileImport(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {importError && <div className="error-banner">{importError}</div>}

            {rows.length === 0 ? (
              <div className="muted-empty">
                {t.emptySourcePrefix} {activeDs || t.emptySourceFallback}.
              </div>
            ) : (
              <div className="mock-table-wrap">
                <table className="mock-table">
                  <thead>
                    <tr>
                      <th className="col-action" />
                      {cols.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, rIdx) => (
                      <tr key={rIdx}>
                        <td className="col-action">
                          <button
                            type="button"
                            className="row-del-btn"
                            onClick={() => handleDeleteRow(rIdx)}
                            title={t.deleteRowTitle}
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                        {cols.map((c) => (
                          <td key={c}>
                            {typeof r[c] === 'boolean' ? (
                              <input
                                type="checkbox"
                                className="cell-checkbox"
                                checked={Boolean(r[c])}
                                onChange={(e) => handleCellEdit(rIdx, c, e.target.checked)}
                              />
                            ) : (
                              <input
                                type="text"
                                value={formatCellValue(r[c])}
                                onChange={(e) => handleCellEdit(rIdx, c, e.target.value)}
                              />
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : tab === 'runtime' ? (
        <div className="drawer-body">
          <section className="drawer-card">
            <div className="drawer-card-title">
              {t.connectorCallsTitle} ({runtime.connectorLogs.length})
            </div>
            {runtime.connectorLogs.length === 0 ? (
              <div className="muted-empty">{t.noConnectorCalls}</div>
            ) : (
              <div className="log-list">
                {runtime.connectorLogs
                  .slice()
                  .reverse()
                  .map((entry) => (
                    <div key={entry.id} className="log-item">
                      <strong>
                        {entry.connector}.{entry.action}
                      </strong>
                      <code>{JSON.stringify(entry.args)}</code>
                    </div>
                  ))}
              </div>
            )}
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">
              {t.screenContextTitle} (<code>{runtime.activeScreenName}</code>)
            </div>
            <pre className="json-pre">{JSON.stringify(runtime.getScreenContext(), null, 2)}</pre>
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">
              {t.globalVarsTitle} (<code>Set</code>)
            </div>
            <pre className="json-pre">{JSON.stringify(runtime.globals, null, 2)}</pre>
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">{t.collectionsTitle}</div>
            <ul className="col-summary">
              {Object.entries(runtime.collections).map(([k, v]) => (
                <li key={k}>
                  <code>{k}</code> <span>{v.length} {t.rowsWord}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <div className="drawer-body">
          <section className="drawer-card">
            <div className="drawer-card-title">
              <CalendarClock size={13} /> {t.clockTitle} (<code>Now()</code> / <code>Today()</code>)
            </div>
            <div className="date-input-row">
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(runtime.simulatedNow)}
                onChange={(e) => {
                  const val = e.target.value;
                  runtime.setSimulatedNow(val ? new Date(val) : null);
                }}
              />
              <button
                type="button"
                className="btn-sm"
                onClick={() => runtime.setSimulatedNow(null)}
                title={t.realtimeTitle}
              >
                {t.realtimeLabel}
              </button>
            </div>
            {runtime.detectedDateTriggers.length > 0 && (
              <div className="trigger-list">
                {runtime.detectedDateTriggers.map((dt) => (
                  <div key={dt.isoDate} className="trigger-row">
                    <div className="trigger-info">
                      <strong>{t.triggerLabel} {dt.label}</strong>
                      <span>
                        {dt.controlName}.{dt.property}
                      </span>
                    </div>
                    <div className="trigger-actions">
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() => runtime.setSimulatedNow(new Date(dt.year, dt.month - 1, dt.day - 1, 12, 0))}
                      >
                        {t.beforeDatePrefix} {dt.label}
                      </button>
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() => runtime.setSimulatedNow(new Date(dt.year, dt.month - 1, dt.day, 12, 0))}
                      >
                        {t.fromDatePrefix} {dt.label}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {runtime.detectedThresholds.length > 0 && (
            <section className="drawer-card">
              <div className="drawer-card-title">
                <Gauge size={13} /> {t.thresholdsTitle} ({runtime.detectedThresholds.length})
              </div>
              <label className="env-toggle">
                <input
                  type="checkbox"
                  checked={runtime.autoSatisfyThresholds}
                  onChange={(e) => runtime.setAutoSatisfyThresholds(e.target.checked)}
                />
                <span>{t.autoSatisfyThresholds}</span>
              </label>
              <div className="trigger-list">
                {runtime.detectedThresholds.map((th) => {
                  const curVal =
                    typeof runtime.globals[th.variable] === 'number'
                      ? (runtime.globals[th.variable] as number)
                      : th.healthyValue;
                  const rawTrigger = runtime.rawThresholdValues[th.variable] ?? th.triggerValue;
                  return (
                    <div key={th.variable} className="trigger-row">
                      <div className="trigger-info">
                        <strong>
                          <code>{th.variable}</code> {th.operator} {th.threshold}
                        </strong>
                        <span>
                          {th.controlName}.{th.property}
                        </span>
                      </div>
                      <div className="trigger-actions">
                        <input
                          type="number"
                          className="threshold-num"
                          value={curVal}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (Number.isFinite(n)) runtime.setVariableOverride(th.variable, n);
                          }}
                        />
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => runtime.setVariableOverride(th.variable, th.healthyValue)}
                          title={t.setHealthyTitle(th.healthyValue)}
                        >
                          OK ({th.healthyValue})
                        </button>
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => runtime.setVariableOverride(th.variable, rawTrigger)}
                          title={t.triggerAlertTitle(rawTrigger)}
                        >
                          {t.triggerBtnPrefix} ({rawTrigger})
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="drawer-card">
            <div className="drawer-card-title">
              <Wifi size={13} /> {t.environmentTitle} (<code>Connection</code> &amp; <code>Param()</code>)
            </div>
            <label className="env-toggle">
              <input
                type="checkbox"
                checked={runtime.isConnected}
                onChange={(e) => runtime.setConnected(e.target.checked)}
              />
              <span>
                <code>Connection.Connected</code> = {runtime.isConnected ? t.onlineSuffix : t.offlineSuffix}
              </span>
            </label>
            <textarea
              className="param-textarea"
              rows={3}
              value={paramText}
              onChange={(e) => setParamText(e.target.value)}
              placeholder={t.paramPlaceholder}
            />
            <button
              type="button"
              className="btn-sm"
              onClick={() => {
                const next: Record<string, string> = {};
                for (const line of paramText.split('\n')) {
                  const idx = line.indexOf('=');
                  if (idx > 0) {
                    next[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
                  }
                }
                runtime.setUrlParams(next);
                runtime.start();
              }}
            >
              {t.applyParamsAndRestart}
            </button>
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">{t.compatTitle}</div>
            <div className="diag-stats">
              <span>{compatReport.totalControls} {t.controlsWord}</span>
              <span>·</span>
              <span>{compatReport.totalFormulas} {t.formulasWord}</span>
            </div>

            <div className="diag-sub">{t.circularRefsTitle} ({compatReport.circularReferences.length})</div>
            {compatReport.circularReferences.length === 0 ? (
              <div className="diag-ok">{t.noCircularRefs}</div>
            ) : (
              <div className="diag-error-list">
                <div className="diag-error-hint">{t.circularRefsHint}</div>
                {compatReport.circularReferences.map((cycle, idx) => (
                  <div key={idx} className="diag-error">
                    <div className="diag-error-head">
                      <AlertCircle size={13} />
                      <strong>{cycle.screen}</strong>
                      <span>({cycle.properties.length})</span>
                    </div>
                    <div className="diag-cycle-props">
                      {cycle.properties.join(' ↔ ')}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="diag-sub">{t.unknownControlsTitle} ({compatReport.unknownControls.length})</div>
            {compatReport.unknownControls.length === 0 ? (
              <div className="diag-ok">{t.allControlsSupported}</div>
            ) : (
              <ul className="col-summary">
                {compatReport.unknownControls.map((c) => (
                  <li key={c.name}>
                    <code>{c.name}</code> <span>{c.templateName}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="diag-sub">{t.unsupportedFunctionsTitle} ({compatReport.unsupportedFunctions.length})</div>
            {compatReport.unsupportedFunctions.length === 0 ? (
              <div className="diag-ok">{t.allFunctionsSupported}</div>
            ) : (
              <ul className="col-summary">
                {compatReport.unsupportedFunctions.map((f) => (
                  <li key={f.name}>
                    <code>{f.name}()</code> <span>{f.count}×</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="drawer-card">
            <div className="drawer-card-title">{t.runtimeErrorsTitle} ({runtime.runtimeErrors.length})</div>
            {runtime.runtimeErrors.length === 0 ? (
              <div className="diag-ok">{t.noRuntimeErrors}</div>
            ) : (
              <div className="log-list">
                {runtime.runtimeErrors.map((err, i) => (
                  <div key={i} className="log-item">
                    <strong>{err.source}</strong>
                    <code>{err.message}</code>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
};
