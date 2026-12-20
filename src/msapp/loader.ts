import JSZip from 'jszip';
import type {
  AppMetadata,
  ControlNode,
  DataColumnSchema,
  DataSourceSchema,
  ParsedApp,
  ThemeData,
} from './types';

const SAMPLE_IMAGE_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 140"><rect width="200" height="140" fill="#e5e9f0"/><circle cx="62" cy="48" r="16" fill="#9fb3c8"/><path d="M18 122 L72 68 L112 104 L144 76 L184 122 Z" fill="#7c96b2"/></svg>`
  );

function normalizeZipPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '');
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function guessMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  return 'application/octet-stream';
}

function mapRawType(rawType?: string, format?: string): DataColumnSchema['type'] {
  if (format === 'date-time' || format === 'date') return 'date';
  switch ((rawType || '').toLowerCase()) {
    case 'integer':
      return 'integer';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'object':
    case 'array':
      return 'object';
    case 'string':
      return 'string';
    default:
      return 'unknown';
  }
}

function parseControlNode(raw: any, parentName = ''): ControlNode {
  const rules: Record<string, string> = {};
  if (Array.isArray(raw.Rules)) {
    for (const r of raw.Rules) {
      if (r && typeof r.Property === 'string' && typeof r.InvariantScript === 'string') {
        rules[r.Property] = r.InvariantScript;
      }
    }
  }

  const tpl = raw.Template || {};
  const templateName: string = tpl.Name || 'unknown';
  const templateId: string = tpl.Id || '';
  const name: string = raw.Name || `ctrl_${raw.ControlUniqueId ?? Math.random().toString(36).slice(2, 7)}`;

  const customProperties: string[] = [];
  if (Array.isArray(tpl.CustomProperties)) {
    for (const cp of tpl.CustomProperties) {
      if (cp && typeof cp.Name === 'string' && cp.Name) {
        customProperties.push(cp.Name);
        if (typeof cp.Default === 'string' && !(cp.Name in rules)) {
          rules[cp.Name] = cp.Default;
        }
      }
    }
  }

  const children: ControlNode[] = Array.isArray(raw.Children)
    ? raw.Children.map((ch: any) => parseControlNode(ch, name))
    : [];

  return {
    id: String(raw.ControlUniqueId ?? name),
    name,
    templateName,
    templateId,
    variantName: raw.VariantName || '',
    styleName: raw.StyleName || '',
    parentName: raw.Parent || parentName,
    publishOrderIndex: typeof raw.PublishOrderIndex === 'number' ? raw.PublishOrderIndex : 0,
    isGroupControl: Boolean(raw.IsGroupControl || templateName === 'group'),
    groupedControls: Array.isArray(raw.GroupedControlsKey) ? raw.GroupedControlsKey : [],
    isComponentDefinition: Boolean(tpl.IsComponentDefinition),
    componentName: tpl.CustomControlDefinitionJson
      ? undefined
      : tpl.IsComponentDefinition
        ? templateName
        : undefined,
    customProperties: customProperties.length > 0 ? customProperties : undefined,
    rules,
    children,
  };
}

function resolvePaletteTokens(value: string, palette: Record<string, string>): string {
  return value.replace(/%Palette\.([^%]+)%/g, (_, key: string) => palette[key] ?? value);
}

function parseTheme(rawThemeJson: any): ThemeData {
  const empty: ThemeData = { name: 'defaultTheme', palette: {}, styles: {} };
  if (!rawThemeJson) return empty;
  const currentName: string = rawThemeJson.CurrentTheme || 'defaultTheme';
  const themes: any[] = Array.isArray(rawThemeJson.CustomThemes) ? rawThemeJson.CustomThemes : [];
  const selected = themes.find((t) => t.name === currentName) || themes[0];
  if (!selected) return empty;

  const palette: Record<string, string> = {};
  for (const entry of selected.palette || []) {
    if (entry?.name && typeof entry.value === 'string') {
      palette[entry.name] = entry.value;
    }
  }

  const styles: Record<string, Record<string, string>> = {};
  for (const st of selected.styles || []) {
    if (!st?.name) continue;
    const map: Record<string, string> = {};
    for (const pv of st.propertyValuesMap || []) {
      if (pv?.property && typeof pv.value === 'string') {
        map[pv.property] = resolvePaletteTokens(pv.value, palette);
      }
    }
    styles[st.name] = map;
  }

  return { name: selected.name || currentName, palette, styles };
}

