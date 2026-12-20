export interface RgbaColor {
  __type: 'color';
  r: number;
  g: number;
  b: number;
  a: number;
}

export function makeColor(r: number, g: number, b: number, a = 1): RgbaColor {
  return {
    __type: 'color',
    r: Math.max(0, Math.min(255, Math.round(r))),
    g: Math.max(0, Math.min(255, Math.round(g))),
    b: Math.max(0, Math.min(255, Math.round(b))),
    a: Math.max(0, Math.min(1, Number.isFinite(a) ? a : 1)),
  };
}

export function isColor(val: unknown): val is RgbaColor {
  return typeof val === 'object' && val !== null && (val as any).__type === 'color';
}

export function colorToCss(val: unknown, fallback = 'transparent'): string {
  if (isColor(val)) {
    return `rgba(${val.r}, ${val.g}, ${val.b}, ${val.a})`;
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = parseColorString(val);
    if (parsed) return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${parsed.a})`;
    return val;
  }
  return fallback;
}

const NAMED_COLORS: Record<string, string> = {
  aliceblue: '#f0f8ff',
  antiquewhite: '#faebd7',
  aqua: '#00ffff',
  aquamarine: '#7fffd4',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  bisque: '#ffe4c4',
  black: '#000000',
  blanchedalmond: '#ffebcd',
  blue: '#0000ff',
  blueviolet: '#8a2be2',
  brown: '#a52a2a',
  burlywood: '#deb887',
  cadetblue: '#5f9ea0',
  chartreuse: '#7fff00',
  chocolate: '#d2691e',
  coral: '#ff7f50',
  cornflowerblue: '#6495ed',
  cornsilk: '#fff8dc',
  crimson: '#dc143c',
  cyan: '#00ffff',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgoldenrod: '#b8860b',
  darkgray: '#a9a9a9',
  darkgreen: '#006400',
  darkkhaki: '#bdb76b',
  darkmagenta: '#8b008b',
  darkolivegreen: '#556b2f',
  darkorange: '#ff8c00',
  darkorchid: '#9932cc',
  darkred: '#8b0000',
  darksalmon: '#e9967a',
  darkseagreen: '#8fbc8f',
  darkslateblue: '#483d8b',
  darkslategray: '#2f4f4f',
  darkturquoise: '#00ced1',
  darkviolet: '#9400d3',
  deeppink: '#ff1493',
  deepskyblue: '#00bfff',
  dimgray: '#696969',
  dodgerblue: '#1e90ff',
  firebrick: '#b22222',
  floralwhite: '#fffaf0',
  forestgreen: '#228b22',
  fuchsia: '#ff00ff',
  gainsboro: '#dcdcdc',
  ghostwhite: '#f8f8ff',
  gold: '#ffd700',
  goldenrod: '#daa520',
  gray: '#808080',
  green: '#008000',
  greenyellow: '#adff2f',
  honeydew: '#f0fff0',
  hotpink: '#ff69b4',
  indianred: '#cd5c5c',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lavenderblush: '#fff0f5',
  lawngreen: '#7cfc00',
  lemonchiffon: '#fffacd',
  lightblue: '#add8e6',
  lightcoral: '#f08080',
  lightcyan: '#e0ffff',
  lightgoldenrodyellow: '#fafad2',
  lightgray: '#d3d3d3',
  lightgreen: '#90ee90',
  lightpink: '#ffb6c1',
  lightsalmon: '#ffa07a',
  lightseagreen: '#20b2aa',
  lightskyblue: '#87cefa',
  lightslategray: '#778899',
  lightsteelblue: '#b0c4de',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  limegreen: '#32cd32',
  linen: '#faf0e6',
  magenta: '#ff00ff',
  maroon: '#800000',
  mediumaquamarine: '#66cdaa',
  mediumblue: '#0000cd',
  mediumorchid: '#ba55d3',
  mediumpurple: '#9370db',
  mediumseagreen: '#3cb371',
  mediumslateblue: '#7b68ee',
  mediumspringgreen: '#00fa9a',
  mediumturquoise: '#48d1cc',
  mediumvioletred: '#c71585',
  midnightblue: '#191970',
  mintcream: '#f5fffa',
  mistyrose: '#ffe4e1',
  moccasin: '#ffe4b5',
  navajowhite: '#ffdead',
  navy: '#000080',
  oldlace: '#fdf5e6',
  olive: '#808000',
  olivedrab: '#6b8e23',
  orange: '#ffa500',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegoldenrod: '#eee8aa',
  palegreen: '#98fb98',
  paleturquoise: '#afeeee',
  palevioletred: '#db7093',
  papayawhip: '#ffefd5',
  peachpuff: '#ffdab9',
  peru: '#cd853f',
  pink: '#ffc0cb',
  plum: '#dda0dd',
  powderblue: '#b0e0e6',
  purple: '#800080',
  rebeccapurple: '#663399',
  red: '#ff0000',
  rosybrown: '#bc8f8f',
  royalblue: '#4169e1',
  saddlebrown: '#8b4513',
  salmon: '#fa8072',
  sandybrown: '#f4a460',
  seagreen: '#2e8b57',
  seashell: '#fff5ee',
  sienna: '#a0522d',
  silver: '#c0c0c0',
  skyblue: '#87ceeb',
  slateblue: '#6a5acd',
  slategray: '#708090',
  snow: '#fffafa',
  springgreen: '#00ff7f',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  teal: '#008080',
  thistle: '#d8bfd8',
  tomato: '#ff6347',
  transparent: '#00000000',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  white: '#ffffff',
  whitesmoke: '#f5f5f5',
  yellow: '#ffff00',
  yellowgreen: '#9acd32',
};

export function parseColorString(input: unknown): RgbaColor | null {
  if (isColor(input)) return input;
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (!s) return null;

  const low = s.toLowerCase();
  if (low === 'transparent') return makeColor(0, 0, 0, 0);
  if (NAMED_COLORS[low]) return parseColorString(NAMED_COLORS[low]);

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return makeColor(
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        1
      );
    }
    if (hex.length === 4) {
      return makeColor(
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        parseInt(hex[3] + hex[3], 16) / 255
      );
    }
    if (hex.length === 6) {
      return makeColor(
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1
      );
    }
    if (hex.length === 8) {
      return makeColor(
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        parseInt(hex.slice(6, 8), 16) / 255
      );
    }
  }

  // rgba(r, g, b, a) or rgb(r, g, b)
  const rgbaMatch = s.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbaMatch) {
    return makeColor(
      Number(rgbaMatch[1]),
      Number(rgbaMatch[2]),
      Number(rgbaMatch[3]),
      rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1
    );
  }

  return null;
}

export function fadeColor(color: RgbaColor | null, delta: number): RgbaColor {
  const c = color || makeColor(0, 0, 0, 0);
  if (!Number.isFinite(delta) || delta === 0) return c;
  if (delta > 0) {
    // Fade toward white
    const f = Math.min(1, delta);
    return makeColor(
      c.r + (255 - c.r) * f,
      c.g + (255 - c.g) * f,
      c.b + (255 - c.b) * f,
      c.a
    );
  }
  // Fade toward black
  const f = Math.max(0, 1 + delta);
  return makeColor(c.r * f, c.g * f, c.b * f, c.a);
}

const isPublicKey = (prop: string | symbol): prop is string =>
  typeof prop === 'string' && !prop.startsWith('__');

const colorProxy = new Proxy<Record<string, RgbaColor>>(
  {},
  {
    has: (_, prop) => isPublicKey(prop),
    get(_, prop: string | symbol) {
      if (!isPublicKey(prop)) return undefined;
      const hex = NAMED_COLORS[prop.toLowerCase()];
      return hex ? parseColorString(hex) : makeColor(0, 0, 0, 1);
    },
  }
);

const iconProxy = new Proxy<Record<string, string>>(
  {},
  {
    has: (_, prop) => isPublicKey(prop),
    get(_, prop: string | symbol) {
      return isPublicKey(prop) ? prop : undefined;
    },
  }
);

const fontProxy = new Proxy<Record<string, string>>(
  {
    'Open Sans': "'Open Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    'Segoe UI': "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif",
    Arial: 'Arial, Helvetica, sans-serif',
    Verdana: 'Verdana, Geneva, sans-serif',
    Lato: "'Lato', -apple-system, BlinkMacSystemFont, sans-serif",
    Georgia: 'Georgia, serif',
    'Courier New': "'Courier New', Courier, monospace",
  },
  {
    has: (_, prop) => isPublicKey(prop),
    get(target, prop: string | symbol) {
      if (!isPublicKey(prop)) return undefined;
      if (prop in target) return target[prop];
      return `'${prop}', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    },
  }
);

