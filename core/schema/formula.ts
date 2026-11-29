/**
 * NANDI Formula & Computed Fields Engine
 *
 * Provides safe, sandboxed mathematical and logical expression evaluation
 * without using eval() or new Function(). Designed for business formulas:
 * subtotal calculations, discounts, taxes, string concatenations, and conditional rules.
 */

export interface FormulaContext {
  [key: string]: any;
}

export class NandiFormulaError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'NandiFormulaError';
  }
}

type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'BOOLEAN'
  | 'NULL'
  | 'IDENTIFIER'
  | 'OPERATOR'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'QUESTION'
  | 'COLON'
  | 'EOF';

interface Token {
  type: TokenType;
  value: any;
}

class Tokenizer {
  private pos = 0;

  constructor(private input: string) {}

  public nextToken(): Token {
    this.skipWhitespace();

    if (this.pos >= this.input.length) {
      return { type: 'EOF', value: null };
    }

    const ch = this.input[this.pos];

    // Numbers
    if (this.isDigit(ch) || (ch === '.' && this.isDigit(this.peek(1)))) {
      return this.readNumber();
    }

    // Strings
    if (ch === '"' || ch === "'") {
      return this.readString(ch);
    }

    // Identifiers and Keywords
    if (this.isAlpha(ch)) {
      return this.readIdentifier();
    }

    // Three-character operators
    const three = this.input.slice(this.pos, this.pos + 3);
    if (three === '===' || three === '!==') {
      this.pos += 3;
      return { type: 'OPERATOR', value: three };
    }

    // Two-character operators
    const two = this.input.slice(this.pos, this.pos + 2);
    if (
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||'
    ) {
      this.pos += 2;
      return { type: 'OPERATOR', value: two };
    }

    // Single-character tokens
    this.pos++;
    switch (ch) {
      case '+':
      case '-':
      case '*':
      case '/':
      case '%':
      case '^':
      case '<':
      case '>':
      case '!':
        return { type: 'OPERATOR', value: ch };
      case '(':
        return { type: 'LPAREN', value: '(' };
      case ')':
        return { type: 'RPAREN', value: ')' };
      case '[':
        return { type: 'LBRACKET', value: '[' };
      case ']':
        return { type: 'RBRACKET', value: ']' };
      case ',':
        return { type: 'COMMA', value: ',' };
      case '?':
        return { type: 'QUESTION', value: '?' };
      case ':':
        return { type: 'COLON', value: ':' };
      default:
        throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', `Unexpected character in formula: "${ch}" at index ${this.pos - 1}`);
    }
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length && /\s/.test(this.input[this.pos])) {
      this.pos++;
    }
  }

  private isDigit(ch: string): boolean {
    return ch >= '0' && ch <= '9';
  }

  private isAlpha(ch: string): boolean {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
  }

  private isAlphaNumeric(ch: string): boolean {
    return this.isAlpha(ch) || this.isDigit(ch) || ch === '.';
  }

  private peek(offset = 0): string {
    return this.input[this.pos + offset] || '';
  }

  private readNumber(): Token {
    let str = '';
    while (this.pos < this.input.length && (this.isDigit(this.input[this.pos]) || this.input[this.pos] === '.')) {
      str += this.input[this.pos++];
    }
    return { type: 'NUMBER', value: parseFloat(str) };
  }

  private readString(quote: string): Token {
    this.pos++; // skip opening quote
    let str = '';
    while (this.pos < this.input.length) {
      const ch = this.input[this.pos++];
      if (ch === quote) {
        break;
      }
      if (ch === '\\' && this.pos < this.input.length) {
        str += this.input[this.pos++];
      } else {
        str += ch;
      }
    }
    return { type: 'STRING', value: str };
  }

  private readIdentifier(): Token {
    let str = '';
    while (this.pos < this.input.length && this.isAlphaNumeric(this.input[this.pos])) {
      str += this.input[this.pos++];
    }

    if (str === 'true') return { type: 'BOOLEAN', value: true };
    if (str === 'false') return { type: 'BOOLEAN', value: false };
    if (str === 'null') return { type: 'NULL', value: null };

    return { type: 'IDENTIFIER', value: str };
  }
}

class Parser {
  private current: Token;
  private steps = 0;
  private maxSteps = 1000;
  private readonly startTime = Date.now();
  private maxDurationMs = 30;
  private depth = 0;
  private readonly maxDepth = 50;

  private static readonly FORBIDDEN_PROPERTIES = new Set(['__proto__', 'prototype', 'constructor']);