function parseDataSources(rawDsJson: any, propsJson: any): DataSourceSchema[] {
  const result: DataSourceSchema[] = [];
  const actionsByDs: Record<string, string[]> = {};

  // Parse LocalConnectionReferences if present to capture connector actions
  if (propsJson?.LocalConnectionReferences) {
    try {
      const refs =
        typeof propsJson.LocalConnectionReferences === 'string'
          ? JSON.parse(propsJson.LocalConnectionReferences)
          : propsJson.LocalConnectionReferences;
      for (const conn of Object.values<any>(refs || {})) {
        const actions: string[] = Array.isArray(conn?.appActions) ? conn.appActions : [];
        for (const dsName of conn?.dataSources || []) {
          actionsByDs[dsName] = actions;
        }
      }
    } catch {
      // ignore malformed LocalConnectionReferences
    }
  }

  const list: any[] = Array.isArray(rawDsJson?.DataSources) ? rawDsJson.DataSources : [];
  for (const ds of list) {
    if (!ds?.Name) continue;
    const columns: DataColumnSchema[] = [];
    const seen = new Set<string>();

    // Extract schema from DataEntityMetadataJson (SharePoint / Dataverse / SQL)
    if (ds.DataEntityMetadataJson && typeof ds.DataEntityMetadataJson === 'object') {
      for (const rawMeta of Object.values<any>(ds.DataEntityMetadataJson)) {
        try {
          const parsed = typeof rawMeta === 'string' ? JSON.parse(rawMeta) : rawMeta;
          const propsObj = parsed?.schema?.items?.properties || parsed?.schema?.properties || {};
          for (const [colName, colDef] of Object.entries<any>(propsObj)) {
            if (colName.startsWith('{') || colName.startsWith('@') || colName.includes('#')) continue;
            if (seen.has(colName)) continue;
            seen.add(colName);
            columns.push({
              name: colName,
              displayName: colDef?.title || colName,
              type: mapRawType(colDef?.type, colDef?.format),
            });
          }
        } catch {
          // skip unreadable metadata
        }
      }
    }

    // Fallback: ColumnNameMapping if metadata had none
    if (columns.length === 0 && ds.ConnectedDataSourceInfoNameMapping) {
      for (const [internalName, displayName] of Object.entries<any>(ds.ConnectedDataSourceInfoNameMapping)) {
        if (internalName.startsWith('{') || internalName.includes('#')) continue;
        if (seen.has(internalName)) continue;
        seen.add(internalName);
        columns.push({
          name: internalName,
          displayName: String(displayName || internalName),
          type: 'string',
        });
      }
    }

    // Static sample data (CustomGallerySample, DropDownSample, Excel static tables)
    let staticRows: Record<string, unknown>[] | undefined;
    if (ds.Type === 'StaticDataSourceInfo') {
      if (ds.Name === 'DropDownSample') {
        staticRows = [{ Value: '1' }, { Value: '2' }, { Value: '3' }];
      } else if (ds.Name === 'CustomGallerySample') {
        staticRows = [
          { SampleHeading: 'Lorem ipsum', SampleText: 'Lorem ipsum dolor sit amet', SampleImage: SAMPLE_IMAGE_SVG },
          { SampleHeading: 'Consectetur', SampleText: 'Adipiscing elit sed do eiusmod', SampleImage: SAMPLE_IMAGE_SVG },
          { SampleHeading: 'Tempor incididunt', SampleText: 'Ut labore et dolore magna aliqua', SampleImage: SAMPLE_IMAGE_SVG },
        ];
      } else if (Array.isArray(ds.Data)) {
        staticRows = ds.Data;
      }
    }

    result.push({
      name: ds.Name,
      type: ds.Type || 'Unknown',
      datasetName: ds.DatasetName,
      columns,
      staticRows,
      actions: actionsByDs[ds.Name],
    });
  }

  return result;
}

