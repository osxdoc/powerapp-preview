import type { ControlNode, ParsedApp } from '../msapp/types';
import type { AstNode } from './ast';
import { parsePowerFx } from './parser';
import { buildModernTheme, fadeColor, isColor, makeColor, parseColorString, POWER_APPS_ENUMS } from './enums';
import { extractAppTriggers, type DateTrigger, type ThresholdTrigger } from '../utils/triggers';

export interface MockUser {
  FullName: string;
  Email: string;
  Image: string;
}

export interface AppNotification {
  id: number;
  message: string;
  type: 'information' | 'success' | 'warning' | 'error';
  timeout: number;
  timestamp: number;
}

export interface ConnectorLogEntry {
  id: number;
  connector: string;
  action: string;
  args: unknown[];
  timestamp: number;
}

export interface RuntimeErrorEntry {
  source: string;
  message: string;
  timestamp: number;
}

export interface EvalScope {
  selfControl?: ControlNode;
  parentControl?: ControlNode;
  componentInstance?: ControlNode;
  componentDefName?: string;
  thisItem?: Record<string, unknown>;
  thisRecord?: Record<string, unknown>;
  recordStack?: Record<string, unknown>[];
  aliases?: Record<string, unknown>;
  locals?: Record<string, unknown>;
  templateWidth?: number;
  templateHeight?: number;
  parentWidth?: number;
  isSelected?: boolean;
}

export const SUPPORTED_FUNCTIONS: ReadonlySet<string> = new Set([
  'set', 'updatecontext', 'navigate', 'back', 'select', 'reset', 'notify', 'refresh', 'setfocus', 'exit', 'trace',
  'launch', 'concurrent', 'newform', 'editform', 'viewform', 'resetform', 'submitform',
  'copy', 'download', 'requesthide', 'relate', 'unrelate', 'astype', 'istype',
  'if', 'switch', 'and', 'or', 'not', 'blank', 'isblank', 'isempty', 'coalesce', 'iferror', 'iserror',
  'isblankorerror', 'errors', 'with', 'user', 'param', 'language', 'isnumeric', 'datasourceinfo', 'validate',
  'savedata', 'loaddata', 'cleardata', 'guid',
  'clear', 'clearcollect', 'collect', 'defaults', 'patch', 'remove', 'removeif', 'update', 'updateif',
  'filter', 'search', 'lookup', 'groupby', 'ungroup', 'sort', 'sortbycolumns', 'first', 'last', 'firstn', 'lastn',
  'index', 'countrows', 'countif', 'counta', 'distinct', 'forall', 'addcolumns', 'renamecolumns', 'showcolumns',
  'dropcolumns', 'table', 'sequence', 'shuffle', 'choices', 'sum', 'average', 'min', 'max',
  'concatenate', 'concat', 'split', 'lower', 'upper', 'proper', 'trim', 'trimends', 'len', 'left', 'right', 'mid',
  'replace', 'substitute', 'startswith', 'endswith', 'find', 'ismatch', 'match', 'matchall', 'text', 'value', 'char',
  'unichar', 'encodeurl', 'plaintext', 'json', 'parsejson',
  'abs', 'round', 'roundup', 'rounddown', 'int', 'trunc', 'mod', 'sqrt', 'power', 'exp',
  'sin', 'cos', 'tan', 'cot', 'asin', 'acos', 'atan', 'atan2', 'degrees', 'radians', 'hex2dec', 'dec2hex',
  'rand', 'randbetween', 'pi',
  'now', 'today', 'date', 'time', 'datetime', 'timezoneoffset', 'datediff', 'datevalue', 'datetimevalue',
  'year', 'month', 'day', 'weekday', 'hour', 'minute', 'second', 'istoday', 'edate', 'eomonth', 'dateadd',
  'rgba', 'colorvalue', 'colorfade',
]);

function pushRecordScope(scope: EvalScope, row: Record<string, unknown>, extra?: Partial<EvalScope>): EvalScope {
  const prevStack = scope.recordStack ?? (scope.thisRecord ? [scope.thisRecord] : []);
  return {
    ...scope,
    ...extra,
    thisRecord: row,
    recordStack: [row, ...prevStack],
  };
}

export interface ControlLiveState {
  text?: string;
  value?: unknown;
  checked?: boolean;
  selected?: Record<string, unknown> | null;
  selectedItems?: Record<string, unknown>[];
  selectedDate?: Date | null;
  allItems?: Record<string, unknown>[];
  media?: string;
  attachments?: { Name: string; Value: string }[];
}

function getFieldCI(obj: Record<string, unknown>, key: string): unknown {
  if (key in obj) return obj[key];
  const low = key.toLowerCase();
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase() === low) return obj[k];
  }
  return undefined;
}

function hasFieldCI(obj: Record<string, unknown>, key: string): boolean {
  if (key in obj) return true;
  const low = key.toLowerCase();
  return Object.keys(obj).some((k) => k.toLowerCase() === low);
}

export function isBlankValue(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

export function toNumber(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : 0;
  if (typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    if ('Value' in rec) return toNumber(rec.Value);
    return 0;
  }
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const STRING_UNWRAP_KEYS = ['Value', 'Url', 'Full', 'Large', 'DisplayName', 'Title', 'Name', 'Text', 'Email', 'Label'] as const;

export function toStringVal(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isNaN(v) ? '' : String(v);
  if (typeof v === 'boolean') return String(v);
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : formatDatePowerFx(v, 'dd.mm.yyyy hh:mm');
  if (isColor(v)) return `rgba(${v.r}, ${v.g}, ${v.b}, ${v.a})`;
  if (Array.isArray(v)) return '';
  if (typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    for (const key of STRING_UNWRAP_KEYS) {
      if (key in rec) {
        const inner = rec[key];
        if (inner !== null && inner !== undefined && (typeof inner !== 'object' || inner instanceof Date)) {
          return toStringVal(inner);
        }
      }
    }
    return '';
  }
  return String(v);
}

function toValidDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (isBlankValue(v)) return null;
  const s = toStringVal(v).trim();
  if (!s) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') : s;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : new Date(ms);
}

export function toBool(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  if (typeof v === 'string') {
    const low = v.trim().toLowerCase();
    if (low === 'false' || low === '0') return false;
  }
  return true;
}

function formatDatePowerFx(d: Date, fmt: string): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  if (!fmt) return d.toLocaleString();
  const low = fmt.toLowerCase();
  if (low === 'shortdate') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  if (low === 'longdate') return d.toLocaleDateString(undefined, { dateStyle: 'long' });
  if (low === 'shortdatetime') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (low === 'longdatetime') return d.toLocaleString();
  if (low === 'utc') return d.toISOString();

  // Distinguish month (mm before/around dd/yy) vs minute (mm after hh:)
  let out = fmt;
  out = out.replace(/yyyy/gi, String(d.getFullYear()));
  out = out.replace(/yy/gi, String(d.getFullYear()).slice(-2));
  out = out.replace(/dd/gi, pad(d.getDate()));
  out = out.replace(/hh/gi, pad(d.getHours()));
  out = out.replace(/ss/gi, pad(d.getSeconds()));
  // Handle :mm as minutes first, then remaining mm as month
  out = out.replace(/:mm/gi, `:${pad(d.getMinutes())}`);
  out = out.replace(/mm/g, pad(d.getMonth() + 1));
  out = out.replace(/MM/g, pad(d.getMonth() + 1));
  out = out.replace(/\[$-.*?\]/g, '');
  return out;
}

function extractColumnName(node: AstNode, evalFn: (n: AstNode) => unknown): string {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'String') return node.value;
  return toStringVal(evalFn(node));
}

function powerFxEquals(a: unknown, b: unknown): boolean {
  if (isBlankValue(a) && isBlankValue(b)) return true;
  if (typeof a === 'string' && typeof b === 'string') {
    return a.toLowerCase() === b.toLowerCase();
  }
  if (typeof a === 'number' || typeof b === 'number') {
    if (isBlankValue(a) || isBlankValue(b)) return false;
    return toNumber(a) === toNumber(b);
  }
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return toBool(a) === toBool(b);
  }
  if (isColor(a) && isColor(b)) {
    return a.r === b.r && a.g === b.g && a.b === b.b && Math.abs(a.a - b.a) < 0.01;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if ('__screenName' in (a as any) && '__screenName' in (b as any)) {
      return (a as any).__screenName === (b as any).__screenName;
    }
    if ('__control' in (a as any) && '__control' in (b as any)) {
      return (a as any).__control?.name === (b as any).__control?.name;
    }
  }
  return a === b;
}

function isIsoDateString(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2})/.test(v);
}

function toComparableNumber(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  if (isIsoDateString(v)) {
    const ms = Date.parse(v);
    if (!Number.isNaN(ms)) return ms;
  }
  return toNumber(v);
}

function unwrapAs(arg: AstNode | undefined): { expr: AstNode | undefined; alias?: string } {
  if (arg?.type === 'As') return { expr: arg.expr, alias: arg.alias };
  return { expr: arg };
}

