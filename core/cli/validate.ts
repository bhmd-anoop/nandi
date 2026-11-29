#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { validateEntitySpec, compileEntity } from '../schema/compiler.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

interface ValidationResult {
  file: string;
  valid: boolean;
  diagnostics: Array<ReturnType<NandiDiagnosticError['toJSON']>>;
}

export function validateEntityFile(filePath: string): ValidationResult {
  const absPath = path.resolve(process.cwd(), filePath);
  const relPath = path.relative(process.cwd(), absPath);

  if (!fs.existsSync(absPath)) {
    return {
      file: relPath,
      valid: false,
      diagnostics: [
        {
          code: 'E_FILE_NOT_FOUND',
          category: 'SCHEMA',
          message: `File not found: ${relPath}`,
          filePath: relPath,
          why: `The file "${relPath}" does not exist on disk.`,
          suggestion: 'Check the path and try again.'
        }
      ]
    };
  }

  let content: string;
  try {
    content = fs.readFileSync(absPath, 'utf-8');
  } catch (err: any) {
    return {
      file: relPath,
      valid: false,
      diagnostics: [
        {
          code: 'E_FILE_READ_ERROR',
          category: 'SCHEMA',
          message: `Cannot read file: ${err.message}`,
          filePath: relPath,
          why: 'An OS I/O error occurred while reading the file.',
          suggestion: 'Ensure the file is readable.'
        }
      ]
    };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch (err: any) {
    return {
      file: relPath,
      valid: false,
      diagnostics: [
        {
          code: 'E_INVALID_JSON_SYNTAX',
          category: 'SCHEMA',
          message: `Invalid JSON syntax: ${err.message}`,
          filePath: relPath,
          why: 'The file contains invalid JSON syntax and cannot be parsed.',
          suggestion: 'Fix syntax errors (missing commas, trailing commas, unquoted keys).'
        }
      ]
    };
  }

  try {
    validateEntitySpec(parsed, relPath);
    compileEntity(parsed);
    return {
      file: relPath,
      valid: true,
      diagnostics: []
    };
  } catch (err: any) {
    if (err instanceof NandiDiagnosticError) {
      return {
        file: relPath,
        valid: false,
        diagnostics: [err.toJSON()]
      };
    }
    return {
      file: relPath,
      valid: false,
      diagnostics: [
        {
          code: 'E_UNEXPECTED_ERROR',
          category: 'SCHEMA',
          message: err.message,
          filePath: relPath,
          why: 'An unexpected validation exception occurred.',
          suggestion: 'Review the entity specification.'
        }
      ]
    };
  }
}

// CLI Execution Entrypoint (only when executed directly)
const isDirectCli = process.argv[1] && (
  process.argv[1].endsWith('validate.ts') || 
  process.argv[1].endsWith('validate.js')
);

const args = process.argv.slice(2);
const isJson = args.includes('--json');
const fileArgs = args.filter(a => !a.startsWith('--'));

if (isDirectCli && fileArgs.length > 0) {
  const results: ValidationResult[] = [];
  let allValid = true;

  for (const f of fileArgs) {
    const res = validateEntityFile(f);
    results.push(res);
    if (!res.valid) allValid = false;
  }

  if (isJson) {
    console.log(JSON.stringify({ valid: allValid, results }, null, 2));
  } else {
    for (const res of results) {
      if (res.valid) {
        console.log(`\x1b[32m✔\x1b[0m ${res.file} is valid`);
      } else {
        console.error(`\x1b[31m✖\x1b[0m ${res.file} failed validation:`);
        for (const d of res.diagnostics) {
          console.error(`  [${d.code}] ${d.message} (${d.jsonPointer || 'root'})\n    Why: ${d.why}\n    Fix: ${d.suggestion}`);
        }
      }
    }
  }

  process.exit(allValid ? 0 : 1);
}
