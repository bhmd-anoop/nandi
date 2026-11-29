import fs from 'node:fs';

export type ErrorCategory = 
  | 'SCHEMA' 
  | 'BUSINESS_RULE' 
  | 'QUERY' 
  | 'CONFIG' 
  | 'PERMISSION' 
  | 'CONCURRENCY_CONFLICT' 
  | 'VALIDATION' 
  | 'SECURITY'
  | 'AUTH';

export interface DiagnosticOptions {
  code?: string;
  category: ErrorCategory;
  message: string;
  filePath?: string;
  line?: number;
  column?: number;
  field?: string;
  jsonPointer?: string;
  entity?: string;
  rule?: string;
  why?: string;
  suggestion?: string;
  validOptions?: string[];
}

/**
 * Calculates Levenshtein distance to find closest matching valid option
 */
export function findClosestMatch(target: string, candidates: string[]): string | undefined {
  if (candidates.length === 0) return undefined;

  let minDistance = Infinity;
  let closest: string | undefined = undefined;

  const targetLower = target.toLowerCase();

  for (const candidate of candidates) {
    const candLower = candidate.toLowerCase();
    const distance = levenshtein(targetLower, candLower);
    if (distance < minDistance && distance <= Math.max(3, Math.floor(candidate.length / 2))) {
      minDistance = distance;
      closest = candidate;
    }
  }

  return closest;
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

/**
 * Extracts a contextual code snippet with line numbers and a pointer
 */
function extractSnippet(filePath: string, line: number, column?: number): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    const startLine = Math.max(1, line - 2);
    const endLine = Math.min(lines.length, line + 2);

    let snippet = '';
    for (let i = startLine; i <= endLine; i++) {
      const lineStr = lines[i - 1];
      const lineNumStr = String(i).padStart(4, ' ');

      if (i === line) {
        snippet += `\x1b[31m>\x1b[0m \x1b[90m${lineNumStr} |\x1b[0m ${lineStr}\n`;
        if (column && column > 0) {
          const indent = ' '.repeat(7 + column - 1);
          snippet += `${indent}\x1b[31m^\x1b[0m\n`;
        }
      } else {
        snippet += `  \x1b[90m${lineNumStr} |\x1b[0m ${lineStr}\n`;
      }
    }
    return snippet;
  } catch {
    return undefined;
  }
}

/**
 * NandiDiagnosticError: Clean, actionable, developer-friendly error
 * Says EXACTLY which file, field, why, and how to fix it.
 */
export class NandiDiagnosticError extends Error {
  public readonly code: string;
  public readonly category: ErrorCategory;
  public readonly filePath?: string;
  public readonly line?: number;
  public readonly column?: number;
  public readonly field?: string;
  public readonly jsonPointer?: string;
  public readonly entity?: string;
  public readonly rule?: string;
  public readonly why: string;
  public readonly suggestion?: string;
  public readonly validOptions?: string[];

  constructor(options: DiagnosticOptions) {
    super(options.message);
    this.name = 'NandiDiagnosticError';
    this.category = options.category;
    this.code = options.code || `E_${options.category}_ERROR`;
    this.filePath = options.filePath;
    this.line = options.line;
    this.column = options.column;
    this.field = options.field;
    this.jsonPointer = options.jsonPointer;
    this.entity = options.entity;
    this.rule = options.rule;
    this.why = options.why || options.message;
    this.suggestion = options.suggestion;
    this.validOptions = options.validOptions;

    // Automatically find suggestion if not explicitly provided
    if (!this.suggestion && options.field && options.validOptions) {
      const match = findClosestMatch(options.field, options.validOptions);
      if (match) {
        this.suggestion = `Did you mean: "${match}"?`;
      }
    }
  }

  /**
   * Structured JSON representation for AI agents, CLI --json, and IDE tooling
   */
  public toJSON(): Record<string, any> {
    return {
      code: this.code,
      category: this.category,
      message: this.message,
      entity: this.entity,
      field: this.field,
      jsonPointer: this.jsonPointer,
      filePath: this.filePath,
      line: this.line,
      column: this.column,
      why: this.why,
      suggestion: this.suggestion,
      validOptions: this.validOptions
    };
  }

  /**
   * Formats the diagnostic for terminal output with colors and code snippets
   */
  public formatTerminal(): string {
    const red = (str: string) => `\x1b[31;1m${str}\x1b[0m`;
    const yellow = (str: string) => `\x1b[33m${str}\x1b[0m`;
    const cyan = (str: string) => `\x1b[36m${str}\x1b[0m`;
    const gray = (str: string) => `\x1b[90m${str}\x1b[0m`;
    const bold = (str: string) => `\x1b[1m${str}\x1b[0m`;

    const locParts: string[] = [];
    if (this.filePath) locParts.push(this.filePath);
    if (this.line) locParts.push(String(this.line));
    if (this.column) locParts.push(String(this.column));
    const locationStr = locParts.length > 0 ? gray(` at ${locParts.join(':')}`) : '';

    let out = `\n${red(`🚨 [Nandi ${this.category} Error]`)} ${bold(this.message)}${locationStr}\n\n`;

    if (this.entity) {
      out += `  ${gray('Entity:')}   ${cyan(this.entity)}\n`;
    }
    if (this.field) {
      out += `  ${gray('Field:')}    ${cyan(this.field)}\n`;
    }
    if (this.rule) {
      out += `  ${gray('Rule:')}     ${cyan(this.rule)}\n`;
    }

    out += `\n  ${yellow('Why:')}      ${this.why}\n`;

    if (this.suggestion) {
      out += `  ${cyan('Fix:')}      ${this.suggestion}\n`;
    }

    if (this.validOptions && this.validOptions.length > 0) {
      out += `  ${gray('Allowed:')}  ${this.validOptions.join(', ')}\n`;
    }

    if (this.filePath && this.line) {
      const snippet = extractSnippet(this.filePath, this.line, this.column);
      if (snippet) {
        out += `\n${snippet}\n`;
      }
    } else {
      out += '\n';
    }

    return out;
  }
}
