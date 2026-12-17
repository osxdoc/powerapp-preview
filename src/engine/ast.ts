export type AstNode =
  | { type: 'Number'; value: number }
  | { type: 'String'; value: string }
  | { type: 'Bool'; value: boolean }
  | { type: 'Identifier'; name: string }
  | { type: 'GlobalRef'; name: string }
  | { type: 'Unary'; op: '-' | '+' | '!'; operand: AstNode }
  | { type: 'Percent'; operand: AstNode }
  | {
      type: 'Binary';
      op:
        | '+'
        | '-'
        | '*'
        | '/'
        | '^'
        | '&'
        | '='
        | '<>'
        | '<'
        | '<='
        | '>'
        | '>='
        | '&&'
        | '||'
        | 'in'
        | 'exactin';
      left: AstNode;
      right: AstNode;
    }
  | { type: 'Member'; object: AstNode; property: string }
  | { type: 'Call'; callee: AstNode; args: AstNode[] }
  | { type: 'Record'; entries: { key: string; value: AstNode }[] }
  | { type: 'Table'; items: AstNode[] }
  | { type: 'As'; expr: AstNode; alias: string }
  | { type: 'Sequence'; statements: AstNode[] };
