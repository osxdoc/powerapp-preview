import type { AstNode } from './ast';

type TokenKind =
  | 'number'
  | 'string'
  | 'ident'
  | 'punct'
  | 'op'
  | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  quoted?: boolean;
  pos: number;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    // Line comment //
    if (ch === '/' && source[i + 1] === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Interpolated string $"Hello {Name}" -> desugar into ("Hello " & (Name) & ...)
    if (ch === '$' && source[i + 1] === '"') {
      const startPos = i;
      i += 2;
      tokens.push({ kind: 'punct', value: '(', pos: startPos });
      let lit = '';
      let needConcat = false;
      const pushLit = (text: string) => {
        if (needConcat) tokens.push({ kind: 'op', value: '&', pos: i });
        tokens.push({ kind: 'string', value: text, pos: i });
        needConcat = true;
      };
      while (i < len) {
        if (source[i] === '"' && source[i + 1] === '"') {
          lit += '"';
          i += 2;
        } else if (source[i] === '"') {
          i++;
          break;
        } else if (source[i] === '{' && source[i + 1] === '{') {
          lit += '{';
          i += 2;
        } else if (source[i] === '}' && source[i + 1] === '}') {
          lit += '}';
          i += 2;
        } else if (source[i] === '{') {
          pushLit(lit);
          lit = '';
          i++; // skip '{'
          let depth = 1;
          let exprSrc = '';
          while (i < len && depth > 0) {
            if (source[i] === '{') depth++;
            else if (source[i] === '}') {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
            exprSrc += source[i++];
          }
          if (needConcat) tokens.push({ kind: 'op', value: '&', pos: i });
          tokens.push({ kind: 'punct', value: '(', pos: i });
          const innerTokens = tokenize(exprSrc);
          for (const t of innerTokens) {
            if (t.kind !== 'eof') tokens.push(t);
          }
          tokens.push({ kind: 'punct', value: ')', pos: i });
          needConcat = true;
        } else {
          lit += source[i++];
        }
      }
      if (lit.length > 0 || !needConcat) pushLit(lit);
      tokens.push({ kind: 'punct', value: ')', pos: i });
      continue;
    }

    // String literal "..." (with "" escape)
    if (ch === '"') {
      const start = i++;
      let val = '';
      while (i < len) {
        if (source[i] === '"') {
          if (source[i + 1] === '"') {
            val += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          val += source[i++];
        }
      }
      tokens.push({ kind: 'string', value: val, pos: start });
      continue;
    }

    // Single-quoted identifier (e.g. 'My-Connector')
    if (ch === "'") {
      const start = i++;
      let val = '';
      while (i < len) {
        if (source[i] === "'") {
          if (source[i + 1] === "'") {
            val += "'";
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          val += source[i++];
        }
      }
      tokens.push({ kind: 'ident', value: val, quoted: true, pos: start });
      continue;
    }

    // Number literal
    if ((ch >= '0' && ch <= '9') || (ch === '.' && source[i + 1] >= '0' && source[i + 1] <= '9')) {
      const start = i;
      while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      if (source[i] === '.' && source[i + 1] >= '0' && source[i + 1] <= '9') {
        i++;
        while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      }
      if ((source[i] === 'e' || source[i] === 'E') && (/[0-9+-]/.test(source[i + 1] || ''))) {
        i++;
        if (source[i] === '+' || source[i] === '-') i++;
        while (i < len && source[i] >= '0' && source[i] <= '9') i++;
      }
      tokens.push({ kind: 'number', value: source.slice(start, i), pos: start });
      continue;
    }

    // Identifier / Keyword
    if (/[A-Za-z_#]/.test(ch)) {
      const start = i++;
      while (i < len && /[A-Za-z0-9_#]/.test(source[i])) i++;
      tokens.push({ kind: 'ident', value: source.slice(start, i), pos: start });
      continue;
    }

    // Two-character operators
    const two = source.slice(i, i + 2);
    if (two === '<>' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '[@') {
      tokens.push({ kind: two === '[@' ? 'punct' : 'op', value: two, pos: i });
      i += 2;
      continue;
    }

    // Single-character operators & punctuation
    if ('+-*/^&=<>!%'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch, pos: i++ });
      continue;
    }
    if ('()[]{},.;:@'.includes(ch)) {
      tokens.push({ kind: 'punct', value: ch, pos: i++ });
      continue;
    }

    // Skip unknown characters safely
    i++;
  }

  tokens.push({ kind: 'eof', value: '', pos: len });
  return tokens;
}

export interface ParseDiagnostics {
  fallbacks: { token: string; pos: number }[];
  trailingTokens: number;
}

class Parser {
  private pos = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly diagnostics?: ParseDiagnostics
  ) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private consume(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  private match(kind: TokenKind, value?: string): boolean {
    const t = this.peek();
    if (t.kind === kind && (value === undefined || t.value === value)) {
      this.consume();
      return true;
    }
    return false;
  }

  private isKeyword(kw: string): boolean {
    const t = this.peek();
    return t.kind === 'ident' && !t.quoted && t.value.toLowerCase() === kw;
  }

  parseFormula(): AstNode {
    const ast = this.parseSequence();
    if (this.diagnostics && this.peek().kind !== 'eof') {
      let count = 0;
      let idx = this.pos;
      while (idx < this.tokens.length - 1 && this.tokens[idx].kind !== 'eof') {
        count++;
        idx++;
      }
      this.diagnostics.trailingTokens = count;
    }
    return ast;
  }

  private parseSequence(): AstNode {
    const stmts: AstNode[] = [];
    while (this.match('punct', ';')) {
      // skip leading semicolons
    }
    if (this.peek().kind === 'eof') {
      return { type: 'Bool', value: false };
    }
    stmts.push(this.parseAs());
    while (this.match('punct', ';')) {
      while (this.match('punct', ';')) {
        // tolerate ;;
      }
      const next = this.peek();
      if (next.kind === 'eof' || (next.kind === 'punct' && (next.value === ')' || next.value === ']' || next.value === '}' || next.value === ','))) {
        break;
      }
      stmts.push(this.parseAs());
    }
    return stmts.length === 1 ? stmts[0] : { type: 'Sequence', statements: stmts };
  }

  private parseAs(): AstNode {
    let expr = this.parseOr();
    if (this.isKeyword('as')) {
      this.consume();
      const aliasTok = this.peek();
      if (aliasTok.kind === 'ident') {
        this.consume();
        expr = { type: 'As', expr, alias: aliasTok.value };
      }
    }
    return expr;
  }

  private parseOr(): AstNode {
    let left = this.parseAnd();
    while (
      (this.peek().kind === 'op' && this.peek().value === '||') ||
      (this.isKeyword('or') && this.peek(1).value !== '(')
    ) {
      this.consume();
      const right = this.parseAnd();
      left = { type: 'Binary', op: '||', left, right };
    }
    return left;
  }

  private parseAnd(): AstNode {
    let left = this.parseComparison();
    while (
      (this.peek().kind === 'op' && this.peek().value === '&&') ||
      (this.isKeyword('and') && this.peek(1).value !== '(')
    ) {
      this.consume();
      const right = this.parseComparison();
      left = { type: 'Binary', op: '&&', left, right };
    }
    return left;
  }

  private parseComparison(): AstNode {
    let left = this.parseConcat();
    while (true) {
      const t = this.peek();
      if (t.kind === 'op' && (t.value === '=' || t.value === '<>' || t.value === '<' || t.value === '<=' || t.value === '>' || t.value === '>=')) {
        this.consume();
        const right = this.parseConcat();
        left = { type: 'Binary', op: t.value as any, left, right };
      } else if (this.isKeyword('in')) {
        this.consume();
        const right = this.parseConcat();
        left = { type: 'Binary', op: 'in', left, right };
      } else if (this.isKeyword('exactin')) {
        this.consume();
        const right = this.parseConcat();
        left = { type: 'Binary', op: 'exactin', left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseConcat(): AstNode {
    let left = this.parseAdditive();
    while (this.match('op', '&')) {
      const right = this.parseAdditive();
      left = { type: 'Binary', op: '&', left, right };
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let left = this.parseMultiplicative();
    while (this.peek().kind === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume().value as '+' | '-';
      const right = this.parseMultiplicative();
      left = { type: 'Binary', op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): AstNode {
    let left = this.parsePower();
    while (this.peek().kind === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.consume().value as '*' | '/';
      const right = this.parsePower();
      left = { type: 'Binary', op, left, right };
    }
    return left;
  }

  private parsePower(): AstNode {
    let left = this.parseUnary();
    while (this.match('op', '^')) {
      const right = this.parseUnary();
      left = { type: 'Binary', op: '^', left, right };
    }
    return left;
  }

  private parseUnary(): AstNode {
    const t = this.peek();
    if (t.kind === 'op' && (t.value === '-' || t.value === '+' || t.value === '!')) {
      this.consume();
      return { type: 'Unary', op: t.value as '-' | '+' | '!', operand: this.parseUnary() };
    }
    if (this.isKeyword('not') && this.peek(1).value !== '(') {
      this.consume();
      return { type: 'Unary', op: '!', operand: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): AstNode {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match('op', '%')) {
        expr = { type: 'Percent', operand: expr };
      } else if (this.match('punct', '.')) {
        const prop = this.peek();
        if (prop.kind === 'ident' || prop.kind === 'string') {
          this.consume();
          expr = { type: 'Member', object: expr, property: prop.value };
        } else {
          break;
        }
      } else if (this.match('punct', '(')) {
        const args: AstNode[] = [];
        if (!this.match('punct', ')')) {
          do {
            // Arguments in Power Fx (e.g. ForAll, If) can themselves contain `;` chained statements!
            args.push(this.parseSequence());
          } while (this.match('punct', ','));
          this.match('punct', ')');
        }
        expr = { type: 'Call', callee: expr, args };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): AstNode {
    const t = this.peek();

    if (t.kind === 'number') {
      this.consume();
      return { type: 'Number', value: parseFloat(t.value) };
    }

    if (t.kind === 'string') {
      this.consume();
      return { type: 'String', value: t.value };
    }

    if (t.kind === 'ident') {
      this.consume();
      if (!t.quoted) {
        const low = t.value.toLowerCase();
        if (low === 'true') return { type: 'Bool', value: true };
        if (low === 'false') return { type: 'Bool', value: false };
      }
      return { type: 'Identifier', name: t.value };
    }

    // Global disambiguation: [@DataSourceName]
    if (this.match('punct', '[@')) {
      const nameTok = this.consume();
      this.match('punct', ']');
      return { type: 'GlobalRef', name: nameTok.value };
    }

    // Parenthesized expression
    if (this.match('punct', '(')) {
      const inner = this.parseSequence();
      this.match('punct', ')');
      return inner;
    }

    // Record literal { key: expr, ... }
    if (this.match('punct', '{')) {
      const entries: { key: string; value: AstNode }[] = [];
      if (!this.match('punct', '}')) {
        do {
          if (this.peek().kind === 'punct' && this.peek().value === '}') break;
          const keyTok = this.consume();
          this.match('punct', ':');
          const value = this.parseAs();
          entries.push({ key: keyTok.value, value });
        } while (this.match('punct', ','));
        this.match('punct', '}');
      }
      return { type: 'Record', entries };
    }

    // Table literal [ expr, ... ]
    if (this.match('punct', '[')) {
      const items: AstNode[] = [];
      if (!this.match('punct', ']')) {
        do {
          if (this.peek().kind === 'punct' && this.peek().value === ']') break;
          items.push(this.parseAs());
        } while (this.match('punct', ','));
        this.match('punct', ']');
      }
      return { type: 'Table', items };
    }

    // Fallback: consume unexpected token to avoid infinite loop
    if (t.kind !== 'eof') {
      if (this.diagnostics) {
        this.diagnostics.fallbacks.push({ token: t.value || t.kind, pos: t.pos });
      }
      this.consume();
    }
    return { type: 'String', value: '' };
  }
}

const astCache = new Map<string, AstNode>();

export function parsePowerFx(script: string): AstNode {
  const cleaned = script.trim();
  const cached = astCache.get(cleaned);
  if (cached) return cached;
  // Strip optional leading '=' from .pa.yaml-style formulas
  const normalized = cleaned.startsWith('=') ? cleaned.slice(1) : cleaned;
  const tokens = tokenize(normalized);
  const ast = new Parser(tokens).parseFormula();
  astCache.set(cleaned, ast);
  return ast;
}

export function parsePowerFxWithDiagnostics(script: string): {
  ast: AstNode;
  fallbacks: { token: string; pos: number }[];
  trailingTokens: number;
} {
  const cleaned = script.trim();
  const normalized = cleaned.startsWith('=') ? cleaned.slice(1) : cleaned;
  const tokens = tokenize(normalized);
  const diagnostics: ParseDiagnostics = { fallbacks: [], trailingTokens: 0 };
  const ast = new Parser(tokens, diagnostics).parseFormula();
  return { ast, ...diagnostics };
}