export interface ArchiveAppEntry {
  name: string;
  path: string;
  bytes: Uint8Array;
}

const PA_YAML_TEMPLATE_MAP: Record<string, string> = {
  app: 'appinfo',
  host: 'hostcontrol',
  textinput: 'text',
};

function parsePaYamlFile(text: string): ControlNode[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let nextId = 1;
  const makeNode = (name: string, parentName: string): ControlNode => ({
    id: `yaml_${nextId++}_${name}`,
    name,
    templateName: 'unknown',
    templateId: '',
    variantName: '',
    styleName: '',
    parentName,
    publishOrderIndex: nextId,
    isGroupControl: false,
    groupedControls: [],
    rules: {},
    children: [],
  });

  type Frame = { indent: number; mode: 'root' | 'node' | 'props' | 'children'; node?: ControlNode };
  const stack: Frame[] = [{ indent: -1, mode: 'root' }];
  const roots: ControlNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    const isListItem = trimmed.startsWith('- ');
    while (
      stack.length > 1 &&
      (isListItem
        ? indent < stack[stack.length - 1].indent ||
          (indent === stack[stack.length - 1].indent && stack[stack.length - 1].mode !== 'children')
        : indent <= stack[stack.length - 1].indent)
    ) {
      stack.pop();
    }
    const top = stack[stack.length - 1];

    // Child list entry: "- ControlName:"
    if ((top.mode === 'children' || top.mode === 'root') && trimmed.startsWith('- ')) {
      const m = trimmed.match(/^-\s+(.+?):\s*$/);
      if (m) {
        const name = m[1].trim().replace(/^['"]|['"]$/g, '');
        const parentNode = top.node;
        const node = makeNode(name, parentNode?.name || '');
        if (parentNode) parentNode.children.push(node);
        else roots.push(node);
        stack.push({ indent, mode: 'node', node });
        continue;
      }
    }

    if (top.mode === 'props' && top.node) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx > 0) {
        const propName = trimmed.slice(0, colonIdx).trim();
        let val = trimmed.slice(colonIdx + 1).trim();
        if (val === '|' || val === '|-' || val === '|+' || val === '>' || val === '>-') {
          const blockLines: string[] = [];
          while (i + 1 < lines.length) {
            const nextRaw = lines[i + 1];
            const nextTrim = nextRaw.trim();
            const nextIndent = nextRaw.length - nextRaw.trimStart().length;
            if (nextTrim === '' || nextIndent > indent) {
              blockLines.push(nextRaw.slice(Math.min(nextRaw.length, indent + 2)));
              i++;
            } else {
              break;
            }
          }
          val = blockLines.join('\n').trim();
        }
        if (val.startsWith('=')) val = val.slice(1);
        top.node.rules[propName] = val;
      }
      continue;
    }

    if (top.mode === 'node' && top.node) {
      if (trimmed === 'Properties:') {
        stack.push({ indent, mode: 'props', node: top.node });
        continue;
      }
      if (trimmed === 'Children:') {
        stack.push({ indent, mode: 'children', node: top.node });
        continue;
      }
      const kv = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
      if (kv) {
        const [, key, rawVal] = kv;
        const val = rawVal.trim().replace(/^['"]|['"]$/g, '');
        if (key === 'Control') {
          const low = val.toLowerCase();
          top.node.templateName = PA_YAML_TEMPLATE_MAP[low] || low;
          top.node.isGroupControl = top.node.templateName === 'group';
        } else if (key === 'Variant') {
          top.node.variantName = val;
        }
      }
      continue;
    }

    if (top.mode === 'root') {
      const m = trimmed.match(/^(.+?):\s*$/);
      if (m) {
        const name = m[1].trim().replace(/^['"]|['"]$/g, '');
        const node = makeNode(name, '');
        roots.push(node);
        stack.push({ indent, mode: 'node', node });
      }
    }
  }

  return roots;
}

export async function extractMsappsFromArchive(
  input: ArrayBuffer | Uint8Array | Blob | File,
  fileName = 'app.msapp',
  depth = 0
): Promise<{ directZip?: JSZip; entries: ArchiveAppEntry[] }> {
  const zip = await JSZip.loadAsync(input);

  let isDirectMsapp = false;
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const low = normalizeZipPath(relativePath).toLowerCase();
    if (
      low === 'properties.json' ||
      low === 'entities.json' ||
      (low.startsWith('controls/') && low.endsWith('.json')) ||
      (low.startsWith('src/') && low.endsWith('.pa.yaml'))
    ) {
      isDirectMsapp = true;
    }
  });

  if (isDirectMsapp) {
    return { directZip: zip, entries: [] };
  }

  // PowerApps Package Export (.zip) may include manifest.json mapping app GUIDs/paths -> displayName
  const displayNameByKey = new Map<string, string>();
  const manifestEntry = Object.values(zip.files).find(
    (e) => !e.dir && normalizeZipPath(e.name).toLowerCase() === 'manifest.json'
  );
  if (manifestEntry) {
    try {
      const manifest = JSON.parse(stripBom(await manifestEntry.async('string')));
      const resources = manifest?.resources || {};
      for (const [resId, resDef] of Object.entries<any>(resources)) {
        const display = resDef?.details?.displayName;
        if (typeof display === 'string' && display.trim()) {
          displayNameByKey.set(resId.toLowerCase(), display.trim());
          if (typeof resDef?.suggestedCreationType === 'string' || typeof resDef?.path === 'string') {
            if (typeof resDef?.path === 'string') {
              displayNameByKey.set(normalizeZipPath(resDef.path).toLowerCase(), display.trim());
            }
          }
        }
      }
    } catch {
      // ignore unreadable manifest.json
    }
  }

  const msappEntries: JSZip.JSZipObject[] = [];
  const nestedZipEntries: JSZip.JSZipObject[] = [];
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const norm = normalizeZipPath(relativePath);
    if (norm.startsWith('__MACOSX/')) return;
    const low = norm.toLowerCase();
    if (low.endsWith('.msapp')) msappEntries.push(entry);
    else if (low.endsWith('.zip')) nestedZipEntries.push(entry);
  });

  const entries: ArchiveAppEntry[] = [];
  for (const entry of msappEntries) {
    const normPath = normalizeZipPath(entry.name);
    const baseName = normPath.split('/').pop() || fileName;
    let friendly = baseName.replace(/\.msapp$/i, '');

    // Try manifest displayName lookup by full path, parent folder GUID, or base filename
    const parts = normPath.toLowerCase().split('/');
    for (const key of [normPath.toLowerCase(), parts[parts.length - 2] || '', baseName.toLowerCase()]) {
      if (key && displayNameByKey.has(key)) {
        friendly = displayNameByKey.get(key)!;
        break;
      }
    }

    entries.push({
      name: `${friendly}.msapp`,
      path: normPath,
      bytes: await entry.async('uint8array'),
    });
  }

  // Fallback: bundle .zip containing nested PowerApps export/solution .zip files (e.g. App + Flow zips)
  if (entries.length === 0 && depth < 2) {
    for (const entry of nestedZipEntries) {
      const normPath = normalizeZipPath(entry.name);
      const nestedBaseName = normPath.split('/').pop() || 'nested.zip';
      try {
        const nestedBytes = await entry.async('uint8array');
        const inner = await extractMsappsFromArchive(nestedBytes, nestedBaseName, depth + 1);
        if (inner.directZip) {
          entries.push({ name: nestedBaseName, path: normPath, bytes: nestedBytes });
        } else {
          for (const sub of inner.entries) {
            entries.push({ name: sub.name, path: `${normPath}/${sub.path}`, bytes: sub.bytes });
          }
        }
      } catch {
        // skip non-app nested zips (e.g. Flow provisioner packages)
      }
    }
  }

  // Fallback: unpacked PowerApps source folder inside a wrapper ZIP (e.g. GitHub repo zip with `<prefix>/Src/*.pa.yaml` or `<prefix>/Properties.json`)
  if (entries.length === 0 && depth < 2) {
    const appRoots = new Set<string>();
    zip.forEach((relativePath, entry) => {
      if (entry.dir) return;
      const norm = normalizeZipPath(relativePath);
      if (norm.startsWith('__MACOSX/')) return;
      const low = norm.toLowerCase();
      if (low.endsWith('/properties.json')) {
        appRoots.add(norm.slice(0, -'/properties.json'.length));
      } else {
        const srcIdx = low.indexOf('/src/');
        if (srcIdx > 0 && low.endsWith('.pa.yaml')) {
          appRoots.add(norm.slice(0, srcIdx));
        }
      }
    });
    // Keep only outermost roots (avoid treating nested sub-apps inside another matched root twice)
    const sortedRoots = Array.from(appRoots).sort((a, b) => a.length - b.length);
    for (const rootPrefix of sortedRoots) {
      const prefixSlash = `${rootPrefix}/`;
      const repack = new JSZip();
      let fileCount = 0;
      const copyTasks: Promise<void>[] = [];
      zip.forEach((relativePath, entry) => {
        if (entry.dir) return;
        const norm = normalizeZipPath(relativePath);
        if (!norm.startsWith(prefixSlash)) return;
        const innerPath = norm.slice(prefixSlash.length);
        if (!innerPath) return;
        fileCount++;
        copyTasks.push(entry.async('uint8array').then((bytes) => { repack.file(innerPath, bytes); }));
      });
      if (fileCount > 0) {
        await Promise.all(copyTasks);
        const bytes = await repack.generateAsync({ type: 'uint8array' });
        const folderName = rootPrefix.split('/').pop() || 'SourceApp';
        entries.push({ name: `${folderName}.msapp`, path: rootPrefix, bytes });
      }
    }
  }

  if (entries.length === 0) {
    let hasFlow = false;
    zip.forEach((relativePath, entry) => {
      if (entry.dir) return;
      const low = normalizeZipPath(relativePath).toLowerCase();
      if (low.startsWith('microsoft.flow/flows/') || (low.startsWith('workflows/') && low.endsWith('.json'))) {
        hasFlow = true;
      }
    });
    if (hasFlow) {
      throw new Error('FLOW_ONLY_ARCHIVE: Dieses ZIP enthält nur einen Power-Automate-Flow (keine Canvas PowerApp).');
    }
    throw new Error('Keine gültige PowerApp (.msapp) in dieser Datei gefunden.');
  }

  return { entries };
}