export function buildModernTheme(
  name: string,
  primary: RgbaColor,
  font = "'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif"
) {
  return {
    Name: name,
    Font: font,
    Colors: {
      Primary: primary,
      PrimaryForeground: makeColor(255, 255, 255, 1),
      Darker10: fadeColor(primary, -0.15),
      Darker20: fadeColor(primary, -0.28),
      Darker30: fadeColor(primary, -0.45),
      Lighter10: fadeColor(primary, 0.14),
      Lighter20: fadeColor(primary, 0.28),
      Lighter30: fadeColor(primary, 0.44),
      Lighter40: fadeColor(primary, 0.62),
      Lighter50: fadeColor(primary, 0.75),
      Lighter60: fadeColor(primary, 0.85),
      Lighter70: fadeColor(primary, 0.9),
      Lighter80: fadeColor(primary, 0.95),
    },
  };
}

export const POWER_APPS_ENUMS: Record<string, any> = {
  Color: colorProxy,
  Icon: iconProxy,
  Font: fontProxy,
  DisplayMode: {
    Edit: 'edit',
    View: 'view',
    Disabled: 'disabled',
  },
  FontWeight: {
    Normal: '400',
    Semibold: '600',
    Bold: '700',
    Lighter: '300',
  },
  Align: {
    Left: 'left',
    Center: 'center',
    Right: 'right',
    Justify: 'justify',
  },
  VerticalAlign: {
    Top: 'top',
    Middle: 'middle',
    Bottom: 'bottom',
  },
  BorderStyle: {
    Solid: 'solid',
    Dashed: 'dashed',
    Dotted: 'dotted',
    None: 'none',
  },
  Layout: {
    Vertical: 'vertical',
    Horizontal: 'horizontal',
  },
  LayoutDirection: {
    Horizontal: 'horizontal',
    Vertical: 'vertical',
  },
  LayoutMode: {
    Manual: 'manual',
    Auto: 'auto',
  },
  LayoutAlignItems: {
    Start: 'flex-start',
    Center: 'center',
    End: 'flex-end',
    Stretch: 'stretch',
  },
  LayoutJustifyContent: {
    Start: 'flex-start',
    Center: 'center',
    End: 'flex-end',
    SpaceBetween: 'space-between',
  },
  LayoutOverflow: {
    Hide: 'hidden',
    Scroll: 'auto',
  },
  Overflow: {
    Hidden: 'hidden',
    Scroll: 'auto',
  },
  ImagePosition: {
    Fit: 'contain',
    Fill: 'cover',
    Stretch: 'fill',
    Center: 'none',
    Tile: 'tile',
  },
  ImageRotation: {
    None: 0,
    Rotate90: 90,
    Rotate180: 180,
    Rotate270: 270,
  },
  TextMode: {
    SingleLine: 'singleline',
    MultiLine: 'multiline',
    Password: 'password',
  },
  TextFormat: {
    Text: 'text',
    Number: 'number',
  },
  NotificationType: {
    Information: 'information',
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
  SortOrder: {
    Ascending: 'ascending',
    Descending: 'descending',
  },
  ScreenTransition: {
    None: 'none',
    Fade: 'fade',
    Cover: 'cover',
    CoverRight: 'coverright',
    UnCover: 'uncover',
    UnCoverRight: 'uncoverright',
  },
  DateTimeFormat: {
    ShortDate: 'shortdate',
    LongDate: 'longdate',
    ShortDateTime: 'shortdatetime',
    LongDateTime: 'longdatetime',
    UTC: 'utc',
  },
  TimeUnit: {
    Milliseconds: 'milliseconds',
    Seconds: 'seconds',
    Minutes: 'minutes',
    Hours: 'hours',
    Days: 'days',
    Months: 'months',
    Quarters: 'quarters',
    Years: 'years',
  },
  DropShadow: {
    None: 'none',
    Light: '0 2px 6px rgba(0, 0, 0, 0.08)',
    Regular: '0 4px 12px rgba(0, 0, 0, 0.12)',
    Semibold: '0 6px 18px rgba(0, 0, 0, 0.16)',
    Bold: '0 10px 26px rgba(0, 0, 0, 0.22)',
    ExtraBold: '0 14px 36px rgba(0, 0, 0, 0.28)',
  },
  StartOfWeek: {
    Sunday: 1,
    Monday: 2,
    MondayZero: 12,
  },
  LoadingSpinner: {
    None: 'none',
    Controls: 'controls',
    Data: 'data',
  },
  JSONFormat: {
    Compact: 'compact',
    IndentFour: 'indentfour',
    IgnoreBinaryData: 'ignorebinarydata',
    IgnoreUnsupportedTypes: 'ignoreunsupportedtypes',
    IncludeBinaryData: 'includebinarydata',
    FlattenValueTables: 'flattenvaluetables',
  },
  Match: {
    Digit: '[0-9]',
    Email: '^[\\w.%+-]+@[\\w.-]+\\.[A-Za-z]{2,}$',
    Letter: '[A-Za-z]',
    MultipleDigits: '[0-9]+',
    MultipleLetters: '[A-Za-z]+',
    MultipleSpaces: '\\s+',
    Space: '\\s',
  },
  MatchOptions: {
    BeginsWith: 'beginswith',
    Complete: 'complete',
    Contains: 'contains',
    EndsWith: 'endswith',
    IgnoreCase: 'ignorecase',
    Multiline: 'multiline',
  },
  PowerAppsTheme: {
    Name: 'PowerAppsTheme',
    Font: "'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif",
    Colors: {
      Primary: makeColor(15, 108, 189, 1),
      PrimaryForeground: makeColor(255, 255, 255, 1),
      Darker10: makeColor(17, 94, 163, 1),
      Darker20: makeColor(15, 84, 140, 1),
      Darker30: makeColor(12, 59, 94, 1),
      Lighter10: makeColor(40, 134, 222, 1),
      Lighter20: makeColor(71, 158, 245, 1),
      Lighter30: makeColor(119, 183, 247, 1),
      Lighter40: makeColor(180, 214, 250, 1),
      Lighter50: makeColor(207, 228, 250, 1),
      Lighter60: makeColor(235, 243, 252, 1),
      Lighter70: makeColor(235, 243, 252, 1),
      Lighter80: makeColor(245, 249, 254, 1),
    },
  },
  SteelTheme: buildModernTheme('SteelTheme', makeColor(80, 96, 114, 1)),
  RedTheme: buildModernTheme('RedTheme', makeColor(164, 38, 44, 1)),
  PurpleTheme: buildModernTheme('PurpleTheme', makeColor(102, 45, 145, 1)),
  GreenTheme: buildModernTheme('GreenTheme', makeColor(16, 124, 16, 1)),
  TeamsTheme: buildModernTheme('TeamsTheme', makeColor(98, 100, 167, 1)),
  BlueTheme: buildModernTheme('BlueTheme', makeColor(0, 120, 212, 1)),
  ForestTheme: buildModernTheme('ForestTheme', makeColor(11, 106, 11, 1)),
  DarkTheme: buildModernTheme('DarkTheme', makeColor(41, 41, 41, 1)),
  // Common Modern Control enums
  'ButtonCanvas.Appearance': {
    Primary: 'primary',
    Secondary: 'secondary',
    Outline: 'outline',
    Subtle: 'subtle',
    Transparent: 'transparent',
  },
  ButtonAppearance: {
    Primary: 'primary',
    Secondary: 'secondary',
    Outline: 'outline',
    Subtle: 'subtle',
    Transparent: 'transparent',
  },
  ButtonLayout: {
    IconBefore: 'iconbefore',
    IconAfter: 'iconafter',
    IconOnly: 'icononly',
    TextOnly: 'textonly',
  },
  Appearance: {
    Outline: 'outline',
    FilledDarker: 'filleddarker',
    FilledLighter: 'filledlighter',
    Underline: 'underline',
  },
  ValidationState: {
    None: 'none',
    Error: 'error',
  },
  IconStyle: {
    Outline: 'outline',
    Filled: 'filled',
  },
  FormMode: {
    Edit: 0,
    New: 1,
    View: 2,
  },
  TextPosition: {
    Left: 'left',
    Right: 'right',
  },
  DataSourceInfo: {
    MaxLength: 'maxlength',
    DisplayName: 'displayname',
    Required: 'required',
    MinValue: 'minvalue',
    MaxValue: 'maxvalue',
    CreatePermission: 'createpermission',
    ReadPermission: 'readpermission',
    EditPermission: 'editpermission',
    DeletePermission: 'deletepermission',
    AllowedValues: 'allowedvalues',
  },
  ScreenSize: {
    Small: 1,
    Medium: 2,
    Large: 3,
    ExtraLarge: 4,
  },
};