  constructor(
    private tokenizer: Tokenizer,
    private context: FormulaContext,
    options?: { maxSteps?: number; maxDurationMs?: number }
  ) {
    if (options?.maxSteps !== undefined) this.maxSteps = options.maxSteps;
    if (options?.maxDurationMs !== undefined) this.maxDurationMs = options.maxDurationMs;
    this.current = this.tokenizer.nextToken();
  }

  private checkTime(): void {
    if (Date.now() - this.startTime > this.maxDurationMs) {
      throw new NandiFormulaError('E_FORMULA_TIMEOUT', `Formula execution timeout: evaluation exceeded maximum allowed duration (${this.maxDurationMs}ms).`);
    }
  }

  private tickStep(): void {
    this.steps++;
    if (this.steps > this.maxSteps) {
      throw new NandiFormulaError('E_FORMULA_BUDGET_EXCEEDED', `Formula execution budget exceeded: reached maximum allowed step count (${this.maxSteps}).`);
    }
    if (this.steps % 20 === 0) {
      this.checkTime();
    }
  }

  private advance(): Token {
    this.tickStep();
    const prev = this.current;
    this.current = this.tokenizer.nextToken();
    return prev;
  }

  private match(type: TokenType, value?: any): boolean {
    if (this.current.type !== type) return false;
    if (value !== undefined && this.current.value !== value) return false;
    this.advance();
    return true;
  }

  public parse(): any {
    const result = this.parseTernary();
    if (this.current.type !== 'EOF') {
      throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', `Unexpected token at end of formula: "${this.current.value}"`);
    }
    return result;
  }

  private parseTernary(): any {
    this.depth++;
    if (this.depth > this.maxDepth) {
      throw new NandiFormulaError('E_FORMULA_DEPTH_EXCEEDED', `Formula expression nesting depth exceeded limit (${this.maxDepth}).`);
    }
    try {
      let condition = this.parseLogicalOr();

      if (this.match('QUESTION')) {
        const truthy = this.parseTernary();
        if (!this.match('COLON')) {
          throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', 'Expected ":" in ternary conditional expression');
        }
        const falsy = this.parseTernary();
        return condition ? truthy : falsy;
      }

      return condition;
    } finally {
      this.depth--;
    }
  }

  private parseLogicalOr(): any {
    let left = this.parseLogicalAnd();

    while (this.current.type === 'OPERATOR' && this.current.value === '||') {
      this.advance();
      const right = this.parseLogicalAnd();
      left = left || right;
    }

    return left;
  }

  private parseLogicalAnd(): any {
    let left = this.parseEquality();

    while (this.current.type === 'OPERATOR' && this.current.value === '&&') {
      this.advance();
      const right = this.parseEquality();
      left = left && right;
    }

    return left;
  }

  private parseEquality(): any {
    let left = this.parseRelational();

    while (
      this.current.type === 'OPERATOR' &&
      (this.current.value === '==' ||
        this.current.value === '!=' ||
        this.current.value === '===' ||
        this.current.value === '!==')
    ) {
      const op = this.advance().value;
      const right = this.parseRelational();
      if (op === '==' || op === '===') left = left == right;
      else if (op === '!=' || op === '!==') left = left != right;
    }

    return left;
  }

  private parseRelational(): any {
    let left = this.parseAdditive();

    while (
      this.current.type === 'OPERATOR' &&
      (this.current.value === '<' ||
        this.current.value === '>' ||
        this.current.value === '<=' ||
        this.current.value === '>=')
    ) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      if (op === '<') left = Number(left) < Number(right);
      else if (op === '>') left = Number(left) > Number(right);
      else if (op === '<=') left = Number(left) <= Number(right);
      else if (op === '>=') left = Number(left) >= Number(right);
    }

