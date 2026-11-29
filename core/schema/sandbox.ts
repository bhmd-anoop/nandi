import { EntitySpec, CompiledEntity } from './types.js';
import { compileEntity } from './compiler.js';
import { SQLiteAdapter } from '../storage/sqlite.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface EntityTestInput {
  spec: EntitySpec;
  sampleRecord?: Record<string, any>;
  filePath?: string;
  testPermissionsForRoles?: string[];
}

export interface EntityTestReport {
  status: 'passed' | 'failed';
  entity: string;
  tableName: string;
  compiledFields: {
    key: string;
    label: string;
    type: string;
    required: boolean;
    searchable: boolean;
  }[];
  generatedDDL: string;
  sampleValidation?: {
    valid: boolean;
    validatedData?: any;
    errors?: any[];
  };
  dryRunDB?: {
    success: boolean;
    insertedRecord?: any;
    autoRollback: boolean;
  };
  diagnostics?: NandiDiagnosticError[];
}

/**
 * Tests an entity specification before finalizing/saving it (like n8n "Test Step").
 * Validates schema, previews DDL, and runs a zero-risk dry-run in an in-memory transaction sandbox.
 */
export async function testEntity(input: EntityTestInput): Promise<EntityTestReport> {
  const diagnostics: NandiDiagnosticError[] = [];

  // Step 1: Compile the entity schema in memory
  let compiled: CompiledEntity;
  try {
    compiled = compileEntity(input.spec, input.filePath);
  } catch (err: any) {
    if (err instanceof NandiDiagnosticError) {
      diagnostics.push(err);
    } else {
      diagnostics.push(new NandiDiagnosticError({
        category: 'SCHEMA',
        message: err.message,
        filePath: input.filePath,
        why: 'The entity definition failed compilation.'
      }));
    }

    return {
      status: 'failed',
      entity: input.spec?.entity || 'Unknown',
      tableName: input.spec?.table_name || 'unknown',
      compiledFields: [],
      generatedDDL: '',
      diagnostics
    };
  }

  // Step 2: Generate DDL Preview
  const tempAdapter = new SQLiteAdapter(':memory:');
  tempAdapter.syncTable(compiled);

  const rawDb = tempAdapter.getRawDb();
  const ddlRow = rawDb.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(compiled.tableName) as any;
  const generatedDDL = ddlRow?.sql || '';

  // Step 3: Test Sample Data Validation (if provided)
  let sampleValidation: EntityTestReport['sampleValidation'] = undefined;
  let dryRunDB: EntityTestReport['dryRunDB'] = undefined;

  if (input.sampleRecord) {
    const recordToTest = {
      id: input.sampleRecord.id || `test_${Date.now()}`,
      ...input.sampleRecord
    };

    const parseResult = compiled.validator.safeParse(recordToTest);
    sampleValidation = {
      valid: parseResult.success,
      validatedData: parseResult.success ? parseResult.data : undefined,
      errors: !parseResult.success ? (parseResult.error as any).issues || (parseResult.error as any).errors : undefined
    };

    // Step 4: Dry-Run Database Insert (In-Memory Transaction Sandbox)
    if (parseResult.success) {
      try {
        await tempAdapter.bulkSave(compiled, [parseResult.data], { mode: 'atomic' });
        const fetched = tempAdapter.findMany(compiled, {
          filters: [{ field: 'id', operator: 'eq', value: recordToTest.id }]
        });

        dryRunDB = {
          success: true,
          insertedRecord: fetched[0],
          autoRollback: true // In-memory sandbox, discarded automatically!
        };
      } catch (dbErr: any) {
        dryRunDB = {
          success: false,
          autoRollback: true
        };
        diagnostics.push(new NandiDiagnosticError({
          category: 'SCHEMA',
          message: `Database constraint failure during dry run: ${dbErr.message}`,
          entity: compiled.spec.entity,
          why: 'The sample record failed SQL execution in the sandbox.'
        }));
      }
    }
  }

  const status = diagnostics.length === 0 && (!sampleValidation || sampleValidation.valid) ? 'passed' : 'failed';

  return {
    status,
    entity: compiled.spec.entity,
    tableName: compiled.tableName,
    compiledFields: compiled.spec.fields.map(f => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: !!f.required,
      searchable: !!f.searchable
    })),
    generatedDDL,
    sampleValidation,
    dryRunDB,
    diagnostics: diagnostics.length > 0 ? diagnostics : undefined
  };
}
