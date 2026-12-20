import type { ControlNode, DataColumnSchema, DataSourceSchema, ParsedApp } from '../msapp/types';
import type { AstNode } from '../engine/ast';
import { parsePowerFx } from '../engine/parser';
import type { MockUser } from '../engine/runtime';

export interface MockDbOptions {
  rowsPerTable?: number;
}

export interface MockDbRelation {
  fromSource: string;
  fromColumn: string;
  toSource: string;
  toColumn: string;
}

export interface MockDbResult {
  tables: Record<string, Record<string, unknown>[]>;
  relations: MockDbRelation[];
  lookupTableNames: string[];
  totalRows: number;
}

interface LookupHint {
  sourceName: string;
  keyCol: string;
  keyVal: string;
  valCol: string;
  ruleProp: string;
  inColorValue: boolean;
}

interface ColumnLiteralHint {
  sourceName: string;
  column: string;
  value: string;
}

const FIRST_NAMES = [
  'Anna', 'Lukas', 'Sophie', 'Maximilian', 'Julia', 'Tobias', 'Hannah', 'Daniel',
  'Laura', 'Stefan', 'Elena', 'Markus', 'Clara', 'Felix', 'Nina', 'Patrick',
  'Marie', 'Christian', 'Sarah', 'Andreas', 'Lea', 'Michael', 'Katharina', 'Jan', 'Eva',
];

const LAST_NAMES = [
  'Weber', 'Schneider', 'Fischer', 'Meyer', 'Wagner', 'Becker', 'Hoffmann', 'Schäfer',
  'Koch', 'Bauer', 'Richter', 'Klein', 'Wolf', 'Schröder', 'Neumann', 'Schwarz',
  'Zimmermann', 'Braun', 'Krüger', 'Hofmann', 'Hartmann', 'Lange', 'Schmitt', 'Werner', 'Krause',
];

const COMPANIES = [
  'Nordstern Logistics GmbH', 'AlpenTech Systems AG', 'RheinWerk Digital GmbH',
  'Hanseatic Cloud Services', 'Bavaria Cloud Solutions', 'Elbe Data Consulting',
  'MainCore Mobility AG', 'SüdWest Engineering GmbH', 'Vektor Industrial GmbH',
];

const CITIES = [
  'Frankfurt am Main', 'München', 'Hamburg', 'Berlin', 'Köln', 'Stuttgart', 'Düsseldorf', 'Zürich', 'Wien',
];

const DEPARTMENTS = ['IT Operations', 'Engineering', 'Finance', 'Human Resources', 'Logistics', 'Sales', 'Security', 'Product'];

const APP_NAMES = [
  'Operations Portal', 'Team Scheduling Hub', 'Maintenance Tracker', 'Logistics Dispatch Service',
  'Identity & Access Core', 'Finance Gateway', 'Global Service Desk', 'System Telemetry Cloud',
  'Asset Compliance Manager', 'Incident Command Center', 'Supplier Onboarding Suite', 'HR Self-Service Hub',
  'Warehouse Scanner Pro', 'Travel Expense Flow', 'Quality Audit Portal', 'Customer CRM Bridge',
  'Facility Booking App', 'Order Fulfillment Desk', 'Analytics Lakehouse UI', 'Mobile Field Service',
  'Contract Lifecycle Hub', 'Release Gate Monitor', 'Training Academy Portal', 'Partner API Gateway', 'Payroll Sync Monitor',
];

const PROJECT_NAMES = [
  'Cloud Migration 2026', 'ERP Modernization', 'Zero-Trust Rollout', 'Mobile Field App v2',
  'Customer Portal Redesign', 'Automated QA Pipeline', 'Data Warehouse Consolidation', 'IoT Sensor Fleet',
  'Core Platform Transition', 'Service Desk AI Assist', 'Compliance Dashboard', 'Supply Chain Visibility',
];

const STATUSES = ['Active', 'Open', 'In Progress', 'Pending Review', 'Completed', 'On Hold'];
const PRIORITIES = ['High', 'Medium', 'Low', 'Critical'];
const CATEGORIES = ['Infrastructure', 'Operations', 'Finance', 'Workplace', 'Security', 'Customer'];
const BU_GROUPS = ['BU-A,BU-B', 'BU-C', 'BU-D,BU-A', 'BU-E', 'BU-B,BU-F', 'BU-G', 'BU-A', 'BU-C,BU-E', 'BU-D,BU-F', 'BU-B,BU-G'];

function walkAst(
  node: AstNode,
  visit: (n: AstNode, ancestors: AstNode[]) => void,
  ancestors: AstNode[] = []
): void {
  visit(node, ancestors);
  const nextAnc = [...ancestors, node];
  switch (node.type) {
    case 'Unary':
    case 'Percent':
      walkAst(node.operand, visit, nextAnc);
      break;
    case 'Binary':
      walkAst(node.left, visit, nextAnc);
      walkAst(node.right, visit, nextAnc);
      break;
    case 'Member':
      walkAst(node.object, visit, nextAnc);
      break;
    case 'Call':
      walkAst(node.callee, visit, nextAnc);
      for (const a of node.args) walkAst(a, visit, nextAnc);
      break;
    case 'Record':
      for (const e of node.entries) walkAst(e.value, visit, nextAnc);
      break;
    case 'Table':
      for (const it of node.items) walkAst(it, visit, nextAnc);
      break;
    case 'As':
      walkAst(node.expr, visit, nextAnc);
      break;
    case 'Sequence':
      for (const s of node.statements) walkAst(s, visit, nextAnc);
      break;
  }
}

function isPlaceholderToken(s: string): boolean {
  return /^(__[A-Za-z0-9_]+__|\[[A-Za-z0-9_ -]+\]|\{\{[A-Za-z0-9_ .-]+\}\}|\$\{[A-Za-z0-9_ .-]+\}|%[A-Za-z0-9_]+%)$/.test(
    s.trim()
  );
}