    return left;
  }

  private parseAdditive(): any {
    let left = this.parseMultiplicative();

    while (
      this.current.type === 'OPERATOR' &&
      (this.current.value === '+' || this.current.value === '-')
    ) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          left = String(left ?? '') + String(right ?? '');
        } else {
          left = Number(left ?? 0) + Number(right ?? 0);
        }
      } else {
        left = Number(left ?? 0) - Number(right ?? 0);
      }
    }

    return left;
  }

  private parseMultiplicative(): any {
    let left = this.parsePower();

    while (
      this.current.type === 'OPERATOR' &&
      (this.current.value === '*' || this.current.value === '/' || this.current.value === '%')
    ) {
      const op = this.advance().value;
      const right = this.parsePower();
      if (op === '*') left = Number(left ?? 0) * Number(right ?? 0);
      else if (op === '/') {
        const divisor = Number(right ?? 0);
        left = divisor === 0 ? 0 : Number(left ?? 0) / divisor;
      } else if (op === '%') {
        const divisor = Number(right ?? 0);
        left = divisor === 0 ? 0 : Number(left ?? 0) % divisor;
      }
    }

    return left;
  }

  private parsePower(): any {
    let left = this.parseUnary();

    while (this.current.type === 'OPERATOR' && this.current.value === '^') {
      this.advance();
      const right = this.parseUnary();
      const exp = Number(right ?? 0);
      if (Math.abs(exp) > 10000) {
        throw new NandiFormulaError('E_FORMULA_BUDGET_EXCEEDED', `Formula exponent value (${exp}) exceeds calculation budget limit of 10000.`);
      }
      left = Math.pow(Number(left ?? 0), exp);
    }

    return left;
  }

  private parseUnary(): any {
    if (this.current.type === 'OPERATOR') {
      if (this.current.value === '-') {
        this.advance();
        return -Number(this.parseUnary() ?? 0);
      }
      if (this.current.value === '+') {
        this.advance();
        return +Number(this.parseUnary() ?? 0);
      }
      if (this.current.value === '!') {
        this.advance();
        return !this.parseUnary();
      }
    }

    return this.parsePrimary();
  }

  private parsePrimary(): any {
    const token = this.current;
    let expr: any;

    if (token.type === 'NUMBER' || token.type === 'STRING' || token.type === 'BOOLEAN') {
      this.advance();
      expr = token.value;
    } else if (token.type === 'NULL') {
      this.advance();
      expr = null;
    } else if (token.type === 'LPAREN') {
      this.advance();
      expr = this.parseTernary();
      if (!this.match('RPAREN')) {
        throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', 'Missing closing parenthesis ")"');
      }
    } else if (token.type === 'IDENTIFIER') {
      const identifier = token.value;
      this.advance();

      // Check if function call
      if (this.match('LPAREN')) {
        const args: any[] = [];
        if (this.current.type !== 'RPAREN') {
          args.push(this.parseTernary());
          while (this.match('COMMA')) {
            args.push(this.parseTernary());
          }
        }
        if (!this.match('RPAREN')) {
          throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', `Missing closing parenthesis ")" for function "${identifier}"`);
        }
        expr = this.callFunction(identifier, args);
        this.checkTime();
      } else {
        // Variable lookup
        expr = this.resolveIdentifier(identifier);
      }
    } else {
      throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', `Unexpected token "${token.value}" in expression`);
    }

    // Handle postfix bracket member access: e.g. a["key"] or a[index]
    while (this.current.type === 'LBRACKET') {
      this.advance(); // consume '['
      const indexExpr = this.parseTernary();
      if (!this.match('RBRACKET')) {
        throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', 'Missing closing bracket "]" in property access');
      }
      const propKey = String(indexExpr);
      if (Parser.FORBIDDEN_PROPERTIES.has(propKey)) {
        throw new NandiFormulaError('E_FORMULA_SECURITY_VIOLATION', `Security Violation: Access to property "${propKey}" is forbidden in formula expressions.`);
      }
      expr = expr != null ? expr[indexExpr] : null;
    }

    return expr;
  }

  private resolveIdentifier(path: string): any {
    if (path.includes('.')) {
      const parts = path.split('.');
      let val = this.context;
      for (const part of parts) {
        if (Parser.FORBIDDEN_PROPERTIES.has(part)) {
          throw new NandiFormulaError('E_FORMULA_SECURITY_VIOLATION', `Security Violation: Access to property "${part}" is forbidden in formula expressions.`);
        }
        if (val == null) return null;
        val = val[part];
      }
      return val ?? null;
    }
    if (Parser.FORBIDDEN_PROPERTIES.has(path)) {
      throw new NandiFormulaError('E_FORMULA_SECURITY_VIOLATION', `Security Violation: Access to property "${path}" is forbidden in formula expressions.`);
    }
    return this.context[path] ?? null;
  }

  private callFunction(name: string, args: any[]): any {
    switch (name.toLowerCase()) {
      case 'round': {
        const val = Number(args[0] ?? 0);
        const dec = Number(args[1] ?? 0);
        const factor = Math.pow(10, dec);
        return Math.round(val * factor) / factor;
      }
      case 'floor':
        return Math.floor(Number(args[0] ?? 0));
      case 'ceil':
        return Math.ceil(Number(args[0] ?? 0));
      case 'abs':
        return Math.abs(Number(args[0] ?? 0));
      case 'min':
        return Math.min(...args.map((a) => Number(a ?? 0)));
      case 'max':
        return Math.max(...args.map((a) => Number(a ?? 0)));
      case 'coalesce':
        for (const arg of args) {
          if (arg !== null && arg !== undefined) return arg;
        }
        return null;
      case 'repeat': {
        const baseStr = String(args[0] ?? '');
        const count = Number(args[1] ?? 0);
        if (count < 0 || count > 10000 || baseStr.length * count > 65536) {
          throw new NandiFormulaError('E_FORMULA_BUDGET_EXCEEDED', 'Formula repeat operation exceeds string size budget limit (64KB).');
        }
        return baseStr.repeat(count);
      }
      case 'concat': {
        let result = '';
        for (const a of args) {
          const part = a == null ? '' : String(a);
          result += part;
          if (result.length > 65536) {
            throw new NandiFormulaError('E_FORMULA_BUDGET_EXCEEDED', 'Formula concatenation exceeds string size budget limit (64KB).');
          }
        }
        return result;
      }
      case 'lower':
        return String(args[0] ?? '').toLowerCase();
      case 'upper':
        return String(args[0] ?? '').toUpperCase();
      case 'len': {
        const val = args[0];
        if (typeof val === 'string' || Array.isArray(val)) return val.length;
        return 0;
      }
      case 'now':
        return new Date().toISOString();
      case 'today':
        return new Date().toISOString().slice(0, 10);
      case 'add_days': {
        const base = String(args[0] ?? '');
        const days = Number(args[1] ?? 0);
        if (!base) return null;
        const d = new Date(base.includes('T') ? base : `${base}T00:00:00.000Z`);
        if (isNaN(d.getTime())) return null;
        d.setUTCDate(d.getUTCDate() + days);
        return base.includes('T') ? d.toISOString() : d.toISOString().slice(0, 10);
      }
      case 'add_hours': {
        const base = String(args[0] ?? '');
        const hours = Number(args[1] ?? 0);
        if (!base) return null;
        const d = new Date(base);
        if (isNaN(d.getTime())) return null;
        d.setUTCHours(d.getUTCHours() + hours);
        return d.toISOString();
      }
      case 'start_of_day': {
        const base = String(args[0] ?? '');
        if (!base) return null;
        const dateOnly = base.includes('T') ? base.split('T')[0] : base;
        return `${dateOnly}T00:00:00.000Z`;
      }
      case 'end_of_day': {
        const base = String(args[0] ?? '');
        if (!base) return null;
        const dateOnly = base.includes('T') ? base.split('T')[0] : base;
        return `${dateOnly}T23:59:59.999Z`;
      }
      case 'days_between': {
        const d1 = new Date(String(args[0] ?? ''));
        const d2 = new Date(String(args[1] ?? ''));
        if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0;
        const diffMs = d2.getTime() - d1.getTime();
        return Math.floor(diffMs / (1000 * 60 * 60 * 24));
      }
      default:
        throw new NandiFormulaError('E_FORMULA_SYNTAX_ERROR', `Unknown formula function: "${name}"`);
    }
  }
}

export interface FormulaOptions {
  maxSteps?: number;
  maxDurationMs?: number;
}

/**
 * Safely evaluates a formula string against a data context
 */
export function evaluateFormula(
  formula: string,
  context: FormulaContext = {},
  options?: FormulaOptions
): any {
  if (!formula || typeof formula !== 'string' || !formula.trim()) {
    return null;
  }
  if (formula.length > 4096) {
    throw new NandiFormulaError('E_FORMULA_LENGTH_EXCEEDED', 'Formula execution rejected: formula length exceeds maximum limit of 4096 characters.');
  }
  const tokenizer = new Tokenizer(formula);
  const parser = new Parser(tokenizer, context, options);
  return parser.parse();
}

/**
 * Computes all fields declared with a "compute" formula on an entity
 */
export function applyComputedFields(fields: { key: string; compute?: string }[], record: Record<string, any>): Record<string, any> {
  const result = { ...record };
  for (const field of fields) {
    if (field.compute) {
      if (field.key === '__proto__' || field.key === 'constructor' || field.key === 'prototype') {
        continue;
      }
      try {
        result[field.key] = evaluateFormula(field.compute, result);
      } catch (err: any) {
        result[field.key] = null;
      }
    }
  }
  return result;
}