function parseAppFormulas(formulasScript: string): {
  namedFormulas: Record<string, AstNode>;
  userFunctions: Record<string, { params: string[]; body: AstNode }>;
} {
  const namedFormulas: Record<string, AstNode> = {};
  const userFunctions: Record<string, { params: string[]; body: AstNode }> = {};
  if (!formulasScript || !formulasScript.trim()) return { namedFormulas, userFunctions };

  // Split top-level ';' statements outside strings/parens so UDFs with `: Type` don't confuse the expression parser
  const stmts: string[] = [];
  let cur = '';
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < formulasScript.length; i++) {
    const ch = formulasScript[i];
    if (ch === '"') {
      inStr = !inStr;
      cur += ch;
      continue;
    }
    if (!inStr) {
      if (ch === '(' || ch === '{' || ch === '[') depth++;
      else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
      else if (ch === ';' && depth === 0) {
        if (cur.trim()) stmts.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) stmts.push(cur.trim());

  const udfRegex = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*(?::\s*[A-Za-z_][A-Za-z0-9_]*)?\s*=\s*([\s\S]+)$/;
  for (const raw of stmts) {
    // Strip leading // comments
    const cleaned = raw.replace(/^\s*\/\/[^\n]*\n/gm, '').trim();
    const m = cleaned.match(udfRegex);
    if (m) {
      const fnName = m[1].toLowerCase();
      const params = m[2]
        .split(',')
        .map((p) => p.trim().split(':')[0].trim())
        .filter(Boolean);
      try {
        userFunctions[fnName] = { params, body: parsePowerFx(m[3]) };
      } catch {
        // ignore unparseable UDF body
      }
      continue;
    }
    try {
      const ast = parsePowerFx(cleaned);
      if (ast.type === 'Binary' && ast.op === '=' && ast.left.type === 'Identifier') {
        namedFormulas[ast.left.name] = ast.right;
      }
    } catch {
      // ignore unparseable named formula
    }
  }
  return { namedFormulas, userFunctions };
}
function toRecordRow(item: unknown): Record<string, unknown> {
  if (item && typeof item === 'object' && !Array.isArray(item) && !isColor(item) && !(item instanceof Date)) {
    return { ...(item as Record<string, unknown>) };
  }
  return { Value: item };
}

function stripBinaryStrings(val: unknown): unknown {
  if (typeof val === 'string') {
    return val.startsWith('data:') || val.startsWith('blob:') ? undefined : val;
  }
  if (Array.isArray(val)) return val.map(stripBinaryStrings);
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      const cleaned = stripBinaryStrings(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }
  return val;
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface ConnectorShape {
  unwrapValue: boolean;
  fields: string[];
}

function collectRecordFieldsFromAst(node: AstNode, out: Set<string>): void {
  if (out.size >= 12) return;
  switch (node.type) {
    case 'Member':
      if (node.object.type === 'Identifier' && (node.object.name === 'ThisItem' || node.object.name === 'ThisRecord')) {
        out.add(node.property);
      } else {
        collectRecordFieldsFromAst(node.object, out);
      }
      break;
    case 'Unary':
    case 'Percent':
      collectRecordFieldsFromAst(node.operand, out);
      break;
    case 'Binary':
      collectRecordFieldsFromAst(node.left, out);
      collectRecordFieldsFromAst(node.right, out);
      break;
    case 'Call':
      collectRecordFieldsFromAst(node.callee, out);
      for (const a of node.args) collectRecordFieldsFromAst(a, out);
      break;
    case 'Record':
      for (const e of node.entries) collectRecordFieldsFromAst(e.value, out);
      break;
    case 'Table':
      for (const it of node.items) collectRecordFieldsFromAst(it, out);
      break;
    case 'As':
      collectRecordFieldsFromAst(node.expr, out);
      break;
    case 'Sequence':
      for (const s of node.statements) collectRecordFieldsFromAst(s, out);
      break;
  }
}

function extractConnectorCallKey(node: AstNode): { key: string; unwrapValue: boolean } | null {
  let target = node;
  let unwrapValue = false;
  if (node.type === 'Member' && node.property.toLowerCase() === 'value') {
    target = node.object;
    unwrapValue = true;
  }
  if (
    target.type === 'Call' &&
    target.callee.type === 'Member' &&
    target.callee.object.type === 'Identifier'
  ) {
    return {
      key: `${target.callee.object.name.toLowerCase()}.${target.callee.property.toLowerCase()}`,
      unwrapValue,
    };
  }
  return null;
}

function analyzeConnectorShapes(app: ParsedApp): Map<string, ConnectorShape> {
  const shapes = new Map<string, { unwrapValue: boolean; fields: Set<string> }>();
  const ensure = (key: string) => {
    let s = shapes.get(key);
    if (!s) {
      s = { unwrapValue: false, fields: new Set<string>() };
      shapes.set(key, s);
    }
    return s;
  };
  const colToConnectorKey = new Map<string, string>();

  const walk = (node: AstNode, parent: AstNode | null, galleryFields: Set<string> | null) => {
    if (
      node.type === 'Call' &&
      node.callee.type === 'Member' &&
      node.callee.object.type === 'Identifier'
    ) {
      const key = `${node.callee.object.name.toLowerCase()}.${node.callee.property.toLowerCase()}`;
      const shape = ensure(key);
      if (parent && parent.type === 'Member' && parent.object === node && parent.property.toLowerCase() === 'value') {
        shape.unwrapValue = true;
      }
      if (galleryFields) {
        for (const f of galleryFields) {
          if (shape.fields.size < 12) shape.fields.add(f);
        }
      }
    }
    if (
      node.type === 'Call' &&
      node.callee.type === 'Identifier' &&
      (node.callee.name.toLowerCase() === 'clearcollect' || node.callee.name.toLowerCase() === 'collect') &&
      node.args.length >= 2 &&
      node.args[0].type === 'Identifier'
    ) {
      const conn = extractConnectorCallKey(node.args[1]);
      if (conn) {
        const s = ensure(conn.key);
        if (conn.unwrapValue) s.unwrapValue = true;
        colToConnectorKey.set(node.args[0].name.toLowerCase(), conn.key);
      }
    }

    switch (node.type) {
      case 'Unary':
      case 'Percent':
        walk(node.operand, node, galleryFields);
        break;
      case 'Binary':
        walk(node.left, node, galleryFields);
        walk(node.right, node, galleryFields);
        break;
      case 'Member':
        walk(node.object, node, galleryFields);
        break;
      case 'Call':
        walk(node.callee, node, galleryFields);
        for (const a of node.args) walk(a, node, galleryFields);
        break;
      case 'Record':
        for (const e of node.entries) walk(e.value, node, galleryFields);
        break;
      case 'Table':
        for (const it of node.items) walk(it, node, galleryFields);
        break;
      case 'As':
        walk(node.expr, node, galleryFields);
        break;
      case 'Sequence':
        for (const s of node.statements) walk(s, node, galleryFields);
        break;
    }
  };

  const collectGalleryFields = (gal: ControlNode): Set<string> => {
    const fields = new Set<string>();
    const visitCh = (c: ControlNode) => {
      for (const sc of Object.values(c.rules || {})) {
        if (!sc) continue;
        try {
          collectRecordFieldsFromAst(parsePowerFx(sc), fields);
        } catch {
          // ignore
        }
      }
      for (const ch of c.children || []) visitCh(ch);
    };
    for (const ch of gal.children || []) visitCh(ch);
    return fields;
  };

  const seen = new Set<ControlNode>();
  const galleries: { ctrl: ControlNode; fields: Set<string> }[] = [];
  const visitCtrl = (ctrl: ControlNode) => {
    if (!ctrl || seen.has(ctrl)) return;
    seen.add(ctrl);
    const isGal = ctrl.templateName.toLowerCase() === 'gallery';
    const galFields = isGal ? collectGalleryFields(ctrl) : null;
    if (isGal && galFields) galleries.push({ ctrl, fields: galFields });
    for (const [prop, sc] of Object.entries(ctrl.rules || {})) {
      if (!sc || !sc.trim() || (ctrl.templateName === 'appinfo' && prop === 'Formulas')) continue;
      try {
        walk(parsePowerFx(sc), null, prop === 'Items' ? galFields : null);
      } catch {
        // ignore
      }
    }
    for (const ch of ctrl.children || []) visitCtrl(ch);
  };
  if (app.appControl) visitCtrl(app.appControl);
  for (const scr of app.screens) visitCtrl(scr);
  for (const comp of Object.values(app.components || {})) visitCtrl(comp);

  // Second pass: copy gallery fields to connector keys that populate a collection bound to that gallery
  for (const { ctrl, fields } of galleries) {
    const itemsRule = ctrl.rules?.Items?.trim();
    if (!itemsRule) continue;
    const lower = itemsRule.toLowerCase();
    for (const [colName, connKey] of colToConnectorKey.entries()) {
      if (lower.includes(colName)) {
        const s = ensure(connKey);
        for (const f of fields) {
          if (s.fields.size < 12) s.fields.add(f);
        }
      }
    }
  }

  const out = new Map<string, ConnectorShape>();
  for (const [k, v] of shapes.entries()) {
    out.set(k, { unwrapValue: v.unwrapValue, fields: Array.from(v.fields) });
  }
  return out;
}

export class PowerAppRuntime {
  readonly app: ParsedApp;
  user: MockUser;
  globals: Record<string, unknown> = {};
  screenContexts: Record<string, Record<string, unknown>> = {};
  collections: Record<string, Record<string, unknown>[]> = {};
  dataSources: Record<string, Record<string, unknown>[]> = {};
  controlStates: Record<string, ControlLiveState> = {};
  activeScreenName: string;
  viewportWidth: number;
  viewportHeight: number;
  history: string[] = [];
  notifications: AppNotification[] = [];
  connectorLogs: ConnectorLogEntry[] = [];
  lastErrors: Record<string, { Message: string }[]> = {};
  formModes: Record<string, 0 | 1 | 2> = {};
  formLastSubmit: Record<string, Record<string, unknown>> = {};
  urlParams: Record<string, string> = {};
  isConnected = true;
  simulatedNow: Date | null = null;
  autoSatisfyThresholds = true;
  variableOverrides: Record<string, number> = {};
  rawThresholdValues: Record<string, number> = {};
  detectedThresholds: ThresholdTrigger[] = [];
  detectedDateTriggers: DateTrigger[] = [];
  runtimeErrors: RuntimeErrorEntry[] = [];
  version = 0;

  private listeners = new Set<() => void>();
  private nextNotifId = 1;
  private nextLogId = 1;
  private propCache = new Map<string, unknown>();
  private evaluatingKeys = new Set<string>();
  private serviceConnectorNames = new Set<string>();
  private namedFormulas: Record<string, AstNode> = {};
  private userFunctions: Record<string, { params: string[]; body: AstNode }> = {};
  private displayNameToInternal = new Map<string, string>();
  private savedDataMemory: Record<string, string> = {};
  private formSubmitted = new Set<string>();
  private connectorShapes = new Map<string, ConnectorShape>();
  private activeModernTheme: any;

  constructor(app: ParsedApp, initialDataSources: Record<string, Record<string, unknown>[]>, user?: MockUser) {
    this.app = app;
    this.user = user || {
      FullName: 'Max Mustermann',
      Email: 'max.mustermann@example.com',
      Image: '',
    };

    if (typeof window !== 'undefined' && window.location?.search) {
      this.urlParams = Object.fromEntries(new URLSearchParams(window.location.search));
    }

    // Parse App.Formulas (Power Apps Named Formulas + UDFs)
    const formulasRule = app.appControl?.rules['Formulas'];
    if (formulasRule) {
      const parsed = parseAppFormulas(formulasRule);
      this.namedFormulas = parsed.namedFormulas;
      this.userFunctions = parsed.userFunctions;
    }

    // Build SharePoint / Dataverse localized displayName -> internal column name fallback map (e.g. "Erstellt" -> "Created")
    for (const ds of app.dataSources) {
      for (const col of ds.columns) {
        if (col.displayName && col.displayName.toLowerCase() !== col.name.toLowerCase()) {
          this.displayNameToInternal.set(col.displayName.toLowerCase(), col.name);
        }
      }
    }

    // Resolve App.Theme from ModernThemes.json or built-in theme name
    const mtName = app.theme.modernThemeName;
    const mtPrimary = app.theme.modernPrimaryColor ? parseColorString(app.theme.modernPrimaryColor) : null;
    if (mtPrimary) {
      this.activeModernTheme = buildModernTheme(mtName || 'CustomModernTheme', mtPrimary);
    } else if (mtName && mtName in POWER_APPS_ENUMS) {
      this.activeModernTheme = POWER_APPS_ENUMS[mtName];
    } else {
      this.activeModernTheme = POWER_APPS_ENUMS.PowerAppsTheme;
    }

    // Pre-analyze connector return shapes and consumed fields for smarter mock responses
    this.connectorShapes = analyzeConnectorShapes(app);

    // Clone initial mock data sources
    for (const [k, rows] of Object.entries(initialDataSources)) {
      this.dataSources[k] = rows.map((r) => ({ ...r }));
    }
    for (const ds of app.dataSources) {
      if (ds.type === 'ServiceInfo') {
        this.serviceConnectorNames.add(ds.name);
      } else if (!(ds.name in this.dataSources)) {
        this.dataSources[ds.name] = ds.staticRows ? ds.staticRows.map((r) => ({ ...r })) : [];
      }
    }

    this.activeScreenName = app.screens[0]?.name || '';
    this.viewportWidth = app.metadata.width;
    this.viewportHeight = app.metadata.height;

    const triggers = extractAppTriggers(app);
    this.detectedThresholds = triggers.thresholds;
    this.detectedDateTriggers = triggers.dateTriggers;
  }

  setViewportSize(width: number, height: number): void {
    if (this.viewportWidth === width && this.viewportHeight === height) return;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.invalidateAndNotify();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private invalidateAndNotify(): void {
    this.version++;
    this.propCache.clear();
    for (const fn of this.listeners) fn();
  }

  /** Trigger re-render (e.g. after editing mock data externally). */
  notifyChange(): void {
    this.invalidateAndNotify();
  }

  /** Replace a DataSource's rows and optionally re-sync collections. */
  setDataSourceRows(name: string, rows: Record<string, unknown>[]): void {
    this.dataSources[name] = rows.map((r) => ({ ...r }));
    this.invalidateAndNotify();
  }

  setUser(user: MockUser): void {
    this.user = { ...user };
    this.invalidateAndNotify();
  }

  setUrlParams(params: Record<string, string>): void {
    this.urlParams = { ...params };
    this.invalidateAndNotify();
  }

  setConnected(connected: boolean): void {
    this.isConnected = connected;
    this.invalidateAndNotify();
  }

  getNow(): Date {
    return this.simulatedNow ? new Date(this.simulatedNow.getTime()) : new Date();
  }

  setSimulatedNow(date: Date | null, rerunOnVisible = true): void {
    this.simulatedNow = date ? new Date(date.getTime()) : null;
    this.propCache.clear();
    if (rerunOnVisible && this.activeScreenName) {
      this.runScreenOnVisible(this.activeScreenName);
    }
    this.invalidateAndNotify();
  }

  setVariableOverride(varName: string, value: number | undefined): void {
    if (value === undefined) {
      delete this.variableOverrides[varName];
      if (varName in this.rawThresholdValues) {
        this.globals[varName] = this.rawThresholdValues[varName];
      }
    } else {
      this.variableOverrides[varName] = value;
      this.globals[varName] = value;
    }
    this.invalidateAndNotify();
  }

  setAutoSatisfyThresholds(enabled: boolean): void {
    this.autoSatisfyThresholds = enabled;
    this.applyThresholdValues();
    this.invalidateAndNotify();
  }

  private applyThresholdValues(): void {
    for (const t of this.detectedThresholds) {
      if (!(t.variable in this.globals) || typeof this.globals[t.variable] !== 'number') continue;
      if (!(t.variable in this.rawThresholdValues)) {
        this.rawThresholdValues[t.variable] = this.globals[t.variable] as number;
      }
      const rawVal = this.rawThresholdValues[t.variable];
      if (t.variable in this.variableOverrides) {
        this.globals[t.variable] = this.variableOverrides[t.variable];
      } else if (this.autoSatisfyThresholds) {
        const needsFix =
          (t.operator === '<' && rawVal < t.threshold) ||
          (t.operator === '<=' && rawVal <= t.threshold) ||
          (t.operator === '>' && rawVal > t.threshold) ||
          (t.operator === '>=' && rawVal >= t.threshold);
        this.globals[t.variable] = needsFix ? t.healthyValue : rawVal;
      } else {
        this.globals[t.variable] = rawVal;
      }
    }
  }

  private recordRuntimeError(source: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    this.runtimeErrors = [
      ...this.runtimeErrors.slice(-49),
      { source, message, timestamp: Date.now() },
    ];
  }

  dismissNotification(id: number): void {
    this.notifications = this.notifications.filter((n) => n.id !== id);
    this.invalidateAndNotify();
  }

  start(): void {
    this.globals = {};
    this.screenContexts = {};
    this.collections = {};
    this.controlStates = {};
    this.formModes = {};
    this.formLastSubmit = {};
    this.formSubmitted.clear();
    this.history = [];
    this.notifications = [];
    this.lastErrors = {};
    this.runtimeErrors = [];
    this.rawThresholdValues = {};
    this.propCache.clear();

    // Execute App.OnStart
    const onStart = this.app.appControl?.rules['OnStart'];
    if (onStart) {
      try {
        this.evalScript(onStart, { selfControl: this.app.appControl || undefined });
      } catch (err) {
        this.recordRuntimeError('App.OnStart', err);
        console.warn('[PowerFx] App.OnStart error:', err);
      }
    }

    // Apply auto-satisfied threshold values or manual overrides before first screen renders
    this.applyThresholdValues();

    // Determine StartScreen
    let startName = this.app.screens[0]?.name || '';
    const startRule = this.app.appControl?.rules['StartScreen'];
    if (startRule) {
      const evaluated = this.evalScript(startRule, { selfControl: this.app.appControl || undefined });
      if (evaluated && typeof evaluated === 'object' && '__screenName' in (evaluated as any)) {
        startName = (evaluated as any).__screenName;
      } else if (typeof evaluated === 'string' && this.app.screens.some((s) => s.name === evaluated)) {
        startName = evaluated;
      }
    }

    this.activeScreenName = startName;
    this.runScreenOnVisible(startName);
    this.invalidateAndNotify();
  }

  navigateTo(screenName: string, contextUpdate?: Record<string, unknown>): void {
    if (!this.app.screens.some((s) => s.name === screenName)) return;
    if (this.activeScreenName && this.activeScreenName !== screenName) {
      this.history.push(this.activeScreenName);
    }
    this.activeScreenName = screenName;
    if (contextUpdate && typeof contextUpdate === 'object') {
      const ctx = this.getScreenContext(screenName);
      Object.assign(ctx, contextUpdate);
    }
    this.propCache.clear();
    this.runScreenOnVisible(screenName);
    this.invalidateAndNotify();
  }

  goBack(): void {
    const prev = this.history.pop();
    if (prev && this.app.screens.some((s) => s.name === prev)) {
      this.activeScreenName = prev;
      this.propCache.clear();
      this.runScreenOnVisible(prev);
      this.invalidateAndNotify();
    }
  }

  private runScreenOnVisible(screenName: string): void {
    const scr = this.app.screens.find((s) => s.name === screenName);
    if (!scr) return;
    const onVis = scr.rules['OnVisible'];
    if (onVis) {
      try {
        this.evalScript(onVis, { selfControl: scr });
      } catch (err) {
        this.recordRuntimeError(`${screenName}.OnVisible`, err);
        console.warn(`[PowerFx] ${screenName}.OnVisible error:`, err);
      }
    }
  }

  getActiveScreen(): ControlNode | null {
    return this.app.screens.find((s) => s.name === this.activeScreenName) || this.app.screens[0] || null;
  }

  getScreenContext(screenName = this.activeScreenName): Record<string, unknown> {
    if (!this.screenContexts[screenName]) {
      this.screenContexts[screenName] = {};
    }
    return this.screenContexts[screenName];
  }

  getControlState(name: string): ControlLiveState {
    if (!this.controlStates[name]) {
      this.controlStates[name] = {};
    }
    return this.controlStates[name];
  }

  updateControlState(name: string, patch: Partial<ControlLiveState>, triggerEvent?: { prop: string; scope?: EvalScope }): void {
    const st = this.getControlState(name);
    Object.assign(st, patch);
    this.propCache.clear();
    if (triggerEvent) {
      const ctrl = this.app.controlsByName[name];
      if (ctrl) {
        // triggerBehavior skips notifying when the rule is empty/false (e.g. OnChange: false),
        // so always notify here, otherwise controlled inputs snap back to their old value.
        this.triggerBehavior(ctrl, triggerEvent.prop, triggerEvent.scope);
      }
    }
    this.invalidateAndNotify();
  }

  triggerBehavior(control: ControlNode, propName: string, scope: EvalScope = {}): void {
    const script = this.getRawRule(control, propName);
    if (!script || script.trim() === 'false') return;
    try {
      const parentCtrl = control.parentName ? this.app.controlsByName[control.parentName] : undefined;
      this.evalScript(script, {
        ...scope,
        selfControl: control,
        parentControl: scope.parentControl || parentCtrl,
      });
    } catch (err) {
      this.recordRuntimeError(`${control.name}.${propName}`, err);
      console.warn(`[PowerFx] ${control.name}.${propName} error:`, err);
    }
    this.invalidateAndNotify();
  }

  getRawRule(control: ControlNode, propName: string): string | undefined {
    if (propName in control.rules) return control.rules[propName];
    // Theme style fallback
    if (control.styleName && this.app.theme.styles[control.styleName]) {
      const styleRule = this.app.theme.styles[control.styleName][propName];
      if (styleRule !== undefined) return styleRule;
    }
    return undefined;
  }

  evalControlProp(control: ControlNode, propName: string, scope: EvalScope = {}): unknown {
    // Live user-edited input properties take precedence
    const live = this.controlStates[control.name];
    const tpl = control.templateName.toLowerCase();
    const isTextInputTpl =
      tpl === 'text' ||
      tpl.includes('textinput') ||
      tpl.includes('textbox') ||
      tpl.includes('searchbox') ||
      tpl.includes('resizabletextarea');
    const isSelectionTpl =
      tpl === 'dropdown' ||
      tpl.includes('dropdown') ||
      tpl === 'combobox' ||
      tpl.includes('combobox') ||
      tpl === 'listbox' ||
      tpl === 'radio' ||
      tpl === 'gallery' ||
      tpl.includes('pivot') ||
      tpl.includes('tablist') ||
      tpl.includes('commandbar') ||
      tpl.includes('nav');
    const cycleKey = `${control.name}::${propName}`;
    if (this.evaluatingKeys.has(cycleKey)) {
      return undefined; // cycle guard covering both special handlers and raw rules
    }

    const parentCtrl = control.parentName ? this.app.controlsByName[control.parentName] : undefined;
    const evalRaw = (script: string) =>
      this.evalScript(script, {
        ...scope,
        selfControl: control,
        parentControl: scope.parentControl || parentCtrl,
      });

    this.evaluatingKeys.add(cycleKey);
    try {
      if (propName === 'Text' && isTextInputTpl) {
        if (live && live.text !== undefined) return live.text;
        const valRule = this.getRawRule(control, 'Value');
        if (valRule !== undefined) {
          const v = evalRaw(valRule);
          return isBlankValue(v) ? '' : toStringVal(v);
        }
        const searchRule = this.getRawRule(control, 'SearchText');
        if (searchRule !== undefined && this.getRawRule(control, 'Default') === undefined) {
          const v = evalRaw(searchRule);
          return isBlankValue(v) ? '' : toStringVal(v);
        }
        const def = this.evalControlProp(control, 'Default', scope);
        return isBlankValue(def) ? '' : toStringVal(def);
      }

      if (propName === 'HtmlText' && tpl === 'richtexteditor') {
        if (live && live.text !== undefined) return live.text;
        const def = this.evalControlProp(control, 'Default', scope);
        return isBlankValue(def) ? '' : toStringVal(def);
      }

      if (propName === 'Value' && isTextInputTpl) {
        if (live && live.text !== undefined) return live.text;
        const valRule = this.getRawRule(control, 'Value');
        if (valRule !== undefined) {
          const v = evalRaw(valRule);
          if (!isBlankValue(v)) return v;
        }
        return this.evalControlProp(control, 'Default', scope);
      }

      if (propName === 'Selected' && isSelectionTpl) {
        if (live && live.selected !== undefined) return live.selected;
        // Check DefaultSelectedItems first (Modern ComboBox / ComboBox)
        const defSelItems = this.evalControlProp(control, 'DefaultSelectedItems', scope);
        if (Array.isArray(defSelItems) && defSelItems.length > 0) {
          return defSelItems[0];
        }
        // Default to first item in Items (or matching Default)
        const items = this.evalControlProp(control, 'Items', scope);
        if (Array.isArray(items) && items.length > 0) {
          const defVal = this.evalControlProp(control, 'Default', scope);
          if (!isBlankValue(defVal)) {
            const match = items.find((it) => {
              if (it && typeof it === 'object') {
                return Object.values(it).some((v) => powerFxEquals(v, defVal));
              }
              return powerFxEquals(it, defVal);
            });
            if (match) return match;
          }
          return items[0];
        }
        return null;
      }

      if (propName === 'SelectedItems' && (tpl === 'combobox' || tpl.includes('combobox') || tpl === 'listbox')) {
        if (live && live.selectedItems) return live.selectedItems;
        const sel = this.evalControlProp(control, 'Selected', scope);
        return sel ? [sel] : [];
      }

      if (propName === 'AllItems' && tpl === 'gallery') {
        const items = this.evalControlProp(control, 'Items', scope);
        return Array.isArray(items) ? items : [];
      }

      if ((propName === 'Value' || propName === 'Checked') && (tpl === 'checkbox' || tpl.includes('checkbox') || tpl === 'toggle' || tpl.includes('toggle'))) {
        if (live && live.checked !== undefined) return live.checked;
        const defRule = this.getRawRule(control, 'Default') ?? this.getRawRule(control, 'Checked');
        return defRule ? toBool(evalRaw(defRule)) : false;
      }

      if (propName === 'Value' && (tpl === 'slider' || tpl.includes('slider') || tpl === 'rating')) {
        if (live && live.value !== undefined) return toNumber(live.value);
        const defRule = this.getRawRule(control, 'Default') ?? this.getRawRule(control, 'Value');
        return defRule ? toNumber(evalRaw(defRule)) : 50;
      }

      if (propName === 'Value' && tpl.includes('numberinput')) {
        if (live && live.value !== undefined) return toNumber(live.value);
        if (live && live.text !== undefined && live.text !== '') return toNumber(live.text);
        const defRule = this.getRawRule(control, 'Value') ?? this.getRawRule(control, 'Default');
        return defRule ? toNumber(evalRaw(defRule)) : 0;
      }

      if (propName === 'Attachments' && (tpl === 'attachments' || control.templateId.toLowerCase().includes('attachments'))) {
        if (live && live.attachments) return live.attachments;
        const itemsRule = this.getRawRule(control, 'Items');
        if (itemsRule) {
          const v = evalRaw(itemsRule);
          if (Array.isArray(v)) return v;
        }
        return [];
      }

      if (
        (propName === 'Media' || propName === 'Photo' || propName === 'Image') &&
        (tpl === 'addmedia' || tpl === 'camera' || tpl === 'peninput' || control.templateId.toLowerCase().includes('inkcontrol'))
      ) {
        if (live && live.media !== undefined) return live.media;
      }

      if (propName === 'SelectedDate' && (tpl === 'datepicker' || tpl.includes('datepicker'))) {
        if (live && live.selectedDate !== undefined) return live.selectedDate;
        const defRule = this.getRawRule(control, 'DefaultDate') ?? this.getRawRule(control, 'Value');
        if (defRule) {
          const v = evalRaw(defRule);
          if (v instanceof Date) return v;
        }
        return new Date();
      }

      // Form control runtime properties
      if (tpl === 'form' || tpl === 'formviewer') {
        if (propName === 'Mode') {
          if (this.formModes[control.name] !== undefined) return this.formModes[control.name];
          const defModeRule = this.getRawRule(control, 'DefaultMode');
          if (!defModeRule) return 0;
          const evalDef = evalRaw(defModeRule);
          if (evalDef === 1 || String(evalDef).toLowerCase() === 'new') return 1;
          if (evalDef === 2 || String(evalDef).toLowerCase() === 'view') return 2;
          return 0;
        }
        if (propName === 'LastSubmit') return this.formLastSubmit[control.name] ?? {};
        if (propName === 'Valid') return this.validateForm(control, scope).valid;
        if (propName === 'Unsaved') return this.isFormUnsaved(control);
        if (propName === 'Updates') return this.collectFormUpdates(control, scope);
      }

      if ((tpl === 'typeddatacard' || tpl === 'datacard') && propName === 'Error') {
        const explicitRule = this.getRawRule(control, 'Error');
        if (explicitRule) {
          const val = evalRaw(explicitRule);
          if (!isBlankValue(val)) return toStringVal(val);
        }
        if (control.parentName && this.formSubmitted.has(control.parentName)) {
          const req = toBool(this.evalControlProp(control, 'Required', scope));
          if (req) {
            const upd = 'Update' in control.rules ? this.evalControlProp(control, 'Update', { ...scope, parentControl: control }) : undefined;
            if (isBlankValue(upd)) return 'This field is required.';
          }
        }
        return '';
      }

      // Cache key only when no row-specific ThisItem/locals/component instance exist
      const cacheable = !scope.thisItem && !scope.thisRecord && !scope.locals && !scope.aliases && !scope.componentInstance;
      if (cacheable && this.propCache.has(cycleKey)) {
        return this.propCache.get(cycleKey);
      }

      const script = this.getRawRule(control, propName);
      if (script === undefined) {
        // Implicit defaults for Screen dimensions and standard control defaults
        if (control.templateName === 'screen') {
          if (propName === 'Width') return this.app.metadata.scaleToFit ? this.app.metadata.width : this.viewportWidth;
          if (propName === 'Height') return this.app.metadata.scaleToFit ? this.app.metadata.height : this.viewportHeight;
          if (propName === 'Size') return this.computeScreenSize();
        }
        if (propName === 'Visible') return true;
        if (propName === 'DisplayMode') return 'edit';
        if (propName === 'ZIndex') return 1;
        if (propName === 'TemplateWidth') return this.app.metadata.width;
        if (propName === 'TemplateHeight') return 60;
        return undefined;
      }

      let result = evalRaw(script);
      // In Power Fx, an explicit Visible rule that evaluates to Blank() / undefined is false
      if (propName === 'Visible') {
        result = toBool(result);
      }
      if (cacheable) this.propCache.set(cycleKey, result);
      return result;
    } finally {
      this.evaluatingKeys.delete(cycleKey);
    }
  }

  evalScript(script: string, scope: EvalScope = {}): unknown {
    if (!script || !script.trim()) return undefined;
    const ast = parsePowerFx(script);
    return this.evalNode(ast, scope);
  }

  private evalNode(node: AstNode, scope: EvalScope): unknown {
    switch (node.type) {
      case 'Number':
        return node.value;
      case 'String':
        return node.value;
      case 'Bool':
        return node.value;
      case 'GlobalRef':
        return this.resolveGlobal(node.name);
      case 'Identifier':
        return this.resolveIdentifier(node.name, scope);
      case 'Percent':
        return toNumber(this.evalNode(node.operand, scope)) / 100;
      case 'Unary': {
        const val = this.evalNode(node.operand, scope);
        if (node.op === '-') return -toNumber(val);
        if (node.op === '+') return +toNumber(val);
        if (node.op === '!') return !toBool(val);
        return val;
      }
      case 'Binary':
        return this.evalBinary(node, scope);
      case 'Member':
        return this.evalMember(node.object, node.property, scope);
      case 'Call':
        return this.evalCall(node.callee, node.args, scope);
      case 'Record': {
        const rec: Record<string, unknown> = {};
        for (const e of node.entries) {
          rec[e.key] = this.evalNode(e.value, scope);
        }
        return rec;
      }
      case 'Table':
        return node.items.map((item) => {
          const v = this.evalNode(item, scope);
          return toRecordRow(v);
        });
      case 'As':
        return this.evalNode(node.expr, scope);
      case 'Sequence': {
        let last: unknown = undefined;
        for (const stmt of node.statements) {
          last = this.evalNode(stmt, scope);
        }
        return last;
      }
    }
  }

  private getRecordField(obj: Record<string, unknown>, key: string): unknown {
    if (hasFieldCI(obj, key)) return getFieldCI(obj, key);
    const mapped = this.displayNameToInternal.get(key.toLowerCase());
    if (mapped && hasFieldCI(obj, mapped)) return getFieldCI(obj, mapped);
    return undefined;
  }

  private hasRecordField(obj: Record<string, unknown>, key: string): boolean {
    if (hasFieldCI(obj, key)) return true;
    const mapped = this.displayNameToInternal.get(key.toLowerCase());
    return Boolean(mapped && hasFieldCI(obj, mapped));
  }

  private evalBinary(node: Extract<AstNode, { type: 'Binary' }>, scope: EvalScope): unknown {
    // Short-circuit boolean operators
    if (node.op === '&&') {
      return toBool(this.evalNode(node.left, scope)) && toBool(this.evalNode(node.right, scope));
    }
    if (node.op === '||') {
      return toBool(this.evalNode(node.left, scope)) || toBool(this.evalNode(node.right, scope));
    }

    const left = this.evalNode(node.left, scope);
    const right = this.evalNode(node.right, scope);

    switch (node.op) {
      case '&':
        return toStringVal(left) + toStringVal(right);
      case '+':
        return toNumber(left) + toNumber(right);
      case '-':
        return toNumber(left) - toNumber(right);
      case '*':
        return toNumber(left) * toNumber(right);
      case '/': {
        const denom = toNumber(right);
        return denom === 0 ? 0 : toNumber(left) / denom;
      }
      case '^':
        return Math.pow(toNumber(left), toNumber(right));
      case '=':
        return powerFxEquals(left, right);
      case '<>':
        return !powerFxEquals(left, right);
      case '<':
        return toComparableNumber(left) < toComparableNumber(right);
      case '<=':
        return toComparableNumber(left) <= toComparableNumber(right);
      case '>':
        return toComparableNumber(left) > toComparableNumber(right);
      case '>=':
        return toComparableNumber(left) >= toComparableNumber(right);
      case 'in':
      case 'exactin': {
        const exact = node.op === 'exactin';
        if (Array.isArray(right)) {
          return right.some((row) => {
            if (row && typeof row === 'object') {
              const vals = Object.values(row);
              return vals.some((v) =>
                exact ? v === left : powerFxEquals(v, left)
              );
            }
            return exact ? row === left : powerFxEquals(row, left);
          });
        }
        const needle = toStringVal(left);
        const hay = toStringVal(right);
        if (needle === '') return true;
        return exact ? hay.includes(needle) : hay.toLowerCase().includes(needle.toLowerCase());
      }
    }
  }

  private getScreenSizeBreakpoints(): number[] {
    const bpRule = this.app.appControl?.rules['SizeBreakpoints'];
    if (bpRule) {
      try {
        const v = this.evalScript(bpRule, { selfControl: this.app.appControl || undefined });
        if (Array.isArray(v) && v.length >= 3) {
          const nums = v.map((it) =>
            it && typeof it === 'object' && 'Value' in (it as any) ? toNumber((it as any).Value) : toNumber(it)
          );
          if (nums.every((n) => Number.isFinite(n) && n > 0)) return nums.slice(0, 3);
        }
      } catch {
        // ignore invalid SizeBreakpoints
      }
    }
    return [600, 900, 1200];
  }

  private computeScreenSize(): 1 | 2 | 3 | 4 {
    const w = this.app.metadata.scaleToFit ? this.app.metadata.width : this.viewportWidth;
    const [b1, b2, b3] = this.getScreenSizeBreakpoints();
    if (w < b1) return 1;
    if (w < b2) return 2;
    if (w < b3) return 3;
    return 4;
  }

  private resolveGlobal(name: string): unknown {
    if (name in this.collections) return this.collections[name];
    if (name in this.dataSources) return this.dataSources[name];
    if (name in this.globals) return this.globals[name];
    if (name in this.namedFormulas) {
      return this.evalNode(this.namedFormulas[name], {});
    }
    if (name in POWER_APPS_ENUMS) return POWER_APPS_ENUMS[name];
    if (name in this.app.resources) return this.app.resources[name];
    const ctrl = this.app.controlsByName[name];
    if (ctrl) {
      return ctrl.templateName === 'screen'
        ? { __screenName: ctrl.name, __control: ctrl, Name: ctrl.name }
        : { __control: ctrl, __scope: {} };
    }
    return undefined;
  }

  private resolveIdentifier(name: string, scope: EvalScope): unknown {
    // 1. Special contextual keywords
    if (name === 'Self' && scope.selfControl) {
      return { __control: scope.selfControl, __scope: scope };
    }
    if (name === 'Parent') {
      if (scope.parentControl) {
        return {
          __control: scope.parentControl,
          __scope: scope,
          __isParent: true,
        };
      }
      return { __appParent: true, Width: this.viewportWidth, Height: this.viewportHeight };
    }
    if (name === 'ThisItem') {
      if (scope.thisItem && scope.isSelected !== undefined) {
        return { ...scope.thisItem, IsSelected: scope.isSelected };
      }
      return scope.thisItem ?? {};
    }
    if (name === 'ThisRecord') return scope.thisRecord ?? scope.thisItem ?? {};
    if (name === 'App') {
      const appObj: Record<string, unknown> = {
        __isApp: true,
        Width: this.app.metadata.scaleToFit ? this.app.metadata.width : this.viewportWidth,
        Height: this.app.metadata.scaleToFit ? this.app.metadata.height : this.viewportHeight,
        DesignWidth: this.app.metadata.width,
        DesignHeight: this.app.metadata.height,
        SizeBreakpoints: this.getScreenSizeBreakpoints().map((n) => ({ Value: n })),
        MinScreenWidth: this.app.appControl?.rules['MinScreenWidth']
          ? toNumber(this.evalScript(this.app.appControl.rules['MinScreenWidth']))
          : 320,
        MinScreenHeight: this.app.appControl?.rules['MinScreenHeight']
          ? toNumber(this.evalScript(this.app.appControl.rules['MinScreenHeight']))
          : 320,
        ActiveScreen: this.getActiveScreen()
          ? { __screenName: this.getActiveScreen()!.name, Name: this.getActiveScreen()!.name }
          : null,
        Theme: this.activeModernTheme || POWER_APPS_ENUMS.PowerAppsTheme,
      };
      return appObj;
    }

    if (name === 'Connection') {
      return { Connected: this.isConnected, Metered: false };
    }
    if (name === 'Host') {
      return {
        OSType: 'macOS',
        BrowserUserAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'PowerAppPreview',
        SessionID: 'preview-session',
        Version: '3.26',
      };
    }
    if (name === 'Calendar') return { __systemObj: 'Calendar' };
    if (name === 'Clock') return { __systemObj: 'Clock' };

    // Inside a Canvas Component definition, referencing the component's own name (e.g. cmpHeader.Title)
    // resolves against the component instance's overridden rules first, falling back to component definition defaults.
    if (scope.componentInstance && scope.componentDefName && name === scope.componentDefName) {
      return {
        __control: scope.componentInstance,
        __compDef: this.app.components[scope.componentDefName],
        __scope: {},
      };
    }

    // 2. Local aliases (ForAll ... As DS, Filter ... As Incident) and With() locals
    if (scope.aliases && name in scope.aliases) return scope.aliases[name];
    if (scope.locals && name in scope.locals) return scope.locals[name];

    // 3. Row-level fields inside nested Filter / LookUp / Sort / ForAll / AddColumns (innermost wins)
    if (scope.recordStack && scope.recordStack.length > 0) {
      for (const rec of scope.recordStack) {
        if (this.hasRecordField(rec, name)) return this.getRecordField(rec, name);
      }
    } else if (scope.thisRecord && this.hasRecordField(scope.thisRecord, name)) {
      return this.getRecordField(scope.thisRecord, name);
    }

    // 3b. App.Formulas (Named Formulas, evaluated reactively & cached per render pass)
    if (name in this.namedFormulas) {
      const nfKey = `__nf::${name}`;
      if (this.propCache.has(nfKey)) return this.propCache.get(nfKey);
      if (this.evaluatingKeys.has(nfKey)) return undefined;
      this.evaluatingKeys.add(nfKey);
      try {
        const val = this.evalNode(this.namedFormulas[name], {});
        this.propCache.set(nfKey, val);
        return val;
      } finally {
        this.evaluatingKeys.delete(nfKey);
      }
    }

    // 4. Screen context variables
    const ctx = this.getScreenContext();
    if (name in ctx) return ctx[name];

    // 5. Global variables
    if (name in this.globals) return this.globals[name];

    // 6. Collections & DataSources
    if (name in this.collections) return this.collections[name];
    if (name in this.dataSources) return this.dataSources[name];

    // 7. Service connectors (e.g. Office365Outlook, Office365Users, etc.)
    if (this.serviceConnectorNames.has(name)) {
      return { __connector: name };
    }

    // 8. Built-in enums & themes
    if (name in POWER_APPS_ENUMS) return POWER_APPS_ENUMS[name];

    // 9. Embedded media resources (e.g. Spinner_transparent_2, SampleImage)
    if (name in this.app.resources) return this.app.resources[name];

    // 10. Screens & Controls by name
    const ctrl = this.app.controlsByName[name];
    if (ctrl) {
      if (ctrl.templateName === 'screen') {
        return { __screenName: ctrl.name, __control: ctrl, Name: ctrl.name };
      }
      const propagated: EvalScope = {};
      if (scope.componentInstance && scope.componentDefName) {
        propagated.componentInstance = scope.componentInstance;
        propagated.componentDefName = scope.componentDefName;
      }
      if (scope.thisItem && scope.parentControl && ctrl.parentName === scope.parentControl.name) {
        propagated.thisItem = scope.thisItem;
        propagated.thisRecord = scope.thisRecord;
        propagated.parentControl = scope.parentControl;
        propagated.templateWidth = scope.templateWidth;
        propagated.templateHeight = scope.templateHeight;
      }
      return { __control: ctrl, __scope: propagated };
    }

    // 11. Fallback: Check ThisItem if present
    if (scope.thisItem && hasFieldCI(scope.thisItem, name)) {
      return getFieldCI(scope.thisItem, name);
    }

    // 12. Unknown connector / external identifier fallback (graceful)
    return undefined;
  }

  private evalMember(objNode: AstNode, prop: string, scope: EvalScope): unknown {
    // Handle Enum.Member on dotted names like ButtonCanvas.Appearance
    const obj = this.evalNode(objNode, scope);
    if (obj === null || obj === undefined) return undefined;

    // Control proxy
    if (typeof obj === 'object' && '__control' in (obj as any)) {
      const ctrl = (obj as any).__control as ControlNode;
      const compDef = (obj as any).__compDef as ControlNode | undefined;
      const ctrlScope = ((obj as any).__scope || {}) as EvalScope;
      if ((obj as any).__isParent) {
        if (prop === 'Width' && scope.parentWidth !== undefined) return scope.parentWidth;
        if (prop === 'TemplateWidth' && scope.templateWidth !== undefined) return scope.templateWidth;
        if (prop === 'TemplateHeight' && scope.templateHeight !== undefined) return scope.templateHeight;
      }
      const val = this.evalControlProp(ctrl, prop, ctrlScope);
      if (val !== undefined) return val;
      const resolvedCompDef = compDef ?? this.app.components[ctrl.templateName];
      if (resolvedCompDef) {
        return this.evalControlProp(resolvedCompDef, prop, {
          selfControl: resolvedCompDef,
          parentControl: ctrl,
          componentInstance: ctrl,
          componentDefName: resolvedCompDef.name,
        });
      }
      return val;
    }

    // Connector proxy -> return bound method token
    if (typeof obj === 'object' && '__connector' in (obj as any)) {
      return { __connectorCall: (obj as any).__connector, __action: prop };
    }

    // Table single-column projection: Filter(...).RefApp -> [{ RefApp: ... }, ...]
    if (Array.isArray(obj)) {
      return obj.map((row) => {
        if (row && typeof row === 'object') {
          return { [prop]: getFieldCI(row as Record<string, unknown>, prop) };
        }
        return { [prop]: undefined };
      });
    }

    // Standard object / record / enum lookup
    if (typeof obj === 'object') {
      return this.getRecordField(obj as Record<string, unknown>, prop);
    }

    return undefined;
  }

  private resolveTargetTable(node: AstNode, scope: EvalScope): { name: string; store: 'collection' | 'dataSource'; rows: Record<string, unknown>[] } | null {
    const name = node.type === 'Identifier' || node.type === 'GlobalRef' ? node.name : null;
    if (!name) return null;
    if (name in this.collections) {
      return { name, store: 'collection', rows: this.collections[name] };
    }
    if (name in this.dataSources) {
      return { name, store: 'dataSource', rows: this.dataSources[name] };
    }
    // Auto-create collection on first Collect / ClearCollect
    this.collections[name] = [];
    return { name, store: 'collection', rows: this.collections[name] };
  }

  private collectFormUpdates(formCtrl: ControlNode, scope: EvalScope = {}): Record<string, unknown> {
    const updates: Record<string, unknown> = {};
    const formItem = this.evalControlProp(formCtrl, 'Item', scope);
    const cardScope: EvalScope = {
      ...scope,
      parentControl: formCtrl,
      thisItem: formItem && typeof formItem === 'object' ? (formItem as Record<string, unknown>) : scope.thisItem,
    };
    for (const child of formCtrl.children) {
      const tpl = child.templateName.toLowerCase();
      if (tpl !== 'typeddatacard' && tpl !== 'datacard') continue;
      const fieldRaw = this.evalControlProp(child, 'DataField', cardScope);
      const fieldName = toStringVal(fieldRaw).trim();
      if (!fieldName) continue;
      if ('Update' in child.rules) {
        updates[fieldName] = this.evalControlProp(child, 'Update', { ...cardScope, parentControl: child });
      }
    }
    return updates;
  }

  private hasAnyLiveState(ctrl: ControlNode): boolean {
    if (this.controlStates[ctrl.name] && Object.keys(this.controlStates[ctrl.name]).length > 0) return true;
    return ctrl.children.some((ch) => this.hasAnyLiveState(ch));
  }

  private isFormUnsaved(formCtrl: ControlNode): boolean {
    return formCtrl.children.some((ch) => this.hasAnyLiveState(ch));
  }

  private validateForm(formCtrl: ControlNode, scope: EvalScope = {}): { valid: boolean; missingFields: string[] } {
    const formItem = this.evalControlProp(formCtrl, 'Item', scope);
    const cardScope: EvalScope = {
      ...scope,
      parentControl: formCtrl,
      thisItem: formItem && typeof formItem === 'object' ? (formItem as Record<string, unknown>) : scope.thisItem,
    };
    const missingFields: string[] = [];
    for (const child of formCtrl.children) {
      const tpl = child.templateName.toLowerCase();
      if (tpl !== 'typeddatacard' && tpl !== 'datacard') continue;
      const req = toBool(this.evalControlProp(child, 'Required', cardScope));
      if (!req) continue;
      const upd = 'Update' in child.rules ? this.evalControlProp(child, 'Update', { ...cardScope, parentControl: child }) : undefined;
      if (isBlankValue(upd)) {
        missingFields.push(toStringVal(this.evalControlProp(child, 'DataField', cardScope)) || child.name);
      }
    }
    return { valid: missingFields.length === 0, missingFields };
  }

  private resetSubtreeStates(ctrl: ControlNode): void {
    delete this.controlStates[ctrl.name];
    for (const ch of ctrl.children) this.resetSubtreeStates(ch);
  }

  private resolveFormControl(arg: AstNode | undefined, scope: EvalScope): ControlNode | null {
    if (!arg) return null;
    const val = this.evalNode(arg, scope);
    if (val && typeof val === 'object' && '__control' in (val as any)) {
      return (val as any).__control as ControlNode;
    }
    if (arg.type === 'Identifier' && this.app.controlsByName[arg.name]) {
      return this.app.controlsByName[arg.name];
    }
    return null;
  }

  private evalCall(callee: AstNode, args: AstNode[], scope: EvalScope): unknown {
    // Member call: e.g. Calendar.MonthsLong(), Clock.AmPm(), Office365Outlook.SendEmailV2(...)
    if (callee.type === 'Member') {
      const target = this.evalNode(callee.object, scope);
      const action = callee.property;
      const evaluatedArgs = args.map((a) => this.evalNode(a, scope));

      if (target && typeof target === 'object' && '__systemObj' in (target as any)) {
        const sysName = (target as any).__systemObj;
        const low = action.toLowerCase();
        if (sysName === 'Calendar') {
          if (low === 'monthslong') {
            return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((v) => ({ Value: v }));
          }
          if (low === 'monthsshort') {
            return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((v) => ({ Value: v }));
          }
          if (low === 'weekdayslong') {
            return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((v) => ({ Value: v }));
          }
          if (low === 'weekdaysshort') {
            return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((v) => ({ Value: v }));
          }
        }
        if (sysName === 'Clock') {
          if (low === 'ampm' || low === 'ampmshort') return [{ Value: 'AM' }, { Value: 'PM' }];
          if (low === 'isclock24') return true;
        }
      }

      if (target && typeof target === 'object' && '__control' in (target as any)) {
        const ctrl = (target as any).__control as ControlNode;
        const compDef = (target as any).__compDef ?? this.app.components[ctrl.templateName];
        const behaviorRule = ctrl.rules[action] ?? compDef?.rules[action];
        if (behaviorRule) {
          const behaviorScope: EvalScope = compDef
            ? {
                ...scope,
                selfControl: ctrl,
                parentControl: ctrl,
                componentInstance: ctrl,
                componentDefName: compDef.name,
              }
            : { ...scope, selfControl: ctrl };
          const res = this.evalScript(behaviorRule, behaviorScope);
          this.invalidateAndNotify();
          return res;
        }
        return undefined;
      }

      const connectorName =
        target && typeof target === 'object' && '__connector' in (target as any)
          ? String((target as any).__connector)
          : callee.object.type === 'Identifier'
            ? callee.object.name
            : 'Connector';

      return this.invokeSimulatedConnector(connectorName, action, evaluatedArgs);
    }

    if (callee.type !== 'Identifier') return undefined;
    const fn = callee.name.toLowerCase();

    // User-Defined Functions (UDFs) from App.Formulas
    if (fn in this.userFunctions) {
      const udf = this.userFunctions[fn];
      const locals: Record<string, unknown> = { ...scope.locals };
      udf.params.forEach((pName, idx) => {
        locals[pName] = idx < args.length ? this.evalNode(args[idx], scope) : undefined;
      });
      return this.evalNode(udf.body, { ...scope, locals });
    }

    // Helper for eager argument evaluation
    const ev = (idx: number, s: EvalScope = scope) => (idx < args.length ? this.evalNode(args[idx], s) : undefined);

    switch (fn) {
      // --- State & Navigation ---
      case 'set': {
        if (args[0]?.type === 'Identifier') {
          const val = ev(1);
          this.globals[args[0].name] = val;
          return val;
        }
        return undefined;
      }

      case 'updatecontext': {
        const rec = ev(0);
        if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
          const ctx = this.getScreenContext();
          Object.assign(ctx, rec);
        }
        return undefined;
      }

      case 'navigate': {
        const target = ev(0);
        const ctxArg = args.length >= 3 ? ev(2) : undefined;
        let screenName = '';
        if (target && typeof target === 'object' && '__screenName' in (target as any)) {
          screenName = (target as any).__screenName;
        } else if (args[0]?.type === 'Identifier') {
          screenName = args[0].name;
        } else if (typeof target === 'string') {
          screenName = target;
        }
        if (screenName) {
          this.navigateTo(screenName, ctxArg && typeof ctxArg === 'object' ? (ctxArg as Record<string, unknown>) : undefined);
        }
        return true;
      }

      case 'back': {
        this.goBack();
        return true;
      }

      case 'select': {
        const targetArg = args[0];
        if (!targetArg) return undefined;
        if (targetArg.type === 'Identifier' && targetArg.name === 'Parent') {
          // Inside gallery item: trigger galleryTemplate.OnSelect or gallery.OnSelect
          const parent = scope.parentControl;
          if (parent) {
            const tplChild = parent.children.find((c) => c.templateName === 'galleryTemplate');
            if (tplChild && tplChild.rules['OnSelect']) {
              this.triggerBehavior(tplChild, 'OnSelect', scope);
            } else if (parent.rules['OnSelect']) {
              this.triggerBehavior(parent, 'OnSelect', scope);
            }
          }
          return undefined;
        }
        const target = ev(0);
        if (target && typeof target === 'object' && '__control' in (target as any)) {
          this.triggerBehavior((target as any).__control, 'OnSelect', scope);
        }
        return undefined;
      }

      case 'reset': {
        const target = ev(0);
        if (target && typeof target === 'object' && '__control' in (target as any)) {
          const ctrl = (target as any).__control as ControlNode;
          delete this.controlStates[ctrl.name];
        } else if (args[0]?.type === 'Identifier') {
          delete this.controlStates[args[0].name];
        }
        return undefined;
      }

      case 'notify': {
        const message = toStringVal(ev(0));
        const typeRaw = toStringVal(ev(1) ?? 'information').toLowerCase();
        const type = (['information', 'success', 'warning', 'error'].includes(typeRaw) ? typeRaw : 'information') as AppNotification['type'];
        const timeout = args.length >= 3 ? toNumber(ev(2)) : 5000;
        this.notifications = [
          ...this.notifications.slice(-4),
          { id: this.nextNotifId++, message, type, timeout, timestamp: Date.now() },
        ];
        return true;
      }

      case 'refresh':
      case 'setfocus':
      case 'exit':
      case 'trace':
        return undefined;

      case 'launch': {
        const url = toStringVal(ev(0));
        if (url) {
          this.connectorLogs = [
            ...this.connectorLogs.slice(-49),
            {
              id: this.nextLogId++,
              connector: 'System',
              action: 'Launch',
              args: [url],
              timestamp: Date.now(),
            },
          ];
        }
        return undefined;
      }

      case 'copy': {
        const text = toStringVal(ev(0));
        this.connectorLogs = [
          ...this.connectorLogs.slice(-49),
          {
            id: this.nextLogId++,
            connector: 'System',
            action: 'Copy',
            args: [text],
            timestamp: Date.now(),
          },
        ];
        return undefined;
      }

      case 'download': {
        const url = toStringVal(ev(0));
        this.connectorLogs = [
          ...this.connectorLogs.slice(-49),
          {
            id: this.nextLogId++,
            connector: 'System',
            action: 'Download',
            args: [url],
            timestamp: Date.now(),
          },
        ];
        return undefined;
      }

      case 'requesthide':
        return undefined;

      case 'relate':
      case 'unrelate': {
        this.connectorLogs = [
          ...this.connectorLogs.slice(-49),
          {
            id: this.nextLogId++,
            connector: 'Dataverse',
            action: fn === 'relate' ? 'Relate' : 'Unrelate',
            args: args.map((a) => this.evalNode(a, scope)),
            timestamp: Date.now(),
          },
        ];
        return undefined;
      }

      case 'astype':
        return ev(0);

      case 'istype': {
        const v = ev(0);
        return Boolean(v && typeof v === 'object');
      }

      case 'concurrent': {
        for (const a of args) this.evalNode(a, scope);
        return undefined;
      }

      // --- Forms ---
      case 'newform': {
        const f = this.resolveFormControl(args[0], scope);
        if (f) {
          this.formModes[f.name] = 1;
          this.resetSubtreeStates(f);
        }
        return undefined;
      }
      case 'editform': {
        const f = this.resolveFormControl(args[0], scope);
        if (f) {
          this.formModes[f.name] = 0;
          this.resetSubtreeStates(f);
        }
        return undefined;
      }
      case 'viewform': {
        const f = this.resolveFormControl(args[0], scope);
        if (f) this.formModes[f.name] = 2;
        return undefined;
      }
      case 'resetform': {
        const f = this.resolveFormControl(args[0], scope);
        if (f) this.resetSubtreeStates(f);
        return undefined;
      }
      case 'submitform': {
        const f = this.resolveFormControl(args[0], scope);
        if (!f) return false;
        this.formSubmitted.add(f.name);
        const validation = this.validateForm(f, scope);
        if (!validation.valid) {
          this.invalidateAndNotify();
          this.triggerBehavior(f, 'OnFailure', scope);
          return false;
        }
        this.formSubmitted.delete(f.name);
        const dsRule = this.getRawRule(f, 'DataSource');
        const dsName = dsRule ? dsRule.trim() : '';
        const updates = this.collectFormUpdates(f, scope);
        const mode = this.evalControlProp(f, 'Mode', scope);
        const rows = dsName ? (this.dataSources[dsName] ?? this.collections[dsName]) : undefined;
        let saved: Record<string, unknown> = { ...updates };

        if (Array.isArray(rows)) {
          if (mode === 1 || mode === 'new') {
            const maxId = rows.reduce((m, r) => Math.max(m, toNumber(getFieldCI(r, 'ID'))), 0);
            saved = { ID: maxId + 1, Created: new Date().toISOString(), Modified: new Date().toISOString(), ...updates };
            rows.push(saved);
          } else {
            const baseItem = this.evalControlProp(f, 'Item', scope);
            let idx = rows.indexOf(baseItem as Record<string, unknown>);
            if (idx === -1 && baseItem && typeof baseItem === 'object') {
              const id = getFieldCI(baseItem as Record<string, unknown>, 'ID');
              if (!isBlankValue(id)) idx = rows.findIndex((r) => powerFxEquals(getFieldCI(r, 'ID'), id));
            }
            if (idx >= 0) {
              Object.assign(rows[idx], updates, { Modified: new Date().toISOString() });
              saved = rows[idx];
            } else {
              rows.push(saved);
            }
          }
          if (dsName) this.lastErrors[dsName] = [];
        }

        this.formLastSubmit[f.name] = saved;
        this.propCache.clear();
        this.triggerBehavior(f, 'OnSuccess', scope);
        return true;
      }

      case 'savedata': {
        const key = toStringVal(args[1] ? ev(1) : 'default').trim() || 'default';
        const payload = JSON.stringify(ev(0));
        this.savedDataMemory[key] = payload;
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(`powerapp-preview-savedata::${this.app.metadata.name}::${key}`, payload);
          }
        } catch {
          // ignore storage quota
        }
        return true;
      }

      case 'loaddata': {
        const target = this.resolveTargetTable(args[0], scope);
        const key = toStringVal(args[1] ? ev(1) : 'default').trim() || 'default';
        let raw = this.savedDataMemory[key];
        if (!raw) {
          try {
            if (typeof localStorage !== 'undefined') {
              raw = localStorage.getItem(`powerapp-preview-savedata::${this.app.metadata.name}::${key}`) ?? '';
            }
          } catch {
            // ignore
          }
        }
        if (!raw) return false;
        try {
          const parsed = JSON.parse(raw);
          if (target) {
            if (Array.isArray(parsed)) {
              target.rows.splice(0, target.rows.length, ...parsed);
            } else if (parsed && typeof parsed === 'object') {
              target.rows.splice(0, target.rows.length, parsed as Record<string, unknown>);
            }
          }
          return true;
        } catch {
          return false;
        }
      }

      case 'cleardata': {
        const key = args[0] ? toStringVal(ev(0)).trim() : '';
        if (key) {
          delete this.savedDataMemory[key];
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.removeItem(`powerapp-preview-savedata::${this.app.metadata.name}::${key}`);
            }
          } catch {
            // ignore
          }
        } else {
          this.savedDataMemory = {};
          try {
            if (typeof localStorage !== 'undefined') {
              const prefix = `powerapp-preview-savedata::${this.app.metadata.name}::`;
              for (const k of Object.keys(localStorage)) {
                if (k.startsWith(prefix)) localStorage.removeItem(k);
              }
            }
          } catch {
            // ignore
          }
        }
        return true;
      }

      case 'guid':
        return args.length === 0 ? generateUuidV4() : toStringVal(ev(0));

      case 'validate': {
        if (args.length >= 3) {
          return isBlankValue(ev(2)) ? 'Value is required.' : '';
        }
        return undefined;
      }

      case 'datasourceinfo': {
        const dsName =
          args[0]?.type === 'Identifier' || args[0]?.type === 'GlobalRef' ? args[0].name : toStringVal(ev(0));
        const infoType = toStringVal(ev(1)).toLowerCase();
        const colName =
          args.length >= 3
            ? args[2]?.type === 'Identifier'
              ? args[2].name
              : toStringVal(ev(2))
            : '';
        const schema = this.app.dataSources.find((d) => d.name.toLowerCase() === dsName.toLowerCase());
        const col = colName
          ? schema?.columns.find((c) => c.name.toLowerCase() === colName.toLowerCase())
          : undefined;
        switch (infoType) {
          case 'displayname':
            return col?.displayName || colName;
          case 'maxlength':
            return 255;
          case 'minvalue':
            return 0;
          case 'maxvalue':
            return 999999;
          case 'required':
            return false;
          case 'createpermission':
          case 'readpermission':
          case 'editpermission':
          case 'deletepermission':
            return true;
          case 'allowedvalues':
            return [];
          default:
            return undefined;
        }
      }

      case 'choices': {
        const arg0 = args[0];
        if (arg0?.type === 'Member' && (arg0.object.type === 'Identifier' || arg0.object.type === 'GlobalRef')) {
          const dsName = arg0.object.name;
          const colName = arg0.property;
          const rows = this.dataSources[dsName] ?? this.collections[dsName] ?? [];
          const seen = new Set<string>();
          const out: { Value: unknown }[] = [];
          for (const row of rows) {
            const raw = this.getRecordField(row, colName);
            const val = raw && typeof raw === 'object' && 'Value' in (raw as any) ? (raw as any).Value : raw;
            if (!isBlankValue(val)) {
              const key = toStringVal(val).toLowerCase();
              if (!seen.has(key)) {
                seen.add(key);
                out.push({ Value: val });
              }
            }
          }
          if (out.length > 0) return out;
        }
        return [{ Value: 'Option 1' }, { Value: 'Option 2' }, { Value: 'Option 3' }];
      }

      case 'param': {
        const key = toStringVal(ev(0)).toLowerCase();
        for (const [k, v] of Object.entries(this.urlParams)) {
          if (k.toLowerCase() === key) return v;
        }
        return '';
      }

      case 'language':
        return this.app.metadata.userLocale || 'de-DE';

      // --- Logic ---
      case 'if': {
        for (let i = 0; i < args.length; i += 2) {
          if (i === args.length - 1) {
            return this.evalNode(args[i], scope);
          }
          if (toBool(this.evalNode(args[i], scope))) {
            return this.evalNode(args[i + 1], scope);
          }
        }
        return undefined;
      }

      case 'switch': {
        const val = ev(0);
        for (let i = 1; i < args.length; i += 2) {
          if (i === args.length - 1) {
            return this.evalNode(args[i], scope);
          }
          if (powerFxEquals(val, this.evalNode(args[i], scope))) {
            return this.evalNode(args[i + 1], scope);
          }
        }
        return undefined;
      }

      case 'and':
        return args.every((a) => toBool(this.evalNode(a, scope)));

      case 'or':
        return args.some((a) => toBool(this.evalNode(a, scope)));

      case 'not':
        return !toBool(ev(0));

      case 'blank':
        return null;

      case 'isblank':
        return isBlankValue(ev(0));

      case 'isempty': {
        const v = ev(0);
        if (Array.isArray(v)) return v.length === 0;
        return isBlankValue(v);
      }

      case 'coalesce': {
        for (const a of args) {
          const v = this.evalNode(a, scope);
          if (!isBlankValue(v)) return v;
        }
        return null;
      }

      case 'iferror': {
        try {
          const val = this.evalNode(args[0], scope);
          if (args.length >= 3) {
            return this.evalNode(args[2], scope);
          }
          return val;
        } catch (err) {
          const errObj = { Message: err instanceof Error ? err.message : String(err) };
          return args[1]
            ? this.evalNode(args[1], { ...scope, locals: { ...scope.locals, FirstError: errObj } })
            : null;
        }
      }

      case 'iserror': {
        try {
          this.evalNode(args[0], scope);
          return false;
        } catch {
          return true;
        }
      }

      case 'isblankorerror': {
        try {
          return isBlankValue(this.evalNode(args[0], scope));
        } catch {
          return true;
        }
      }

      case 'errors': {
        const name = args[0]?.type === 'Identifier' ? args[0].name : '';
        return this.lastErrors[name] || [];
      }

      case 'with': {
        const rec = ev(0);
        const locals = {
          ...scope.locals,
          ...(rec && typeof rec === 'object' && !Array.isArray(rec) ? (rec as Record<string, unknown>) : {}),
        };
        return args[1] ? this.evalNode(args[1], { ...scope, locals }) : undefined;
      }

      case 'user':
        return { ...this.user };

      // --- Collections & DataSources ---
      case 'clear': {
        const target = this.resolveTargetTable(args[0], scope);
        if (target) target.rows.length = 0;
        return [];
      }

      case 'clearcollect':
      case 'collect': {
        const target = this.resolveTargetTable(args[0], scope);
        if (!target) return [];
        if (fn === 'clearcollect') target.rows.length = 0;
        for (let i = 1; i < args.length; i++) {
          const item = ev(i);
          if (Array.isArray(item)) {
            for (const row of item) target.rows.push(toRecordRow(row));
          } else if (item !== undefined && item !== null) {
            target.rows.push(toRecordRow(item));
          }
        }
        return target.rows;
      }

      case 'defaults': {
        const dsName = args[0]?.type === 'Identifier' ? args[0].name : '';
        const schema = this.app.dataSources.find((d) => d.name === dsName);
        const rec: Record<string, unknown> = { __isDefault: true };
        if (schema) {
          for (const col of schema.columns) {
            if (col.type === 'boolean') rec[col.name] = false;
            else if (col.type === 'number' || col.type === 'integer') rec[col.name] = 0;
            else rec[col.name] = '';
          }
        }
        return rec;
      }

      case 'patch': {
        const target = this.resolveTargetTable(args[0], scope);
        const base = ev(1);
        const updates: Record<string, unknown> = {};
        for (let i = 2; i < args.length; i++) {
          const u = ev(i);
          if (u && typeof u === 'object' && !Array.isArray(u)) {
            Object.assign(updates, u);
          }
        }

        if (!target) {
          // Patching a record variable
          if (base && typeof base === 'object') {
            return { ...(base as Record<string, unknown>), ...updates };
          }
          return updates;
        }

        if (base && typeof base === 'object' && (base as any).__isDefault) {
          const maxId = target.rows.reduce((m, r) => Math.max(m, toNumber(getFieldCI(r, 'ID'))), 0);
          const created: Record<string, unknown> = { ...(base as Record<string, unknown>), ...updates };
          delete created.__isDefault;
          if (!created.ID) created.ID = maxId + 1;
          if (!created.Created) created.Created = new Date().toISOString();
          created.Modified = new Date().toISOString();
          target.rows.push(created);
          this.lastErrors[target.name] = [];
          return created;
        }

        // Update existing record
        let idx = target.rows.indexOf(base as Record<string, unknown>);
        if (idx === -1 && base && typeof base === 'object') {
          const baseId = getFieldCI(base as Record<string, unknown>, 'ID');
          if (!isBlankValue(baseId)) {
            idx = target.rows.findIndex((r) => powerFxEquals(getFieldCI(r, 'ID'), baseId));
          }
        }
        if (idx >= 0) {
          Object.assign(target.rows[idx], updates, { Modified: new Date().toISOString() });
          this.lastErrors[target.name] = [];
          return target.rows[idx];
        }
        // Fallback: merge & return
        return { ...(base && typeof base === 'object' ? (base as Record<string, unknown>) : {}), ...updates };
      }

      case 'remove': {
        const target = this.resolveTargetTable(args[0], scope);
        if (!target) return undefined;
        for (let i = 1; i < args.length; i++) {
          const toRem = ev(i);
          const list = Array.isArray(toRem) ? toRem : toRem ? [toRem] : [];
          for (const item of list) {
            let idx = target.rows.indexOf(item as Record<string, unknown>);
            if (idx === -1 && item && typeof item === 'object') {
              const id = getFieldCI(item as Record<string, unknown>, 'ID');
              if (!isBlankValue(id)) {
                idx = target.rows.findIndex((r) => powerFxEquals(getFieldCI(r, 'ID'), id));
              } else {
                const keys = Object.keys(item as Record<string, unknown>);
                idx = target.rows.findIndex((r) =>
                  keys.every((k) => powerFxEquals(getFieldCI(r, k), (item as Record<string, unknown>)[k]))
                );
              }
            }
            if (idx >= 0) target.rows.splice(idx, 1);
          }
        }
        return undefined;
      }

      case 'removeif': {
        const target = this.resolveTargetTable(args[0], scope);
        if (!target) return undefined;
        const condArgs = args.slice(1);
        for (let i = target.rows.length - 1; i >= 0; i--) {
          const row = target.rows[i];
          const rowScope = pushRecordScope(scope, row);
          if (condArgs.every((c) => toBool(this.evalNode(c, rowScope)))) {
            target.rows.splice(i, 1);
          }
        }
        return undefined;
      }

      case 'update': {
        const target = this.resolveTargetTable(args[0], scope);
        if (!target || args.length < 3) return undefined;
        const oldRec = ev(1);
        const newRec = ev(2);
        let idx = target.rows.indexOf(oldRec as Record<string, unknown>);
        if (idx === -1 && oldRec && typeof oldRec === 'object') {
          const oldObj = oldRec as Record<string, unknown>;
          const id = getFieldCI(oldObj, 'ID');
          if (!isBlankValue(id)) {
            idx = target.rows.findIndex((r) => powerFxEquals(getFieldCI(r, 'ID'), id));
          } else {
            const keys = Object.keys(oldObj);
            idx = target.rows.findIndex((r) =>
              keys.every((k) => powerFxEquals(getFieldCI(r, k), oldObj[k]))
            );
          }
        }
        if (idx >= 0) {
          const replaced = toRecordRow(newRec);
          target.rows[idx] = replaced;
          return replaced;
        }
        return undefined;
      }

      case 'updateif': {
        const target = this.resolveTargetTable(args[0], scope);
        if (!target || args.length < 3) return undefined;
        for (const row of target.rows) {
          const rowScope = pushRecordScope(scope, row);
          if (toBool(this.evalNode(args[1], rowScope))) {
            const patchObj = this.evalNode(args[2], rowScope);
            if (patchObj && typeof patchObj === 'object') Object.assign(row, patchObj);
          }
        }
        return target.rows;
      }

      // --- Table Queries ---
      case 'filter': {
        const { expr: tblExpr, alias } = unwrapAs(args[0]);
        const src = tblExpr ? this.evalNode(tblExpr, scope) : [];
        if (!Array.isArray(src)) return [];
        const conds = args.slice(1);
        return src.filter((row) => {
          const rObj = toRecordRow(row);
          const rowScope = pushRecordScope(scope, rObj, {
            aliases: alias ? { ...scope.aliases, [alias]: rObj } : scope.aliases,
          });
          return conds.every((c) => toBool(this.evalNode(c, rowScope)));
        });
      }

      case 'search': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const needle = toStringVal(ev(1)).toLowerCase();
        if (!needle) return src;
        const cols = args.slice(2).map((a) => extractColumnName(a, (n) => this.evalNode(n, scope)));
        return src.filter((row) =>
          cols.some((c) => toStringVal(this.getRecordField(toRecordRow(row), c)).toLowerCase().includes(needle))
        );
      }

      case 'lookup': {
        const { expr: tblExpr, alias } = unwrapAs(args[0]);
        const src = tblExpr ? this.evalNode(tblExpr, scope) : [];
        if (!Array.isArray(src)) return null;
        for (const row of src) {
          const rObj = toRecordRow(row);
          const rowScope = pushRecordScope(scope, rObj, {
            aliases: alias ? { ...scope.aliases, [alias]: rObj } : scope.aliases,
          });
          if (toBool(this.evalNode(args[1], rowScope))) {
            return args.length >= 3 ? this.evalNode(args[2], rowScope) : row;
          }
        }
        return null;
      }

      case 'groupby': {
        const src = ev(0);
        if (!Array.isArray(src) || args.length < 3) return [];
        const colNames = args.slice(1).map((a) => extractColumnName(a, (n) => this.evalNode(n, scope)));
        const groupCols = colNames.slice(0, -1);
        const groupedFieldName = colNames[colNames.length - 1];
        const buckets = new Map<string, { keys: Record<string, unknown>; rows: Record<string, unknown>[] }>();
        for (const row of src) {
          const rObj = toRecordRow(row);
          const keyVals: Record<string, unknown> = {};
          const keyParts: string[] = [];
          for (const gc of groupCols) {
            const v = this.getRecordField(rObj, gc);
            keyVals[gc] = v;
            keyParts.push(toStringVal(v).toLowerCase());
          }
          const bKey = keyParts.join('\u0001');
          let bucket = buckets.get(bKey);
          if (!bucket) {
            bucket = { keys: keyVals, rows: [] };
            buckets.set(bKey, bucket);
          }
          bucket.rows.push(rObj);
        }
        return Array.from(buckets.values()).map((b) => ({
          ...b.keys,
          [groupedFieldName]: b.rows,
        }));
      }

      case 'ungroup': {
        const src = ev(0);
        if (!Array.isArray(src) || args.length < 2) return [];
        const nestedCol = extractColumnName(args[1], (n) => this.evalNode(n, scope));
        const out: Record<string, unknown>[] = [];
        for (const row of src) {
          const rObj = toRecordRow(row);
          const nested = this.getRecordField(rObj, nestedCol);
          const parentRest = { ...rObj };
          delete parentRest[nestedCol];
          if (Array.isArray(nested)) {
            for (const sub of nested) {
              out.push({ ...parentRest, ...toRecordRow(sub) });
            }
          }
        }
        return out;
      }

      case 'sort': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const dir = args.length >= 3 ? toStringVal(ev(2)).toLowerCase() : 'ascending';
        const mult = dir === 'descending' ? -1 : 1;
        return [...src].sort((a, b) => {
          const va = this.evalNode(args[1], pushRecordScope(scope, toRecordRow(a)));
          const vb = this.evalNode(args[1], pushRecordScope(scope, toRecordRow(b)));
          if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
          return toStringVal(va).localeCompare(toStringVal(vb), undefined, { sensitivity: 'base' }) * mult;
        });
      }

      case 'sortbycolumns': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const pairs: { col: string; mult: number }[] = [];
        for (let i = 1; i < args.length; i += 2) {
          const col = extractColumnName(args[i], (n) => this.evalNode(n, scope));
          const dir = i + 1 < args.length ? toStringVal(ev(i + 1)).toLowerCase() : 'ascending';
          pairs.push({ col, mult: dir === 'descending' ? -1 : 1 });
        }
        return [...src].sort((a, b) => {
          for (const { col, mult } of pairs) {
            const va = getFieldCI(toRecordRow(a), col);
            const vb = getFieldCI(toRecordRow(b), col);
            const cmp =
              typeof va === 'number' && typeof vb === 'number'
                ? va - vb
                : toStringVal(va).localeCompare(toStringVal(vb), undefined, { sensitivity: 'base' });
            if (cmp !== 0) return cmp * mult;
          }
          return 0;
        });
      }

      case 'first': {
        const src = ev(0);
        return Array.isArray(src) && src.length > 0 ? src[0] : null;
      }
      case 'last': {
        const src = ev(0);
        return Array.isArray(src) && src.length > 0 ? src[src.length - 1] : null;
      }
      case 'firstn': {
        const src = ev(0);
        const n = args.length >= 2 ? toNumber(ev(1)) : 1;
        return Array.isArray(src) ? src.slice(0, n) : [];
      }
      case 'lastn': {
        const src = ev(0);
        const n = args.length >= 2 ? toNumber(ev(1)) : 1;
        return Array.isArray(src) ? src.slice(-n) : [];
      }
      case 'index': {
        const src = ev(0);
        const idx = toNumber(ev(1)) - 1; // 1-based in Power Fx
        return Array.isArray(src) && idx >= 0 && idx < src.length ? src[idx] : null;
      }

      case 'countrows': {
        const src = ev(0);
        return Array.isArray(src) ? src.length : 0;
      }

      case 'countif': {
        const src = ev(0);
        if (!Array.isArray(src)) return 0;
        const conds = args.slice(1);
        return src.filter((row) => {
          const rowScope = pushRecordScope(scope, toRecordRow(row));
          return conds.every((c) => toBool(this.evalNode(c, rowScope)));
        }).length;
      }

      case 'counta': {
        const src = ev(0);
        return Array.isArray(src) ? src.filter((r) => !isBlankValue(r)).length : 0;
      }

      case 'distinct': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const seen = new Set<string>();
        const out: Record<string, unknown>[] = [];
        for (const row of src) {
          const val = this.evalNode(args[1], pushRecordScope(scope, toRecordRow(row)));
          const key = toStringVal(val).toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ Value: val, Result: val });
          }
        }
        return out;
      }

      case 'forall': {
        const tableArg = args[0];
        let alias: string | undefined;
        let tableExpr = tableArg;
        if (tableArg?.type === 'As') {
          alias = tableArg.alias;
          tableExpr = tableArg.expr;
        }
        const src = tableExpr ? this.evalNode(tableExpr, scope) : [];
        if (!Array.isArray(src)) return [];
        // Snapshot array so mutations inside ForAll (like Remove) are safe
        const snapshot = [...src];
        const results: unknown[] = [];
        for (const row of snapshot) {
          const rObj = toRecordRow(row);
          const rowScope = pushRecordScope(scope, rObj, {
            aliases: alias ? { ...scope.aliases, [alias]: rObj } : scope.aliases,
          });
          results.push(args[1] ? this.evalNode(args[1], rowScope) : undefined);
        }
        return results;
      }

      case 'addcolumns': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        return src.map((row) => {
          const copy = toRecordRow(row);
          const rowScope = pushRecordScope(scope, copy);
          for (let i = 1; i + 1 < args.length; i += 2) {
            const colName = extractColumnName(args[i], (n) => this.evalNode(n, rowScope));
            copy[colName] = this.evalNode(args[i + 1], rowScope);
          }
          return copy;
        });
      }

      case 'renamecolumns': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const pairs: [string, string][] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          pairs.push([
            extractColumnName(args[i], (n) => this.evalNode(n, scope)),
            extractColumnName(args[i + 1], (n) => this.evalNode(n, scope)),
          ]);
        }
        return src.map((row) => {
          const copy = toRecordRow(row);
          for (const [oldCol, newCol] of pairs) {
            const val = getFieldCI(copy, oldCol);
            for (const k of Object.keys(copy)) {
              if (k.toLowerCase() === oldCol.toLowerCase()) delete copy[k];
            }
            copy[newCol] = val;
          }
          return copy;
        });
      }

      case 'showcolumns': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const cols = args.slice(1).map((a) => extractColumnName(a, (n) => this.evalNode(n, scope)));
        return src.map((row) => {
          const rObj = toRecordRow(row);
          const out: Record<string, unknown> = {};
          for (const c of cols) out[c] = getFieldCI(rObj, c);
          return out;
        });
      }

      case 'dropcolumns': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const dropSet = new Set(
          args.slice(1).map((a) => extractColumnName(a, (n) => this.evalNode(n, scope)).toLowerCase())
        );
        return src.map((row) => {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(toRecordRow(row))) {
            if (!dropSet.has(k.toLowerCase())) out[k] = v;
          }
          return out;
        });
      }

      case 'table': {
        const out: Record<string, unknown>[] = [];
        for (const a of args) {
          const v = this.evalNode(a, scope);
          if (Array.isArray(v)) out.push(...v.map(toRecordRow));
          else if (v !== undefined && v !== null) out.push(toRecordRow(v));
        }
        return out;
      }

      case 'sequence': {
        const count = Math.max(0, Math.min(1000, Math.floor(toNumber(ev(0)))));
        const start = args.length >= 2 ? toNumber(ev(1)) : 1;
        const step = args.length >= 3 ? toNumber(ev(2)) : 1;
        return Array.from({ length: count }, (_, i) => ({ Value: start + i * step }));
      }

      case 'shuffle': {
        const src = ev(0);
        if (!Array.isArray(src)) return [];
        const copy = [...src];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      }

      case 'sum':
      case 'average':
      case 'min':
      case 'max': {
        let nums: number[] = [];
        const first = ev(0);
        if (Array.isArray(first) && args.length >= 2) {
          nums = first.map((row) => toNumber(this.evalNode(args[1], pushRecordScope(scope, toRecordRow(row)))));
        } else {
          nums = args.map((a) => toNumber(this.evalNode(a, scope)));
        }
        if (nums.length === 0) return 0;
        if (fn === 'sum') return nums.reduce((a, b) => a + b, 0);
        if (fn === 'average') return nums.reduce((a, b) => a + b, 0) / nums.length;
        if (fn === 'min') return Math.min(...nums);
        return Math.max(...nums);
      }

      // --- Text ---
      case 'concatenate':
        return args.map((a) => toStringVal(this.evalNode(a, scope))).join('');

      case 'concat': {
        const src = ev(0);
        if (!Array.isArray(src)) return '';
        const sep = args.length >= 3 ? toStringVal(ev(2)) : '';
        return src
          .map((row) => toStringVal(this.evalNode(args[1], pushRecordScope(scope, toRecordRow(row)))))
          .join(sep);
      }

      case 'split': {
        const text = toStringVal(ev(0));
        const sep = toStringVal(ev(1));
        return (sep === '' ? text.split('') : text.split(sep)).map((part) => ({ Value: part }));
      }

      case 'lower':
        return toStringVal(ev(0)).toLowerCase();
      case 'upper':
        return toStringVal(ev(0)).toUpperCase();
      case 'proper':
        return toStringVal(ev(0)).replace(/\b\w/g, (c) => c.toUpperCase());
      case 'trim':
        return toStringVal(ev(0)).trim().replace(/\s+/g, ' ');
      case 'trimends':
        return toStringVal(ev(0)).trim();
      case 'len':
        return toStringVal(ev(0)).length;
      case 'left':
        return toStringVal(ev(0)).slice(0, Math.max(0, toNumber(ev(1))));
      case 'right': {
        const s = toStringVal(ev(0));
        const n = Math.max(0, toNumber(ev(1)));
        return n === 0 ? '' : s.slice(-n);
      }
      case 'mid': {
        const s = toStringVal(ev(0));
        const start = Math.max(0, toNumber(ev(1)) - 1); // 1-based
        const count = args.length >= 3 ? Math.max(0, toNumber(ev(2))) : s.length;
        return s.slice(start, start + count);
      }
      case 'substitute': {
        const s = toStringVal(ev(0));
        const find = toStringVal(ev(1));
        const repl = toStringVal(ev(2));
        if (!find) return s;
        return s.split(find).join(repl);
      }
      case 'replace': {
        const s = toStringVal(ev(0));
        const start = Math.max(0, toNumber(ev(1)) - 1);
        const count = Math.max(0, toNumber(ev(2)));
        const repl = toStringVal(ev(3));
        return s.slice(0, start) + repl + s.slice(start + count);
      }
      case 'startswith':
        return toStringVal(ev(0)).toLowerCase().startsWith(toStringVal(ev(1)).toLowerCase());
      case 'endswith':
        return toStringVal(ev(0)).toLowerCase().endsWith(toStringVal(ev(1)).toLowerCase());
      case 'find': {
        const needle = toStringVal(ev(0));
        const hay = toStringVal(ev(1));
        const start = args.length >= 3 ? Math.max(0, toNumber(ev(2)) - 1) : 0;
        const idx = hay.indexOf(needle, start);
        return idx === -1 ? null : idx + 1;
      }
      case 'ismatch': {
        const text = toStringVal(ev(0));
        const pattern = toStringVal(ev(1));
        try {
          // Power Apps IsMatch defaults to Complete match unless MatchOptions.Contains is specified
          const opts = args.length >= 3 ? toStringVal(ev(2)).toLowerCase() : 'complete';
          const flags = opts.includes('ignorecase') ? 'i' : '';
          const regex = opts.includes('contains')
            ? new RegExp(pattern, flags)
            : new RegExp(`^(?:${pattern})$`, flags);
          return regex.test(text);
        } catch {
          return false;
        }
      }
      case 'match': {
        const text = toStringVal(ev(0));
        const pattern = toStringVal(ev(1));
        try {
          const opts = args.length >= 3 ? toStringVal(ev(2)).toLowerCase() : 'contains';
          const flags = opts.includes('ignorecase') ? 'i' : '';
          const regex = opts.includes('complete') ? new RegExp(`^(?:${pattern})$`, flags) : new RegExp(pattern, flags);
          const m = regex.exec(text);
          if (!m) return null;
          return {
            FullMatch: m[0],
            StartMatch: m.index + 1,
            SubMatches: m.slice(1).map((v) => ({ Value: v ?? '' })),
          };
        } catch {
          return null;
        }
      }
      case 'matchall': {
        const text = toStringVal(ev(0));
        const pattern = toStringVal(ev(1));
        try {
          const opts = args.length >= 3 ? toStringVal(ev(2)).toLowerCase() : '';
          const flags = opts.includes('ignorecase') ? 'gi' : 'g';
          const regex = new RegExp(pattern, flags);
          const results: Record<string, unknown>[] = [];
          let m: RegExpExecArray | null;
          while ((m = regex.exec(text)) !== null) {
            results.push({
              FullMatch: m[0],
              StartMatch: m.index + 1,
              SubMatches: m.slice(1).map((v) => ({ Value: v ?? '' })),
            });
            if (m[0] === '') regex.lastIndex++;
          }
          return results;
        } catch {
          return [];
        }
      }
      case 'text': {
        const v = ev(0);
        const fmt = args.length >= 2 ? toStringVal(ev(1)) : '';
        if (v instanceof Date) return formatDatePowerFx(v, fmt);
        if (typeof v === 'string' && fmt && !Number.isNaN(Date.parse(v))) {
          return formatDatePowerFx(new Date(v), fmt);
        }
        if (typeof v === 'number' && fmt) {
          const decMatch = fmt.match(/\.([0#]+)/);
          if (decMatch) return v.toFixed(decMatch[1].length);
        }
        return toStringVal(v);
      }
      case 'value':
        return toNumber(ev(0));
      case 'isnumeric': {
        const v = ev(0);
        if (typeof v === 'number') return Number.isFinite(v);
        if (typeof v === 'string') return v.trim() !== '' && Number.isFinite(Number(v.trim().replace(',', '.')));
        return false;
      }
      case 'char':
        return String.fromCharCode(toNumber(ev(0)));
      case 'unichar':
        try {
          return String.fromCodePoint(toNumber(ev(0)));
        } catch {
          return '';
        }
      case 'encodeurl':
        return encodeURIComponent(toStringVal(ev(0)));
      case 'plaintext':
        return toStringVal(ev(0)).replace(/<[^>]+>/g, '');
      case 'json': {
        try {
          const val = ev(0);
          const fmt = args[1] ? toStringVal(ev(1)).toLowerCase() : '';
          const prepared = fmt.includes('ignorebinarydata') ? stripBinaryStrings(val) : val;
          return JSON.stringify(prepared, null, fmt.includes('indentfour') ? 4 : undefined);
        } catch {
          return '{}';
        }
      }
      case 'parsejson':
        try {
          return JSON.parse(toStringVal(ev(0)));
        } catch {
          return null;
        }

      // --- Math ---
      case 'abs':
        return Math.abs(toNumber(ev(0)));
      case 'round': {
        const n = toNumber(ev(0));
        const d = toNumber(ev(1));
        const p = Math.pow(10, d);
        return Math.round(n * p) / p;
      }
      case 'roundup': {
        const n = toNumber(ev(0));
        const d = toNumber(ev(1));
        const p = Math.pow(10, d);
        return Math.ceil(n * p) / p;
      }
      case 'rounddown': {
        const n = toNumber(ev(0));
        const d = toNumber(ev(1));
        const p = Math.pow(10, d);
        return Math.floor(n * p) / p;
      }
      case 'int':
        return Math.floor(toNumber(ev(0)));
      case 'trunc':
        return Math.trunc(toNumber(ev(0)));
      case 'mod': {
        const b = toNumber(ev(1));
        return b === 0 ? 0 : toNumber(ev(0)) % b;
      }
      case 'sqrt':
        return Math.sqrt(Math.max(0, toNumber(ev(0))));
      case 'power': {
        const r = Math.pow(toNumber(ev(0)), toNumber(ev(1)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'exp': {
        const r = Math.exp(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'sin': {
        const r = Math.sin(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'cos': {
        const r = Math.cos(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'tan': {
        const r = Math.tan(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'cot': {
        const t = Math.tan(toNumber(ev(0)));
        return t === 0 || !Number.isFinite(t) ? 0 : 1 / t;
      }
      case 'asin': {
        const r = Math.asin(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'acos': {
        const r = Math.acos(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'atan': {
        const r = Math.atan(toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'atan2': {
        // Power Fx signature: Atan2(x, y)
        const r = Math.atan2(toNumber(ev(1)), toNumber(ev(0)));
        return Number.isFinite(r) ? r : 0;
      }
      case 'degrees':
        return toNumber(ev(0)) * (180 / Math.PI);
      case 'radians':
        return toNumber(ev(0)) * (Math.PI / 180);
      case 'hex2dec': {
        const n = parseInt(toStringVal(ev(0)).trim(), 16);
        return Number.isFinite(n) ? n : 0;
      }
      case 'dec2hex': {
        const n = Math.trunc(toNumber(ev(0)));
        const places = args.length >= 2 ? Math.max(0, Math.trunc(toNumber(ev(1)))) : 0;
        const hex = n >= 0 ? n.toString(16) : (n >>> 0).toString(16);
        return hex.toUpperCase().padStart(places, '0');
      }
      case 'rand':
        return Math.random();
      case 'randbetween': {
        const lo = Math.ceil(toNumber(ev(0)));
        const hi = Math.floor(toNumber(ev(1)));
        return Math.floor(Math.random() * (hi - lo + 1)) + lo;
      }
      case 'pi':
        return Math.PI;

      // --- Date / Time ---
      case 'now':
        return this.getNow();
      case 'today': {
        const d = this.getNow();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
      }
      case 'date':
        return new Date(toNumber(ev(0)), toNumber(ev(1)) - 1, toNumber(ev(2)));
      case 'time':
        return new Date(1970, 0, 1, toNumber(ev(0)), toNumber(ev(1)), toNumber(ev(2)));
      case 'datetime':
        return new Date(toNumber(ev(0)), toNumber(ev(1)) - 1, toNumber(ev(2)), toNumber(ev(3)), toNumber(ev(4)), toNumber(ev(5)));
      case 'timezoneoffset': {
        const d = args.length >= 1 && ev(0) instanceof Date ? (ev(0) as Date) : this.getNow();
        return d.getTimezoneOffset();
      }
      case 'datediff': {
        const t1 = toComparableNumber(ev(0));
        const t2 = toComparableNumber(ev(1));
        const unit = toStringVal(args.length >= 3 ? ev(2) : 'days').toLowerCase();
        const diffMs = t2 - t1;
        if (unit.startsWith('milli')) return diffMs;
        if (unit.startsWith('sec')) return Math.trunc(diffMs / 1000);
        if (unit.startsWith('min')) return Math.trunc(diffMs / 60000);
        if (unit.startsWith('hour')) return Math.trunc(diffMs / 3600000);
        return Math.trunc(diffMs / 86400000);
      }
      case 'datevalue':
      case 'datetimevalue': {
        const s = toStringVal(ev(0)).trim();
        if (!s) return null;
        // Support "YYYY-MM-DD HH:MM" in all JS engines (including WebKit/Safari)
        const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') : s;
        const ms = Date.parse(normalized);
        return Number.isNaN(ms) ? null : new Date(ms);
      }
      case 'year': {
        const d = toValidDate(ev(0));
        return d ? d.getFullYear() : null;
      }
      case 'month': {
        const d = toValidDate(ev(0));
        return d ? d.getMonth() + 1 : null;
      }
      case 'day': {
        const d = toValidDate(ev(0));
        return d ? d.getDate() : null;
      }
      case 'weekday': {
        const d = toValidDate(ev(0));
        if (!d) return null;
        const start = args.length >= 2 ? toNumber(ev(1)) : 1; // 1 = Sunday (1..7), 2 = Monday (1..7)
        const jsDay = d.getDay(); // 0=Sun..6=Sat
        return start === 2 ? (jsDay === 0 ? 7 : jsDay) : jsDay + 1;
      }
      case 'hour': {
        const d = toValidDate(ev(0));
        return d ? d.getHours() : null;
      }
      case 'minute': {
        const d = toValidDate(ev(0));
        return d ? d.getMinutes() : null;
      }
      case 'second': {
        const d = toValidDate(ev(0));
        return d ? d.getSeconds() : null;
      }
      case 'istoday': {
        const d = toValidDate(ev(0));
        if (!d) return false;
        const now = this.getNow();
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
      }
      case 'edate': {
        const d = ev(0) instanceof Date ? new Date((ev(0) as Date).getTime()) : new Date();
        d.setMonth(d.getMonth() + Math.trunc(toNumber(ev(1))));
        return d;
      }
      case 'eomonth': {
        const d = ev(0) instanceof Date ? new Date((ev(0) as Date).getTime()) : new Date();
        return new Date(d.getFullYear(), d.getMonth() + Math.trunc(toNumber(ev(1))) + 1, 0);
      }
      case 'dateadd': {
        const base = ev(0) instanceof Date ? new Date((ev(0) as Date).getTime()) : new Date();
        const delta = toNumber(ev(1));
        const unit = toStringVal(ev(2) ?? 'days').toLowerCase();
        if (unit.startsWith('year')) base.setFullYear(base.getFullYear() + delta);
        else if (unit.startsWith('month')) base.setMonth(base.getMonth() + delta);
        else if (unit.startsWith('hour')) base.setHours(base.getHours() + delta);
        else if (unit.startsWith('min')) base.setMinutes(base.getMinutes() + delta);
        else if (unit.startsWith('sec')) base.setSeconds(base.getSeconds() + delta);
        else base.setDate(base.getDate() + delta);
        return base;
      }

      // --- Color ---
      case 'rgba':
        return makeColor(toNumber(ev(0)), toNumber(ev(1)), toNumber(ev(2)), args.length >= 4 ? toNumber(ev(3)) : 1);

      case 'colorvalue': {
        const raw = ev(0);
        return parseColorString(raw) || null;
      }

      case 'colorfade': {
        const base = ev(0);
        const color = isColor(base) ? base : parseColorString(base);
        const delta = toNumber(ev(1));
        return fadeColor(color, delta);
      }

      default:
        return undefined;
    }
  }

  private invokeSimulatedConnector(connector: string, action: string, args: unknown[]): unknown {
    this.connectorLogs = [
      ...this.connectorLogs.slice(-49),
      {
        id: this.nextLogId++,
        connector,
        action,
        args,
        timestamp: Date.now(),
      },
    ];

    const lowAction = action.toLowerCase();
    const shape = this.connectorShapes.get(`${connector.toLowerCase()}.${lowAction}`);
    const mockUsers = [
      {
        Id: 'mock-aad-user-1',
        DisplayName: this.user.FullName,
        Mail: this.user.Email,
        UserPrincipalName: this.user.Email,
        JobTitle: 'Preview User',
        Department: 'IT Operations',
      },
      {
        Id: 'mock-aad-user-2',
        DisplayName: 'Anna Weber',
        Mail: 'anna.weber@example.com',
        UserPrincipalName: 'anna.weber@example.com',
        JobTitle: 'Product Manager',
        Department: 'Digital',
      },
      {
        Id: 'mock-aad-user-3',
        DisplayName: 'Lukas Meyer',
        Mail: 'lukas.meyer@example.com',
        UserPrincipalName: 'lukas.meyer@example.com',
        JobTitle: 'Cloud Architect',
        Department: 'IT Operations',
      },
    ];
    if (lowAction.includes('searchuserv2')) {
      return { value: mockUsers };
    }
    if (lowAction.includes('searchuser')) {
      return shape?.unwrapValue ? { value: mockUsers } : mockUsers;
    }
    if (lowAction.includes('userphotometadata')) {
      return { HasPhoto: true, Id: 'mock-photo-1', ContentType: 'image/svg+xml' };
    }
    if (lowAction.includes('userphoto')) {
      return this.user.Image || this.app.resources['SampleImage'] || '';
    }
    if (lowAction.includes('myprofile') || lowAction.includes('userprofile') || lowAction.includes('manager')) {
      return {
        id: 'mock-aad-user-1',
        displayName: this.user.FullName,
        mail: this.user.Email,
        userPrincipalName: this.user.Email,
        jobTitle: 'Preview User',
        department: 'IT Operations',
      };
    }
    if (lowAction.includes('getemails')) {
      const emails = [1, 2, 3].map((idx) => ({
        Id: `msg-${idx}`,
        Subject: `Sample Notification #${idx}`,
        From: 'notifications@example.com',
        To: this.user.Email,
        BodyPreview: `Preview message body ${idx} for testing.`,
        DateTimeReceived: new Date(Date.now() - idx * 3600_000).toISOString(),
        IsRead: idx > 1,
      }));
      return lowAction.includes('v3') || lowAction.includes('v4') || shape?.unwrapValue ? { value: emails } : emails;
    }
    if (lowAction.includes('calendar') && lowAction.includes('get')) {
      const events = [1, 2, 3].map((idx) => ({
        id: `evt-${idx}`,
        subject: `Project Sync ${idx}`,
        start: new Date(Date.now() + idx * 86400_000).toISOString(),
        end: new Date(Date.now() + idx * 86400_000 + 3600_000).toISOString(),
        location: idx === 1 ? 'Microsoft Teams' : `Room ${idx}01`,
      }));
      return shape?.unwrapValue ? { value: events } : events;
    }
    if (lowAction.includes('listmytasks') || lowAction.includes('listtasks')) {
      return {
        value: [1, 2, 3].map((idx) => ({
          id: `task-${idx}`,
          title: `Review item #${idx}`,
          percentComplete: idx === 1 ? 100 : idx === 2 ? 50 : 0,
          dueDateTime: new Date(Date.now() + idx * 86400_000).toISOString(),
        })),
      };
    }
    if (lowAction.includes('listplans')) {
      return { value: [{ id: 'plan-1', title: 'Project Plan' }] };
    }
    if (lowAction.includes('getallteams') || lowAction.includes('listownedgroups')) {
      return { value: [{ id: 'team-1', displayName: 'Engineering Team', description: 'Preview Team' }] };
    }
    if (lowAction.includes('getchannels')) {
      return { value: [{ id: 'ch-1', displayName: 'General' }] };
    }
    if (lowAction.includes('getlocation')) {
      return {
        name: 'Berlin',
        point: { coordinates: [52.52, 13.405] },
        address: { formattedAddress: 'Berlin, Germany' },
      };
    }
    if (lowAction === 'predict') {
      return {
        text: 'Mock AI prediction result',
        predictionOutput: { text: 'Mock AI prediction result' },
        results: [{ label: 'General', score: 0.94 }],
      };
    }
    if (lowAction.includes('sendemail')) {
      return { status: 'mock-sent' };
    }
    if (shape && (shape.fields.length > 0 || /^(get|list|search|fetch|load|find)/.test(lowAction))) {
      const fields = shape.fields.length > 0 ? shape.fields : ['Id', 'Name', 'Title', 'Value'];
      const rows = [1, 2, 3].map((idx) => {
        const rec: Record<string, unknown> = {};
        for (const f of fields) {
          const fl = f.toLowerCase();
          if (fl === 'id') rec[f] = `mock-${idx}`;
          else if (fl.includes('email') || fl.includes('mail')) rec[f] = this.user.Email;
          else if (fl.includes('date') || fl.includes('time')) rec[f] = new Date(Date.now() - idx * 3600_000).toISOString();
          else if (fl.includes('count') || fl.includes('score') || fl.includes('amount')) rec[f] = idx * 10;
          else if (fl.startsWith('is') || fl.startsWith('has') || fl.includes('active')) rec[f] = idx <= 2;
          else rec[f] = `${action} ${f} ${idx}`;
        }
        return rec;
      });
      return shape.unwrapValue ? { value: rows } : rows;
    }
    return { value: [] };
  }
}