function formatPlaceholderLabel(token: string): string {
  const inner = token
    .replace(/^__+|_+$/g, '')
    .replace(/^\[+|\]+$/g, '')
    .replace(/^\{\{|\}\}$/g, '')
    .replace(/^\$\{|\}$/g, '')
    .replace(/^%|%$/g, '')
    .replace(/^_+|_+$/g, '');
  return inner
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => {
      const up = w.toUpperCase();
      if (['ID', 'BU', 'BI', 'UTC', 'SMS', 'URL', 'APPID', 'OUTAGEID', 'UTCTIME'].includes(up)) return up;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

function buildSyntheticTemplate(
  colName: string,
  placeholders: string[],
  isHtml: boolean,
  rowIndex: number
): string {
  const findTok = (substr: string) => placeholders.find((p) => p.toLowerCase().includes(substr));
  const statusTok = findTok('status');
  const appTok = findTok('application') || findTok('appname') || findTok('system');
  const appIdTok = findTok('appid');
  const headerTok = findTok('header') || findTok('title');
  const ticketTok = findTok('ticket');
  const utcTok = findTok('utctime');
  const descTok = placeholders.find(
    (p) => p.toLowerCase().includes('description') && !p.toLowerCase().includes('sms')
  );
  const smsDescTok = findTok('smsdescription');
  const impactTok = findTok('serviceimpact');
  const tagColorTok = findTok('tag_color') || findTok('color');
  const senderTok = findTok('sender');
  const receiversTok = findTok('receiver');

  const lowCol = colName.toLowerCase();
  const variantTag = rowIndex > 0 ? ` [Variant ${rowIndex + 1}]` : '';

  // 1. Single-line Subject / Title template
  if (!isHtml && (lowCol.includes('subject') || lowCol.includes('betreff') || lowCol.includes('title'))) {
    const parts: string[] = [];
    if (statusTok) parts.push(`[${statusTok}]`);
    if (appTok) parts.push(appTok);
    if (appIdTok) parts.push(`(${appIdTok})`);
    if (ticketTok) parts.push(`— ${ticketTok}`);
    if (utcTok) parts.push(`(${utcTok} UTC)`);
    const used = new Set([statusTok, appTok, appIdTok, ticketTok, utcTok].filter(Boolean));
    for (const p of placeholders) {
      if (!used.has(p)) parts.push(p);
    }
    return (parts.join(' ') || `Notification${variantTag}`) + variantTag;
  }

  // 2. HTML Email / Rich Template
  if (isHtml) {
    const used = new Set<string>();
    const mark = (t?: string) => {
      if (t) used.add(t);
      return t;
    };
    if (tagColorTok) used.add(tagColorTok);

    const accentBg = tagColorTok || '#05164d';
    const titleExpr = mark(headerTok) || mark(appTok) || 'Notification';
    const badgeHtml = mark(statusTok)
      ? `<span style="display:inline-block;background:${accentBg};color:#ffffff;font-weight:700;font-size:12px;padding:3px 10px;border-radius:99px;letter-spacing:0.4px;">${statusTok}</span>`
      : '';
    const appLine = [mark(appTok), mark(appIdTok) ? `(${appIdTok})` : ''].filter(Boolean).join(' ');
    const timeBadge = mark(utcTok) ? `<span style="font-size:12px;color:#cbd5e1;">${utcTok} UTC</span>` : '';

    const bodyParts: string[] = [];
    if (mark(descTok)) {
      bodyParts.push(`<div style="font-size:14px;line-height:1.55;color:#1e293b;margin-bottom:14px;">${descTok}</div>`);
    }
    if (mark(smsDescTok)) {
      bodyParts.push(`<div style="font-size:13px;line-height:1.45;color:#334155;background:#f8fafc;border-left:3px solid ${accentBg};padding:8px 12px;margin-bottom:14px;"><b>Summary:</b> ${smsDescTok}</div>`);
    }
    if (mark(impactTok)) {
      bodyParts.push(`<div style="margin-bottom:14px;">${impactTok}</div>`);
    }

    const footerTokens = [mark(senderTok), mark(receiversTok)].filter(Boolean) as string[];
    const metaRows = placeholders
      .filter((p) => !used.has(p))
      .map(
        (p, idx) =>
          `<tr style="background:${idx % 2 === 0 ? '#f8fafc' : '#ffffff'};">` +
          `<td style="padding:7px 12px;font-weight:600;color:#475569;width:36%;border-bottom:1px solid #e2e8f0;">${formatPlaceholderLabel(p)}</td>` +
          `<td style="padding:7px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${p}</td>` +
          `</tr>`
      )
      .join('');

    const metaTable = metaRows
      ? `<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;font-size:13px;margin-top:8px;">${metaRows}</table>`
      : '';

    const footerHtml = footerTokens.length
      ? `<div style="padding:10px 18px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">Sent by ${senderTok || 'Notification Team'} ${receiversTok || ''}</div>`
      : '';

    return (
      `<div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;background:#ffffff;">` +
      `<div style="background:#05164d;color:#ffffff;padding:14px 18px;">` +
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">${badgeHtml}${timeBadge}</div>` +
      `<div style="font-size:18px;font-weight:700;">${titleExpr}</div>` +
      (appLine ? `<div style="font-size:12px;color:#cbd5e1;margin-top:2px;">${appLine}</div>` : '') +
      `</div>` +
      `<div style="padding:16px 18px;">${bodyParts.join('')}${metaTable}</div>` +
      footerHtml +
      `</div>`
    );
  }

  // 3. Plain-text / SMS body template
  const lines: string[] = [];
  const used = new Set<string>();
  if (appTok) {
    lines.push(`${appTok}${statusTok ? ` [${statusTok}]` : ''}`);
    used.add(appTok);
    if (statusTok) used.add(statusTok);
  }
  const mainBody = smsDescTok || descTok;
  if (mainBody) {
    lines.push(mainBody);
    used.add(mainBody);
  }
  for (const p of placeholders) {
    if (used.has(p)) continue;
    lines.push(`${formatPlaceholderLabel(p)}: ${p}`);
  }
  return lines.join('\n');
}

function inferLookupValue(hint: LookupHint, appWidth = 1366): string {
  if (hint.ruleProp.startsWith('Color_#')) {
    return hint.ruleProp.slice('Color_'.length);
  }
  const k = hint.keyVal.toLowerCase();
  const prop = hint.ruleProp.toLowerCase();

  // 1. Color tokens
  if (hint.inColorValue || k.startsWith('clr_') || k.includes('color') || k.includes('colour')) {
    if (k.includes('bck') || k.includes('backdrop') || k.includes('overlay')) return 'rgba(15, 23, 42, 0.45)';
    if (k.includes('scrfill') || k.includes('screen')) return '#f1f5f9';
    if (k.includes('warn') || k.includes('err') || k.includes('danger')) return '#dc2626';
    if (k.includes('high') || k.includes('accent')) return '#f59e0b';
    if (k.includes('hdfill') || k.includes('header')) return '#05164d';
    if (k.includes('scrhdfnt')) return '#0f172a';
    if (k.includes('hdfnt')) return '#ffffff';
    if (k.includes('btnfillhov')) return '#1d4ed8';
    if (k.includes('btnfill')) return '#05164d';
    if (k.includes('btnfnthov')) return '#ffffff';
    if (k.includes('btnfnt')) return '#ffffff';
    if (k.includes('btnbrdhov')) return '#1d4ed8';
    if (k.includes('btnbrd')) return '#05164d';
    if (k.includes('icohov')) return '#1d4ed8';
    if (k.includes('ico')) return '#05164d';
    if (k.includes('lstfillhov')) return '#dbeafe';
    if (k.includes('lstfillcho') || k.includes('fillcho')) return '#dbeafe';
    if (k.includes('lstfnthov')) return '#05164d';
    if (k.includes('lstfnt')) return '#1e293b';
    if (k.includes('fldbrdfoc')) return '#2563eb';
    if (k.includes('fldbrdedit')) return '#3b82f6';
    if (k.includes('fldbrdhov')) return '#1d4ed8';
    if (k.includes('fldbrd')) return '#cbd5e1';
    if (k.includes('fldfillhov')) return '#eff6ff';
    if (k.includes('pnlfldfill')) return '#e2e8f0';
    if (k.includes('fldfill')) return '#ffffff';
    if (k.includes('fldfnthov')) return '#0f172a';
    if (k.includes('fldfnt')) return '#0f172a';
    if (k.includes('lblfnt')) return '#475569';
    if (k.includes('pnlbrd')) return '#cbd5e1';
    if (k.includes('pnllstfill') || k.includes('pnlfill')) return '#ffffff';
    if (prop.includes('border')) return '#cbd5e1';
    if (prop.includes('fill')) return '#ffffff';
    return '#0f172a';
  }

  // 2. Font family
  if (prop === 'font' || k.startsWith('fnt_')) {
    return k.includes('mono') ? 'monospace' : 'Open Sans';
  }

  // 3. Font size (realistic PowerApps pt sizes)
  if (prop === 'size' || k.startsWith('fsz_')) {
    if (k.includes('hd') || k.includes('title')) return '14';
    if (k.includes('lbl_mobil')) return '10';
    if (k.includes('lbl') || k.includes('small')) return '9';
    return '11';
  }

  // 4a. Widths
  if (k.startsWith('wdt_') || k.startsWith('wid_') || k.includes('width') || prop === 'width') {
    if (k.includes('pnl') || k.includes('panel') || k.includes('col') || k.includes('card')) {
      return String(appWidth >= 900 ? Math.max(280, Math.floor((appWidth - 106) / 3)) : Math.max(240, Math.floor(appWidth * 0.92)));
    }
    if (k.includes('icosmall')) return '26';
    if (k.includes('ico')) return '36';
    if (k.includes('btn')) return '120';
    if (k.includes('lbl')) return '140';
    if (k.includes('fld') || k.includes('txt')) return '240';
    return '200';
  }

  // 4. Heights / sizes
  if (prop === 'height' || prop === 'width' || k.startsWith('hgt_')) {
    if (k.includes('icosmall')) return '26';
    if (k.includes('ico')) return '36';
    if (k.includes('hd')) return '40';
    if (k.includes('btn')) return '44';
    if (k.includes('lbl')) return '22';
    return '38';
  }

  // 5. Border radii
  if (prop.startsWith('radius') || k.startsWith('rad_')) {
    if (k.includes('pnl')) return '10';
    if (k.includes('btn') || k.includes('hd')) return '6';
    return '4';
  }

  // 6. Border thickness
  if (prop.includes('borderthickness') || k.startsWith('brd_')) {
    return k.includes('foc') ? '2' : '1';
  }

  // 7. Dropdown / list values
  if (k.includes('select') || k.includes('bu_') || k.includes('list')) {
    return 'BU-A;BU-B;BU-C;BU-D;BU-E;BU-F';
  }

  // 8. HTML content
  if (prop === 'htmltext' || k.startsWith('html_')) {
    if (k.includes('impressum')) {
      return '<div style="font-family:sans-serif;line-height:1.5"><h3>Impressum &amp; Info (Mock-DB)</h3><p>Automatisch erzeugte Vorschau-Daten für <b>' + hint.keyVal + '</b>.</p><p>Alle Einträge lassen sich jederzeit in der <i>Mock-DB</i> bearbeiten oder als JSON/CSV importieren.</p></div>';
    }
    return '<div style="font-family:sans-serif;line-height:1.45"><b>' + hint.keyVal + '</b><p>Automatischer Mock-DB-Hinweis. Bearbeitbar im Mock-DB-Panel.</p></div>';
  }

  const nice = hint.keyVal.replace(/^(btn|ico|txt|lbl|drp|gal|pnl)_/i, '').replace(/_/g, ' ');
  return `Info: ${nice}`;
}

function makeAvatarSvg(initials: string, idx: number): string {
  const palette = ['#2563eb', '#0891b2', '#4f46e5', '#059669', '#d97706', '#db2777'];
  const bg = palette[idx % palette.length];
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="24" font-weight="600">${initials}</text></svg>`
    )
  );
}

const COLOR_SWATCHES: ReadonlyArray<{ name: string; hex: string; r: number; g: number; b: number }> = [
  { name: 'Navy', hex: '#05164d', r: 5, g: 22, b: 77 },
  { name: 'Royal Blue', hex: '#2563eb', r: 37, g: 99, b: 235 },
  { name: 'Teal', hex: '#0891b2', r: 8, g: 145, b: 178 },
  { name: 'Green', hex: '#16a34a', r: 22, g: 163, b: 74 },
  { name: 'Amber', hex: '#d97706', r: 217, g: 119, b: 6 },
  { name: 'Red', hex: '#dc2626', r: 220, g: 38, b: 38 },
  { name: 'Violet', hex: '#7c3aed', r: 124, g: 58, b: 237 },
  { name: 'Slate', hex: '#475569', r: 71, g: 85, b: 105 },
];

const PERSON_COL_KEYWORDS = [
  'author', 'editor', 'owner', 'assign', 'person', 'manager', 'reserved',
  'employee', 'requester', 'approver', 'creator', 'createdby', 'modifiedby',
  'submittedby', 'bookedby', 'requestedby', 'contact', 'mitarbeiter', 'user',
];

function collectPersonColumnHints(app: ParsedApp): Set<string> {
  const hints = new Set<string>();
  const re = /\b([A-Za-z_][A-Za-z0-9_]*)\.(Email|DisplayName|Claims|Department)\b/g;
  const seen = new Set<ControlNode>();
  const visit = (node: ControlNode) => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    for (const script of Object.values(node.rules || {})) {
      if (!script) continue;
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(script)) !== null) {
        hints.add(m[1].toLowerCase());
      }
    }
    for (const ch of node.children || []) visit(ch);
  };
  if (app.appControl) visit(app.appControl);
  for (const scr of app.screens) visit(scr);
  for (const comp of Object.values(app.components || {})) visit(comp);
  return hints;
}

function generateColumnValue(
  col: DataColumnSchema,
  rowIndex: number,
  user: MockUser,
  tableName: string,
  fkValues?: unknown[],
  literalPool?: string[],
  personColumnHints?: Set<string>
): unknown {
  const n = col.name.toLowerCase();
  const fn = FIRST_NAMES[rowIndex % FIRST_NAMES.length];
  const ln = LAST_NAMES[(rowIndex * 3 + 1) % LAST_NAMES.length];
  const fullName = `${fn} ${ln}`;
  const email = `${fn.toLowerCase()}.${ln.toLowerCase()}@example.com`;

  // Foreign key value from parent table takes highest priority
  if (fkValues && fkValues.length > 0) {
    return fkValues[rowIndex % fkValues.length];
  }

  if (n === 'id') return rowIndex + 1;

  // SharePoint / Dataverse Person object columns (Author, Editor, Owner, AssignedTo, ReservedBy, Employee, ...)
  if (col.type === 'object') {
    if (personColumnHints?.has(n) || PERSON_COL_KEYWORDS.some((kw) => n.includes(kw))) {
      const isCurrent = rowIndex === 0 || rowIndex === 1;
      const personEmail = isCurrent ? user.Email : email;
      const personName = isCurrent ? user.FullName : fullName;
      return {
        DisplayName: personName,
        Email: personEmail,
        Claims: `i:0#.f|membership|${personEmail}`,
        Department: 'IT Operations',
        JobTitle: isCurrent ? 'Preview User' : 'Team Member',
        Picture: '',
      };
    }
    if (n.includes('status') || n.includes('choice') || n.includes('category') || n.includes('priority')) {
      return { Value: (literalPool && literalPool[rowIndex % literalPool.length]) || STATUSES[rowIndex % STATUSES.length] };
    }
    return { Value: `${col.displayName || col.name} ${rowIndex + 1}` };
  }

  if (col.type === 'boolean') {
    if (n === 'managed' || n.includes('deleted') || n.includes('archived')) return false;
    if (n === 'active' || n === 'enabled' || n === 'isactive' || n === 'appactive') return rowIndex < 12 ? true : rowIndex % 5 !== 0;
    if (n.includes('approved') || n.includes('done') || n.includes('completed')) return rowIndex % 2 === 0;
    return rowIndex % 3 !== 0;
  }

  if (col.type === 'date' || n === 'created' || n === 'modified' || n.endsWith('date') || n.endsWith('datum') || n.includes('timestamp') || n.includes('downtime') || n.includes('escalation') || n === 'nextupdate') {
    const hoursAgo = n.includes('end') ? Math.max(0.5, rowIndex * 1.5) : (rowIndex + 1) * 2;
    const d = n.includes('due') || n === 'nextupdate'
      ? new Date(Date.now() + (rowIndex + 1) * 3600_000)
      : new Date(Date.now() - hoursAgo * 3600_000);
    // String timestamp fields (e.g. Start/End/NextUpdate) use "YYYY-MM-DD HH:MM"
    if (col.type === 'string' && (n.includes('downtime') || n.includes('escalation') || n === 'nextupdate')) {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
    return d.toISOString();
  }
  if (n.includes('duration')) {
    return ['30 min', '1 hour', '2 hours', '45 min', '3 hours'][rowIndex % 5];
  }
  if (n === 'templatename') {
    return ['Standard', 'Preparation', 'De-Escalation', 'Resolved', 'Update'][rowIndex % 5];
  }

  if (col.type === 'integer' || col.type === 'number') {
    const swatch = COLOR_SWATCHES[rowIndex % COLOR_SWATCHES.length];
    if (n === 'red') return swatch.r;
    if (n === 'green') return swatch.g;
    if (n === 'blue') return swatch.b;
    if (n.includes('sequence') || n.includes('order') || n.includes('index')) return rowIndex + 1;
    if (n.includes('price') || n.includes('preis') || n.includes('amount') || n.includes('betrag') || n.includes('cost') || n.includes('budget')) {
      return Number(((rowIndex + 1) * 149.5).toFixed(2));
    }
    if (n.includes('percent') || n.includes('progress')) return Math.min(100, (rowIndex + 1) * 15);
    if (n.includes('rating') || n.includes('score')) return (rowIndex % 5) + 1;
    if (n.includes('year') || n.includes('jahr')) return 2026 - (rowIndex % 3);
    if (n.includes('qty') || n.includes('quantity') || n.includes('menge') || n.includes('count')) return (rowIndex % 8) + 1;
    return (rowIndex + 1) * 10;
  }

  if (n === 'hex' || n === 'hexcolor' || n === 'colorhex') {
    return COLOR_SWATCHES[rowIndex % COLOR_SWATCHES.length].hex;
  }
  if (n === 'colorname') {
    return COLOR_SWATCHES[rowIndex % COLOR_SWATCHES.length].name;
  }

  // Use formula-discovered literal pool when appropriate (e.g. Status, Category, Type)
  if (literalPool && literalPool.length > 0 && !n.includes('email') && !n.includes('name') && !n.includes('id')) {
    return literalPool[rowIndex % literalPool.length];
  }

  // Semantic string synthesis (DE & EN)
  if (n.includes('sendermail') || n === 'frommail') {
    return 'notifications@example.com';
  }
  if (n === 'email' || n === 'mail' || n === 'refuser' || n === 'useremail' || n.endsWith('email')) {
    return rowIndex === 0 || n === 'refuser' ? user.Email.toLowerCase() : email;
  }
  if (n === 'fullname' || n === 'displayname' || n === 'username' || n === 'mitarbeiter' || n === 'employee' || n === 'contact') {
    return rowIndex === 0 ? user.FullName : fullName;
  }
  if (n === 'firstname' || n === 'vorname') return rowIndex === 0 ? user.FullName.split(' ')[0] : fn;
  if (n === 'lastname' || n === 'nachname') return rowIndex === 0 ? user.FullName.split(' ').slice(1).join(' ') || 'Mustermann' : ln;
  if (n === 'sms' || n.includes('phone') || n.includes('telefon') || n.includes('mobile') || n.includes('handy')) {
    return `+49151000000${String(10 + rowIndex).padStart(2, '0')}`;
  }
  if (n === 'appid' || n === 'refapp' || n === 'refappid') {
    return `APP-${String(rowIndex + 1).padStart(3, '0')}`;
  }
  if (n.includes('ticketno') || n.includes('ticketnumber')) {
    return `INC${String(104200 + rowIndex)}`;
  }
  if (n === 'outageid' || n === 'shortid') {
    return `REF-${String(202600 + rowIndex)}`;
  }
  if (n.endsWith('id') || n.endsWith('code') || n.endsWith('sku') || n.endsWith('number') || n.endsWith('nummer')) {
    const prefix = (tableName.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'REC').toUpperCase();
    return `${prefix}-${String(rowIndex + 1).padStart(3, '0')}`;
  }
  if (n === 'appname' || n === 'system' || n === 'application') {
    return APP_NAMES[rowIndex % APP_NAMES.length];
  }
  if (n.includes('project') || n.includes('projekt')) {
    return PROJECT_NAMES[rowIndex % PROJECT_NAMES.length];
  }
  if (n.includes('company') || n.includes('firma') || n.includes('customer') || n.includes('kunde') || n.includes('vendor')) {
    return COMPANIES[rowIndex % COMPANIES.length];
  }
  if (n === 'bu' || n.includes('businessunit')) {
    return BU_GROUPS[rowIndex % BU_GROUPS.length];
  }
  if (n === 'bi') return `BI-${100 + rowIndex}`;
  if (n.includes('org') || n.includes('department') || n.includes('abteilung') || n.includes('team')) {
    return DEPARTMENTS[rowIndex % DEPARTMENTS.length];
  }
  if (n.includes('city') || n.includes('stadt') || n.includes('location') || n.includes('standort')) {
    return CITIES[rowIndex % CITIES.length];
  }
  if (n.includes('country') || n.includes('land')) return ['DE', 'AT', 'CH'][rowIndex % 3];
  if (n.includes('status') || n.includes('state')) return STATUSES[rowIndex % STATUSES.length];
  if (n.includes('prio')) return PRIORITIES[rowIndex % PRIORITIES.length];
  if (n.includes('cat') || n.includes('kat') || n.includes('type') || n.includes('typ')) return CATEGORIES[rowIndex % CATEGORIES.length];
  if (n.includes('url') || n.includes('link') || n.includes('website')) return `https://portal.example.com/item/${rowIndex + 1}`;
  if (n.includes('image') || n.includes('photo') || n.includes('avatar') || n.includes('bild')) {
    return makeAvatarSvg(`${fn[0]}${ln[0]}`, rowIndex);
  }
  if (n === 'title' || n === 'name' || n === 'subject' || n === 'betreff') {
    const lowTbl = tableName.toLowerCase();
    if (lowTbl.includes('app')) return APP_NAMES[rowIndex % APP_NAMES.length];
    if (lowTbl.includes('project') || lowTbl.includes('projekt')) return PROJECT_NAMES[rowIndex % PROJECT_NAMES.length];
    if (lowTbl.includes('user') || lowTbl.includes('subscr') || lowTbl.includes('employee') || lowTbl.includes('contact')) {
      return rowIndex === 0 ? user.FullName : fullName;
    }
    return `${tableName} #${rowIndex + 1}`;
  }
  if (n.includes('desc') || n.includes('beschr') || n.includes('info') || n.includes('note') || n.includes('comment') || n.includes('notiz')) {
    return `Automatisch erzeugter Mockup-Eintrag #${rowIndex + 1} (${DEPARTMENTS[rowIndex % DEPARTMENTS.length]})`;
  }
  return `${col.displayName || col.name} ${rowIndex + 1}`;
}