export async function loadMsapp(input: ArrayBuffer | Uint8Array | Blob | File, fileName = 'app.msapp'): Promise<ParsedApp> {
  const extracted = await extractMsappsFromArchive(input, fileName);
  if (!extracted.directZip) {
    const first = extracted.entries[0];
    return loadMsapp(first.bytes, first.name);
  }
  const zip = extracted.directZip;

  // Build normalized path index (handles both `\` and `/` separators)
  const fileIndex = new Map<string, JSZip.JSZipObject>();
  const lowerIndex = new Map<string, JSZip.JSZipObject>();
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    const norm = normalizeZipPath(relativePath);
    fileIndex.set(norm, entry);
    lowerIndex.set(norm.toLowerCase(), entry);
  });

  const readJson = async (normPath: string): Promise<any | null> => {
    const entry = fileIndex.get(normPath) || lowerIndex.get(normPath.toLowerCase());
    if (!entry) return null;
    const text = stripBom(await entry.async('string'));
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  const blobUrls: string[] = [];
  const toAssetUrl = async (entry: JSZip.JSZipObject, nameHint: string): Promise<string> => {
    const bytes = await entry.async('uint8array');
    const mime = guessMimeType(nameHint);
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
      blobUrls.push(url);
      return url;
    }
    // Headless fallback: base64 data URI
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = btoa(binary);
    return `data:${mime};base64,${b64}`;
  };

  const [propsJson, publishInfoPrimary, publishInfoRoot, themesPrimary, themesRoot, modernThemesJson, resourcesJson, rawDataSourcesJson] =
    await Promise.all([
      readJson('Properties.json'),
      readJson('Resources/PublishInfo.json'),
      readJson('PublishInfo.json'),
      readJson('References/Themes.json'),
      readJson('Themes.json'),
      readJson('References/ModernThemes.json'),
      readJson('References/Resources.json'),
      readJson('References/DataSources.json'),
    ]);
  const publishInfoJson = publishInfoPrimary || publishInfoRoot;
  const themesJson = themesPrimary || themesRoot;
  let dataSourcesJson = rawDataSourcesJson;

  const theme = parseTheme(themesJson);
  if (Array.isArray(modernThemesJson?.Themes) && modernThemesJson.Themes.length > 0) {
    const firstMt = modernThemesJson.Themes[0];
    const mtName = firstMt?.ThemeName || firstMt?.EntityName;
    if (typeof mtName === 'string' && mtName.trim()) {
      theme.modernThemeName = mtName.trim();
    }
    const seed = firstMt?.SeedColor || firstMt?.PrimaryColor || firstMt?.seedColor;
    if (typeof seed === 'string' && seed.trim()) {
      theme.modernPrimaryColor = seed.trim();
    }
  }

  // Load embedded resources/images
  const resources: Record<string, string> = {
    SampleImage: SAMPLE_IMAGE_SVG,
  };

  const loadResourceList = async (list: any[]) => {
    for (const res of list) {
      if (!res?.Name) continue;
      if (res.Name === 'SampleImage') {
        resources[res.Name] = SAMPLE_IMAGE_SVG;
        continue;
      }
      const candidates = [
        res.Path ? normalizeZipPath(res.Path) : '',
        res.FileName ? `Assets/Images/${res.FileName}` : '',
        res.FileName ? `Resources/${res.FileName}` : '',
        res.FileName ? normalizeZipPath(res.FileName) : '',
      ].filter(Boolean);

      for (const cand of candidates) {
        const entry = fileIndex.get(cand) || lowerIndex.get(cand.toLowerCase());
        if (entry) {
          resources[res.Name] = await toAssetUrl(entry, cand);
          break;
        }
      }
    }
  };

  if (Array.isArray(resourcesJson?.Resources)) {
    await loadResourceList(resourcesJson.Resources);
  }

  // Logo from PublishInfo.json (check Resources/ and root)
  let logoUrl: string | undefined;
  if (publishInfoJson?.LogoFileName) {
    for (const logoPath of [`Resources/${publishInfoJson.LogoFileName}`, normalizeZipPath(publishInfoJson.LogoFileName)]) {
      const logoEntry = fileIndex.get(logoPath) || lowerIndex.get(logoPath.toLowerCase());
      if (logoEntry) {
        logoUrl = await toAssetUrl(logoEntry, logoPath);
        break;
      }
    }
  }

  // Parse Controls/*.json and Components/*.json
  let appControl: ControlNode | null = null;
  const screens: ControlNode[] = [];
  const components: Record<string, ControlNode> = {};
  const controlsByName: Record<string, ControlNode> = {};

  const indexTree = (node: ControlNode, overwrite = true) => {
    if (overwrite || !(node.name in controlsByName)) {
      controlsByName[node.name] = node;
    }
    for (const ch of node.children) indexTree(ch, overwrite);
  };

  const controlFiles = Array.from(fileIndex.entries())
    .filter(([p]) => {
      const low = p.toLowerCase();
      return (low.startsWith('controls/') || low.startsWith('components/')) && low.endsWith('.json');
    })
    .sort(([a], [b]) => {
      const na = parseInt(a.replace(/\D+/g, ''), 10) || 0;
      const nb = parseInt(b.replace(/\D+/g, ''), 10) || 0;
      return na - nb || a.localeCompare(b);
    });

  for (const [normPath, entry] of controlFiles) {
    const text = stripBom(await entry.async('string'));
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    const top = parsed?.TopParent;
    if (!top) continue;
    const node = parseControlNode(top);

    if (normPath.toLowerCase().startsWith('components/') || node.isComponentDefinition) {
      components[node.name] = node;
      if (node.templateName && node.templateName !== node.name) {
        components[node.templateName] = node;
      }
      indexTree(node, false);
      continue;
    }

    if (node.templateName === 'appinfo') {
      appControl = node;
      indexTree(node);
    } else if (node.templateName === 'screen') {
      screens.push(node);
      indexTree(node);
    }
  }

  // Legacy pre-2019 .msapp format: root Entities.json containing entities, resources, controls, and components
  if (controlFiles.length === 0) {
    const entitiesJson = await readJson('Entities.json');
    if (entitiesJson) {
      const legacyEntities: any[] = Array.isArray(entitiesJson.Entities) ? entitiesJson.Entities : [];
      const legacyDataSources: any[] = [];
      const legacyResources: any[] = [];

      for (const ent of legacyEntities) {
        if (!ent || typeof ent !== 'object') continue;
        const typeStr = String(ent.Type || '');
        if (typeStr.endsWith('DataSourceInfo') || typeStr === 'ServiceInfo') {
          legacyDataSources.push(ent);
        } else if (typeStr === 'ResourceInfo') {
          legacyResources.push(ent);
        } else if (typeStr === 'ControlInfo') {
          const node = parseControlNode(ent);
          if (node.isComponentDefinition) {
            components[node.name] = node;
            if (node.templateName && node.templateName !== node.name) {
              components[node.templateName] = node;
            }
            indexTree(node, false);
          } else if (node.templateName === 'appinfo') {
            appControl = node;
            indexTree(node);
          } else if (node.templateName === 'screen') {
            screens.push(node);
            indexTree(node);
          }
        }
      }

      if (legacyResources.length > 0) {
        await loadResourceList(legacyResources);
      }
      if (!dataSourcesJson && legacyDataSources.length > 0) {
        dataSourcesJson = { DataSources: legacyDataSources };
      }

      if (Array.isArray(entitiesJson.Components)) {
        for (const comp of entitiesJson.Components) {
          if (!comp || typeof comp !== 'object') continue;
          const node = parseControlNode(comp);
          components[node.name] = node;
          if (node.templateName && node.templateName !== node.name) {
            components[node.templateName] = node;
          }
          indexTree(node, false);
        }
      }
    }
  }

  // Modern .pa.yaml-only .msapp fallback (e.g. Src/*.pa.yaml)
  if (screens.length === 0) {
    const yamlFiles = Array.from(fileIndex.entries())
      .filter(([p]) => {
        const low = p.toLowerCase();
        return low.startsWith('src/') && low.endsWith('.pa.yaml');
      })
      .sort(([a], [b]) => a.localeCompare(b));

    for (const [, entry] of yamlFiles) {
      const text = stripBom(await entry.async('string'));
      for (const node of parsePaYamlFile(text)) {
        if (node.templateName === 'appinfo') {
          appControl = node;
          indexTree(node);
        } else if (node.templateName === 'screen') {
          screens.push(node);
          indexTree(node);
        }
      }
    }
  }

  // Ensure StartScreen is first if specified in App.StartScreen
  const startScreenRule = appControl?.rules['StartScreen']?.trim();
  if (startScreenRule) {
    const idx = screens.findIndex((s) => s.name === startScreenRule);
    if (idx > 0) {
      const [startScr] = screens.splice(idx, 1);
      screens.unshift(startScr);
    }
  }

  const width = Number(propsJson?.DocumentLayoutWidth) || 640;
  const height = Number(propsJson?.DocumentLayoutHeight) || 1136;
  const orientation: 'portrait' | 'landscape' =
    propsJson?.DocumentLayoutOrientation === 'landscape' || width > height ? 'landscape' : 'portrait';

  const metadata: AppMetadata = {
    name: publishInfoJson?.AppName || fileName.replace(/\.msapp$/i, ''),
    fileName,
    width,
    height,
    orientation,
    appType: propsJson?.DocumentAppType || (width > 900 ? 'Tablet' : 'Phone'),
    scaleToFit: propsJson?.DocumentLayoutScaleToFit !== false,
    maintainAspectRatio: propsJson?.DocumentLayoutMaintainAspectRatio !== false,
    backgroundColor: publishInfoJson?.BackgroundColor || '#ffffff',
    logoUrl,
    userLocale: publishInfoJson?.UserLocale || 'en-US',
  };

  const dataSources = parseDataSources(dataSourcesJson, propsJson);

  return {
    metadata,
    appControl,
    screens,
    components,
    controlsByName,
    theme,
    resources,
    dataSources,
    dispose: () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const u of blobUrls) URL.revokeObjectURL(u);
      }
    },
  };
}