export function createMockRowForSchema(
  schema: DataSourceSchema | undefined,
  existingRows: Record<string, unknown>[],
  user: MockUser,
  tableName: string
): Record<string, unknown> {
  const nextIdx = existingRows.length;
  const maxId = existingRows.reduce((m, r) => Math.max(m, Number(r.ID) || 0), 0);
  const row: Record<string, unknown> = {};

  if (schema && schema.columns.length > 0) {
    for (const col of schema.columns) {
      row[col.name] = generateColumnValue(col, nextIdx, user, tableName);
    }
    row.ID = maxId + 1;
    return row;
  }

  // Infer keys from existing rows if no schema
  if (existingRows[0]) {
    for (const [k, v] of Object.entries(existingRows[0])) {
      if (k === 'ID') row[k] = maxId + 1;
      else if (typeof v === 'boolean') row[k] = true;
      else if (typeof v === 'number') row[k] = nextIdx + 1;
      else row[k] = `${k} ${nextIdx + 1}`;
    }
    return row;
  }

  return { ID: maxId + 1, Title: `Neuer Eintrag ${nextIdx + 1}` };
}

export function synthesizeMockDatabase(
  app: ParsedApp,
  user: MockUser,
  options: MockDbOptions = {}
): MockDbResult {
  const targetRowCount = Math.max(2, Math.min(50, options.rowsPerTable ?? 8));
  const dsMap: Record<string, Record<string, unknown>[]> = {};
  const aliasToSource = new Map<string, string>();
  const lookupHints: LookupHint[] = [];
  const literalHints: ColumnLiteralHint[] = [];
  const relations: MockDbRelation[] = [];
  const relationKeySet = new Set<string>();

  const allControls: ControlNode[] = [];
  const collectControls = (node: ControlNode) => {
    allControls.push(node);
    for (const ch of node.children) collectControls(ch);
  };
  if (app.appControl) collectControls(app.appControl);
  for (const s of app.screens) collectControls(s);

  const dsByName = new Map(app.dataSources.map((d) => [d.name, d]));
  const dsNames = new Set(app.dataSources.map((d) => d.name));

  // Helper: find which DataSource owns a column
  const findSourcesWithColumn = (colName: string): string[] => {
    const low = colName.toLowerCase();
    return app.dataSources
      .filter((d) => d.type !== 'ServiceInfo' && d.columns.some((c) => c.name.toLowerCase() === low))
      .map((d) => d.name);
  };

  // Pass 1: find ClearCollect(col, DataSource), Control.Items -> DataSource, Var -> (DataSource, Column), and HtmlViewer bindings
  const controlToSource = new Map<string, string>();
  const varToTemplateCol = new Map<string, { sourceName: string; column: string }>();
  const htmlVars = new Set<string>();
  const globalLiteralsByCol = new Map<string, string[]>();
  const addGlobalLiteral = (colName: string, val: string) => {
    if (!val || !colName) return;
    const k = colName.toLowerCase();
    const list = globalLiteralsByCol.get(k) || [];
    if (!list.includes(val)) list.push(val);
    globalLiteralsByCol.set(k, list);
  };

  const extractSourceFromExpr = (node: AstNode): string | null => {
    if (node.type === 'Identifier') return aliasToSource.get(node.name) || (dsNames.has(node.name) ? node.name : null);
    if (node.type === 'Call' && node.callee.type === 'Identifier') {
      const fn = node.callee.name.toLowerCase();
      if (['sort', 'sortbycolumns', 'filter', 'distinct', 'firstn', 'lastn'].includes(fn) && node.args[0]) {
        return extractSourceFromExpr(node.args[0]);
      }
    }
    return null;
  };

  for (const ctrl of allControls) {
    // Capture HtmlViewer.HtmlText variable bindings
    if (ctrl.templateName.toLowerCase() === 'htmlviewer' && ctrl.rules['HtmlText']) {
      try {
        const htmlAst = parsePowerFx(ctrl.rules['HtmlText']);
        if (htmlAst.type === 'Identifier') htmlVars.add(htmlAst.name);
      } catch {
        // ignore
      }
    }
    // Capture Control.Items -> literal options & DataSource bindings
    if (ctrl.rules['Items']) {
      try {
        const itemsAst = parsePowerFx(ctrl.rules['Items']);
        const src = extractSourceFromExpr(itemsAst);
        if (src) controlToSource.set(ctrl.name, src);
        if (itemsAst.type === 'Table') {
          const vals = itemsAst.items.filter((it): it is Extract<AstNode, { type: 'String' }> => it.type === 'String').map((it) => it.value);
          if (vals.length > 0) {
            for (const v of vals) addGlobalLiteral(ctrl.name, v);
          }
        }
      } catch {
        // ignore
      }
    }
    for (const script of Object.values(ctrl.rules)) {
      if (!script) continue;
      let ast: AstNode;
      try {
        ast = parsePowerFx(script);
      } catch {
        continue;
      }
      walkAst(ast, (node) => {
        if (
          node.type === 'Call' &&
          node.callee.type === 'Identifier' &&
          (node.callee.name.toLowerCase() === 'clearcollect' || node.callee.name.toLowerCase() === 'collect') &&
          node.args.length >= 2 &&
          node.args[0].type === 'Identifier'
        ) {
          const colName = node.args[0].name;
          const srcArg = node.args[1];
          if (srcArg.type === 'Identifier' && dsNames.has(srcArg.name)) {
            aliasToSource.set(colName, srcArg.name);
          } else if (
            srcArg.type === 'Call' &&
            srcArg.callee.type === 'Identifier' &&
            srcArg.callee.name.toLowerCase() === 'filter' &&
            srcArg.args[0]?.type === 'Identifier' &&
            dsNames.has(srcArg.args[0].name)
          ) {
            aliasToSource.set(colName, srcArg.args[0].name);
          }
        }
      });
    }
  }

  // Pass 1b: detect Set(var, Control.Selected.Column) / Set(var, LookUp(DS, ..., Column))
  const resolveTemplateOrigin = (expr: AstNode): { sourceName: string; column: string } | null => {
    if (
      expr.type === 'Member' &&
      expr.object.type === 'Member' &&
      expr.object.property.toLowerCase() === 'selected' &&
      expr.object.object.type === 'Identifier'
    ) {
      const src = controlToSource.get(expr.object.object.name);
      if (src) return { sourceName: src, column: expr.property };
    }
    if (expr.type === 'Call' && expr.callee.type === 'Identifier' && expr.callee.name.toLowerCase() === 'lookup' && expr.args[0]?.type === 'Identifier') {
      const src = aliasToSource.get(expr.args[0].name) || (dsNames.has(expr.args[0].name) ? expr.args[0].name : null);
      if (src && expr.args[2]?.type === 'Identifier') return { sourceName: src, column: expr.args[2].name };
    }
    if (
      expr.type === 'Member' &&
      expr.object.type === 'Call' &&
      expr.object.callee.type === 'Identifier' &&
      expr.object.callee.name.toLowerCase() === 'lookup' &&
      expr.object.args[0]?.type === 'Identifier'
    ) {
      const src = aliasToSource.get(expr.object.args[0].name) || (dsNames.has(expr.object.args[0].name) ? expr.object.args[0].name : null);
      if (src) return { sourceName: src, column: expr.property };
    }
    return null;
  };

  for (const ctrl of allControls) {
    for (const script of Object.values(ctrl.rules)) {
      if (!script) continue;
      let ast: AstNode;
      try {
        ast = parsePowerFx(script);
      } catch {
        continue;
      }
      walkAst(ast, (node) => {
        if (node.type === 'Call' && node.callee.type === 'Identifier') {
          const fn = node.callee.name.toLowerCase();
          if (fn === 'set' && node.args.length >= 2 && node.args[0].type === 'Identifier') {
            const origin = resolveTemplateOrigin(node.args[1]);
            if (origin) varToTemplateCol.set(node.args[0].name, origin);
          } else if (fn === 'updatecontext' && node.args[0]?.type === 'Record') {
            for (const entry of node.args[0].entries) {
              const origin = resolveTemplateOrigin(entry.value);
              if (origin) varToTemplateCol.set(entry.key, origin);
            }
          }
        }
      });
    }
  }

  // Pass 2: collect LookUp hints (incl. dynamic concatenated keys), cross-table relations, Substitute placeholders, and column/choice literals
  const templatePlaceholders = new Map<string, string[]>();
  const htmlTemplateCols = new Set<string>();
  const addTemplatePlaceholder = (sourceName: string, column: string, token: string, isHtmlHint: boolean) => {
    const key = `${sourceName}::${column.toLowerCase()}`;
    const list = templatePlaceholders.get(key) || [];
    if (!list.includes(token)) list.push(token);
    templatePlaceholders.set(key, list);
    if (isHtmlHint) htmlTemplateCols.add(key);
  };

  const resolveSubstituteTarget = (arg: AstNode): { origin: { sourceName: string; column: string }; isHtmlHint: boolean } | null => {
    let cur = arg;
    while (cur.type === 'Call' && cur.callee.type === 'Identifier' && cur.callee.name.toLowerCase() === 'substitute' && cur.args[0]) {
      cur = cur.args[0];
    }
    if (cur.type === 'Identifier') {
      const origin = varToTemplateCol.get(cur.name);
      if (origin) {
        const lowCol = origin.column.toLowerCase();
        const isHtmlHint = htmlVars.has(cur.name) || lowCol.includes('html') || lowCol.includes('mailtext') || lowCol.includes('body');
        return { origin, isHtmlHint };
      }
    }
    const direct = resolveTemplateOrigin(cur);
    if (direct) {
      const lowCol = direct.column.toLowerCase();
      return { origin: direct, isHtmlHint: lowCol.includes('html') || lowCol.includes('mailtext') || lowCol.includes('body') };
    }
    return null;
  };

  for (const ctrl of allControls) {
    for (const [ruleProp, script] of Object.entries(ctrl.rules)) {
      if (!script) continue;
      let ast: AstNode;
      try {
        ast = parsePowerFx(script);
      } catch {
        continue;
      }
      walkAst(ast, (node, ancestors) => {
        // Capture Choice/Column literal comparisons anywhere: Status.Value = "NEW" or Status.Value in ["END", "REVOKED"]
        if (node.type === 'Binary' && (node.op === '=' || node.op === 'in')) {
          const extractTargetCol = (n: AstNode): string | null => {
            if (n.type === 'Member' && n.property.toLowerCase() === 'value') {
              if (n.object.type === 'Identifier') return n.object.name;
              if (n.object.type === 'Member') return n.object.property;
            }
            return null;
          };
          const colA = extractTargetCol(node.left);
          if (colA) {
            if (node.right.type === 'String') addGlobalLiteral(colA, node.right.value);
            else if (node.right.type === 'Table') {
              for (const item of node.right.items) {
                if (item.type === 'String') addGlobalLiteral(colA, item.value);
              }
            }
          }
          const colB = extractTargetCol(node.right);
          if (colB && node.left.type === 'String') {
            addGlobalLiteral(colB, node.left.value);
          }
        }

        if (node.type !== 'Call' || node.callee.type !== 'Identifier' || node.args.length < 2) return;
        const fnName = node.callee.name.toLowerCase();

        // Substitute(target, "__PLACEHOLDER__", replacement) -> capture template placeholder tokens
        if (fnName === 'substitute' && node.args.length >= 3 && node.args[1].type === 'String') {
          const token = node.args[1].value;
          if (isPlaceholderToken(token)) {
            const target = resolveSubstituteTarget(node.args[0]);
            if (target) {
              const tokLow = token.toLowerCase();
              addTemplatePlaceholder(
                target.origin.sourceName,
                target.origin.column,
                token,
                target.isHtmlHint || tokLow.includes('color') || tokLow.includes('impact') || tokLow.includes('html')
              );
            }
          }
        }

        // LookUp(src, cond, valCol?)
        if (fnName === 'lookup' && node.args[0].type === 'Identifier') {
          const rawSrc = node.args[0].name;
          const resolvedSrc = aliasToSource.get(rawSrc) || (dsNames.has(rawSrc) ? rawSrc : null);
          if (!resolvedSrc) return;

          const cond = node.args[1];
          if (cond.type === 'Binary' && cond.op === '=') {
            // Case A: Key-Value lookup with string literal
            let keyCol: string | null = null;
            let keyVal: string | null = null;
            if (cond.left.type === 'Identifier' && cond.right.type === 'String') {
              keyCol = cond.left.name;
              keyVal = cond.right.value;
            } else if (cond.right.type === 'Identifier' && cond.left.type === 'String') {
              keyCol = cond.right.name;
              keyVal = cond.left.value;
            }
            if (keyCol && keyVal) {
              let valCol = 'Value';
              if (node.args.length >= 3 && node.args[2].type === 'Identifier') {
                valCol = node.args[2].name;
              } else {
                const parent = ancestors[ancestors.length - 1];
                if (parent?.type === 'Member') valCol = parent.property;
              }
              const inColorValue = ancestors.some(
                (a) => a.type === 'Call' && a.callee.type === 'Identifier' && a.callee.name.toLowerCase() === 'colorvalue'
              );
              lookupHints.push({ sourceName: resolvedSrc, keyCol, keyVal, valCol, ruleProp, inColorValue });
            }

            // Case A2: Concatenated key lookup like KeyCol = "prefix_" & Dropdown.Selected.Value
            const extractConcatPrefix = (n: AstNode): { prefix: string; refName: string } | null => {
              if (n.type === 'Binary' && n.op === '&' && n.left.type === 'String') {
                let refName = '';
                if (n.right.type === 'Member' && n.right.object.type === 'Member' && n.right.object.object.type === 'Identifier') {
                  refName = n.right.object.object.name;
                } else if (n.right.type === 'Identifier') {
                  refName = n.right.name;
                }
                return { prefix: n.left.value, refName };
              }
              return null;
            };
            const concatInfo =
              cond.left.type === 'Identifier'
                ? { keyCol: cond.left.name, ...(extractConcatPrefix(cond.right) || { prefix: '', refName: '' }) }
                : cond.right.type === 'Identifier'
                  ? { keyCol: cond.right.name, ...(extractConcatPrefix(cond.left) || { prefix: '', refName: '' }) }
                  : null;
            if (concatInfo && concatInfo.prefix) {
              let valCol = 'Value';
              if (node.args.length >= 3 && node.args[2].type === 'Identifier') valCol = node.args[2].name;
              else {
                const parent = ancestors[ancestors.length - 1];
                if (parent?.type === 'Member') valCol = parent.property;
              }
              const candidates =
                (concatInfo.refName && globalLiteralsByCol.get(concatInfo.refName.toLowerCase())) ||
                STATUSES;
              for (const suffix of candidates) {
                const combinedKey = `${concatInfo.prefix}${suffix}`;
                const sLow = suffix.toLowerCase();
                let colorVal = '#05164d';
                if (sLow.includes('end') || sLow.includes('resolv') || sLow.includes('ok')) colorVal = '#16a34a';
                else if (sLow.includes('de-esc') || sLow.includes('update') || sLow.includes('warn')) colorVal = '#d97706';
                else if (sLow.includes('new') || sLow.includes('re-esc') || sLow.includes('crit')) colorVal = '#dc2626';
                else if (sLow.includes('revok') || sLow.includes('cancel')) colorVal = '#64748b';
                else if (sLow.includes('prep')) colorVal = '#2563eb';
                lookupHints.push({
                  sourceName: resolvedSrc,
                  keyCol: concatInfo.keyCol,
                  keyVal: combinedKey,
                  valCol,
                  ruleProp: concatInfo.prefix.toLowerCase().includes('clr') ? `Color_${colorVal}` : ruleProp,
                  inColorValue: concatInfo.prefix.toLowerCase().includes('clr'),
                });
              }
            }

            // Case B: Cross-table join: LookUp(TableB, ColB = ColA) or LookUp(TableB, ColB = ThisItem.ColA)
            const targetSchema = dsByName.get(resolvedSrc);
            if (targetSchema && cond.left.type === 'Identifier' && (cond.right.type === 'Identifier' || cond.right.type === 'Member')) {
              const targetCol = cond.left.name;
              const otherCol = cond.right.type === 'Identifier' ? cond.right.name : cond.right.property;
              if (targetSchema.columns.some((c) => c.name.toLowerCase() === targetCol.toLowerCase()) && targetCol.toLowerCase() !== otherCol.toLowerCase()) {
                for (const fromSrc of findSourcesWithColumn(otherCol)) {
                  if (fromSrc !== resolvedSrc) {
                    const rk = `${fromSrc}.${otherCol}->${resolvedSrc}.${targetCol}`;
                    if (!relationKeySet.has(rk)) {
                      relationKeySet.add(rk);
                      relations.push({ fromSource: fromSrc, fromColumn: otherCol, toSource: resolvedSrc, toColumn: targetCol });
                    }
                  }
                }
              }
            }
          }
        }

        // Filter(src, Col = "Val") -> capture domain literals + cross-table joins Filter(src, Col = rec.OtherCol)
        if (fnName === 'filter' && node.args[0].type === 'Identifier') {
          const rawSrc = node.args[0].name;
          const resolvedSrc = aliasToSource.get(rawSrc) || (dsNames.has(rawSrc) ? rawSrc : null);
          if (!resolvedSrc) return;
          for (const cond of node.args.slice(1)) {
            walkAst(cond, (sub) => {
              if (sub.type === 'Binary' && sub.op === '=') {
                if (sub.left.type === 'Identifier' && sub.right.type === 'String' && sub.right.value) {
                  literalHints.push({ sourceName: resolvedSrc, column: sub.left.name, value: sub.right.value });
                } else if (sub.right.type === 'Identifier' && sub.left.type === 'String' && sub.left.value) {
                  literalHints.push({ sourceName: resolvedSrc, column: sub.right.name, value: sub.left.value });
                } else if (sub.left.type === 'Identifier' && sub.right.type === 'Member') {
                  const leftCol = sub.left.name;
                  const otherCol = sub.right.property;
                  if (
                    leftCol.toLowerCase() !== otherCol.toLowerCase() &&
                    dsByName.get(resolvedSrc)?.columns.some((c) => c.name.toLowerCase() === leftCol.toLowerCase())
                  ) {
                    for (const toSrc of findSourcesWithColumn(otherCol)) {
                      if (toSrc !== resolvedSrc) {
                        const rk = `${resolvedSrc}.${leftCol}->${toSrc}.${otherCol}`;
                        if (!relationKeySet.has(rk)) {
                          relationKeySet.add(rk);
                          relations.push({ fromSource: resolvedSrc, fromColumn: leftCol, toSource: toSrc, toColumn: otherCol });
                        }
                      }
                    }
                  }
                }
              }
            });
          }
        }
      });
    }
  }

  const hintsByDs = new Map<string, LookupHint[]>();
  for (const h of lookupHints) {
    const list = hintsByDs.get(h.sourceName) || [];
    list.push(h);
    hintsByDs.set(h.sourceName, list);
  }

  const literalsByDsCol = new Map<string, string[]>();
  for (const lh of literalHints) {
    const k = `${lh.sourceName}::${lh.column.toLowerCase()}`;
    const list = literalsByDsCol.get(k) || [];
    if (!list.includes(lh.value)) list.push(lh.value);
    literalsByDsCol.set(k, list);
  }

  const lookupTableNames: string[] = [];

  // Order DataSources so parent tables (targets of relations AND user directory tables) are generated BEFORE link/child tables
  const parentSources = new Set(relations.map((r) => r.toSource));
  const isUserDirectory = (d: DataSourceSchema) => {
    const cns = d.columns.map((c) => c.name.toLowerCase());
    return cns.includes('email') && (cns.includes('fullname') || cns.includes('displayname'));
  };
  const orderedDataSources = [...app.dataSources].sort((a, b) => {
    const aPri = parentSources.has(a.name) || isUserDirectory(a) ? 0 : 1;
    const bPri = parentSources.has(b.name) || isUserDirectory(b) ? 0 : 1;
    return aPri - bPri;
  });

  const personColumnHints = collectPersonColumnHints(app);
  for (const ds of orderedDataSources) {
    if (ds.type === 'ServiceInfo') continue;
    if (ds.staticRows) {
      dsMap[ds.name] = ds.staticRows.map((r) => ({ ...r }));
      continue;
    }

    const hints = hintsByDs.get(ds.name);
    if (hints && hints.length > 0) {
      lookupTableNames.push(ds.name);
      const dedup = new Map<string, LookupHint>();
      const propPriority = (h: LookupHint) => {
        if (h.inColorValue) return 3;
        const p = h.ruleProp.toLowerCase();
        if (p === 'width' || p === 'height' || p === 'fill' || p === 'color' || p === 'font' || p === 'size' || p === 'htmltext') return 2;
        if (p === 'x' || p === 'y') return 0;
        return 1;
      };
      for (const h of hints) {
        const key = `${h.keyCol.toLowerCase()}::${h.keyVal.toLowerCase()}`;
        const existing = dedup.get(key);
        if (!existing || propPriority(h) > propPriority(existing)) {
          dedup.set(key, h);
        }
      }

      const rows: Record<string, unknown>[] = [];
      const firstHint = dedup.values().next().value;
      const descCol = firstHint
        ? ds.columns.find(
            (c) =>
              c.name.toLowerCase().includes('description') &&
              c.name !== firstHint.keyCol &&
              c.name !== firstHint.valCol &&
              c.name !== 'Title'
          )
        : undefined;
      let id = 1;
      for (const h of dedup.values()) {
        const row: Record<string, unknown> = {
          ID: id++,
          Title: h.keyVal,
          [h.keyCol]: h.keyVal,
          [h.valCol]: inferLookupValue(h, app.metadata.width),
        };
        if (descCol) {
          row[descCol.name] =
            h.keyVal
              .replace(/^[a-z]{2,4}_/i, '')
              .replace(/([a-z])([A-Z])/g, '$1 $2')
              .replace(/_/g, ' ')
              .trim() || h.keyVal;
        }
        rows.push(row);
      }
      dsMap[ds.name] = rows;
      continue;
    }

    // Standard Entity Table: compute realistic row count
    const colNames = ds.columns.map((c) => c.name.toLowerCase());
    const hasEmailAndName = isUserDirectory(ds);
    const hasRefUser = colNames.includes('refuser');
    const hasRefApp = colNames.includes('refapp');
    const isLinkTable = (relations.some((r) => r.fromSource === ds.name) || (hasRefUser && hasRefApp)) && colNames.some((c) => c.startsWith('ref'));

    // Find generated user directory emails (if any) for realistic many-to-many subscriptions
    const userDirEmails: string[] = [];
    for (const otherDs of orderedDataSources) {
      if (otherDs.name !== ds.name && isUserDirectory(otherDs) && dsMap[otherDs.name]) {
        for (const uRow of dsMap[otherDs.name]) {
          const em = uRow.Email || uRow.email;
          if (typeof em === 'string' && em) userDirEmails.push(em.toLowerCase());
        }
      }
    }

    // Special handling for many-to-many User <-> App subscription link tables
    if (isLinkTable && hasRefUser && hasRefApp) {
      const relApp = relations.find((r) => r.fromSource === ds.name && r.fromColumn.toLowerCase() === 'refapp');
      const appTableName = relApp?.toSource || app.dataSources.find((d) => d.columns.some((c) => c.name.toLowerCase() === 'appid'))?.name;
      const appIds: string[] =
        (appTableName && dsMap[appTableName]
          ? dsMap[appTableName].map((r) => String(r.AppId || '')).filter(Boolean)
          : Array.from({ length: targetRowCount }, (_, i) => `APP-${String(i + 1).padStart(3, '0')}`));

      const currentEmail = user.Email.toLowerCase();
      const otherEmails = userDirEmails.filter((e) => e !== currentEmail);
      const rows: Record<string, unknown>[] = [];
      let nextId = 1;

      appIds.forEach((appId, appIdx) => {
        // Subscribe current user to the first half of apps (so subscription apps show both subscribed & available apps)
        const subscribersForApp: string[] = [];
        if (appIdx < Math.max(2, Math.floor(appIds.length / 2))) {
          subscribersForApp.push(currentEmail);
        }
        // Subscribe 2..4 colleagues from the user directory to every app so notification apps find realistic recipients
        const extraCount = Math.min(otherEmails.length, 2 + (appIdx % 3));
        for (let k = 0; k < extraCount; k++) {
          const em = otherEmails[(appIdx * 2 + k) % otherEmails.length];
          if (em && !subscribersForApp.includes(em)) subscribersForApp.push(em);
        }

        for (const subEmail of subscribersForApp) {
          const row: Record<string, unknown> = {};
          for (const col of ds.columns) {
            const cn = col.name.toLowerCase();
            if (cn === 'id') row[col.name] = nextId;
            else if (cn === 'refuser') row[col.name] = subEmail;
            else if (cn === 'refapp') row[col.name] = appId;
            else row[col.name] = generateColumnValue(col, nextId - 1, user, ds.name);
          }
          if (!('ID' in row)) row.ID = nextId;
          rows.push(row);
          nextId++;
        }
      });

      dsMap[ds.name] = rows;
      continue;
    }

    let rowCount = targetRowCount;
    if (hasEmailAndName) {
      // Populate a realistic directory of subscribers/users (current user + colleagues)
      rowCount = Math.max(targetRowCount, 12);
    } else if (isLinkTable) {
      rowCount = Math.max(2, Math.floor(targetRowCount / 2));
    }

    // Pre-collect FK value pools from already-generated parent tables
    const fkPools = new Map<string, unknown[]>();
    for (const rel of relations) {
      if (rel.fromSource !== ds.name) continue;
      const parentRows = dsMap[rel.toSource];
      if (!parentRows || parentRows.length === 0) continue;
      const vals = parentRows
        .map((pr) => pr[rel.toColumn])
        .filter((v) => v !== undefined && v !== null && v !== '');
      if (vals.length > 0) {
        fkPools.set(rel.fromColumn.toLowerCase(), vals);
      }
    }

    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < rowCount; i++) {
      const row: Record<string, unknown> = {};
      for (const col of ds.columns) {
        const tplKey = `${ds.name}::${col.name.toLowerCase()}`;
        const tplTokens = templatePlaceholders.get(tplKey);
        if (tplTokens && tplTokens.length > 0) {
          row[col.name] = buildSyntheticTemplate(col.name, tplTokens, htmlTemplateCols.has(tplKey), i);
          continue;
        }
        const fkVals = fkPools.get(col.name.toLowerCase());
        const litPool =
          literalsByDsCol.get(`${ds.name}::${col.name.toLowerCase()}`) ||
          globalLiteralsByCol.get(col.name.toLowerCase());
        row[col.name] = generateColumnValue(col, i, user, ds.name, fkVals, litPool, personColumnHints);
      }
      if (!('ID' in row)) row.ID = i + 1;
      rows.push(row);
    }
    dsMap[ds.name] = rows;
  }

  const totalRows = Object.values(dsMap).reduce((sum, list) => sum + list.length, 0);
  return { tables: dsMap, relations, lookupTableNames, totalRows };
}

/** Backwards-compatible shorthand returning only the tables map. */
export function synthesizeMockData(
  app: ParsedApp,
  user: MockUser,
  options?: MockDbOptions
): Record<string, Record<string, unknown>[]> {
  return synthesizeMockDatabase(app, user, options).tables;
}
