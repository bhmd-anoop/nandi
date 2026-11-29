import { z } from 'zod';
import { EntitySpec, FieldSpec, CompiledEntity, FilterCondition, QueryOperator, FieldType } from './types.js';
import { NandiDiagnosticError, findClosestMatch } from '../errors/diagnostic.js';

export const VALID_FIELD_TYPES: FieldType[] = [
  'string', 'text', 'richtext', 'number', 'decimal', 'currency',
  'boolean', 'date', 'datetime', 'time', 'email', 'phone', 'url',
  'select', 'multi_select', 'badge', 'relation', 'sub_collection',
  'file', 'image', 'color', 'geo', 'json', 'vector',
  'uuid', 'autoincrement'
];

export const ALLOWED_OPERATORS: ReadonlySet<QueryOperator> = new Set([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'like'
]);

/**
 * Validates the raw entity specification at boot before compiling.
 * Gives exact file, field, why, and fix suggestions if anything is wrong.
 */
export function validateEntitySpec(spec: EntitySpec, filePath?: string): void {
  // Validate schema_version if present (defaults to 1)
  if (spec.schema_version !== undefined) {
    if (typeof spec.schema_version !== 'number' || spec.schema_version < 1 || !Number.isInteger(spec.schema_version)) {
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_INVALID_VERSION',
        category: 'SCHEMA',
        message: `Entity "${spec.entity || 'Unknown'}" has an invalid schema_version: ${spec.schema_version}`,
        filePath,
        jsonPointer: '/schema_version',
        entity: spec.entity,
        why: 'The "schema_version" attribute must be a positive integer (e.g. 1).',
        suggestion: 'Set "schema_version": 1 in your entity specification.'
      });
    }
    if (spec.schema_version > 1) {
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_UNSUPPORTED_VERSION',
        category: 'SCHEMA',
        message: `Entity "${spec.entity}" specifies schema_version ${spec.schema_version}, but this version of Nandi only supports up to schema_version 1`,
        filePath,
        jsonPointer: '/schema_version',
        entity: spec.entity,
        why: 'The entity definition requires a newer version of the Nandi runtime engine.',
        suggestion: 'Upgrade the Nandi framework or migrate the entity specification.'
      });
    }
  }

  if (!spec.entity || typeof spec.entity !== 'string') {
    throw new NandiDiagnosticError({
      code: 'E_SCHEMA_MISSING_ENTITY',
      category: 'SCHEMA',
      message: 'Missing or invalid entity name',
      filePath,
      jsonPointer: '/entity',
      why: 'Every entity specification must have a valid "entity" string attribute (e.g. "Customer").',
      suggestion: 'Add "entity": "MyEntityName" at the root of your entity JSON.'
    });
  }

  if (!spec.table_name || typeof spec.table_name !== 'string') {
    throw new NandiDiagnosticError({
      code: 'E_SCHEMA_MISSING_TABLE_NAME',
      category: 'SCHEMA',
      message: `Entity "${spec.entity}" is missing "table_name"`,
      filePath,
      jsonPointer: '/table_name',
      entity: spec.entity,
      why: 'Every entity must specify the underlying database table name.',
      suggestion: `Add "table_name": "${spec.entity.toLowerCase()}s" to the schema.`
    });
  }

  if (!Array.isArray(spec.fields) || spec.fields.length === 0) {
    throw new NandiDiagnosticError({
      code: 'E_SCHEMA_NO_FIELDS',
      category: 'SCHEMA',
      message: `Entity "${spec.entity}" has no fields defined`,
      filePath,
      jsonPointer: '/fields',
      entity: spec.entity,
      why: 'An entity must declare at least one business field in its "fields" array.',
      suggestion: 'Define fields under the "fields": [...] array in your schema.'
    });
  }

  const seenKeys = new Set<string>();
  for (let idx = 0; idx < spec.fields.length; idx++) {
    const field = spec.fields[idx];
    if (!field.key || typeof field.key !== 'string') {
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_FIELD_MISSING_KEY',
        category: 'SCHEMA',
        message: `A field in entity "${spec.entity}" is missing a "key"`,
        filePath,
        jsonPointer: `/fields/${idx}/key`,
        entity: spec.entity,
        why: 'Every field object must declare a unique "key" string attribute.',
        suggestion: 'Ensure every field has { "key": "my_field_name", "type": "string" }'
      });
    }

    if (seenKeys.has(field.key)) {
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_DUPLICATE_FIELD_KEY',
        category: 'SCHEMA',
        message: `Duplicate field key "${field.key}" in entity "${spec.entity}"`,
        filePath,
        jsonPointer: `/fields/${idx}/key`,
        entity: spec.entity,
        field: field.key,
        why: `Field keys must be unique within an entity. "${field.key}" was defined multiple times.`,
        suggestion: `Rename or remove the duplicate "${field.key}" entry.`
      });
    }
    seenKeys.add(field.key);

    if (!VALID_FIELD_TYPES.includes(field.type)) {
      const match = findClosestMatch(field.type, VALID_FIELD_TYPES);
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_INVALID_FIELD_TYPE',
        category: 'SCHEMA',
        message: `Invalid field type "${field.type}" on field "${field.key}"`,
        filePath,
        jsonPointer: `/fields/${idx}/type`,
        entity: spec.entity,
        field: field.key,
        why: `"${field.type}" is not a recognized Nandi field type.`,
        suggestion: match ? `Did you mean: "${match}"?` : 'Choose a valid field type.',
        validOptions: VALID_FIELD_TYPES
      });
    }
  }
}

/**
 * Builds a Zod field validator based on the field specification
 */
function buildFieldZodSchema(field: FieldSpec): z.ZodTypeAny {
  let schema: z.ZodTypeAny;

  switch (field.type) {
    case 'string':
    case 'text':
    case 'richtext':
    case 'badge': {
      let strSchema = z.string();
      if (field.min !== undefined) strSchema = strSchema.min(field.min);
      if (field.max !== undefined) strSchema = strSchema.max(field.max);
      schema = strSchema;
      break;
    }

    case 'select': {
      if (field.options && field.options.length > 0) {
        schema = z.enum(field.options as [string, ...string[]]);
      } else {
        schema = z.string();
      }
      break;
    }

    case 'multi_select': {
      if (field.options && field.options.length > 0) {
        schema = z.array(z.enum(field.options as [string, ...string[]]));
      } else {
        schema = z.array(z.string());
      }
      break;
    }

    case 'email':
      schema = z.string().email('Invalid email address');
      break;

    case 'phone':
      schema = z.string().regex(/^[+]?[0-9\s\-().]{7,25}$/, 'Invalid phone number format');
      break;

    case 'url':
      schema = z.string().url('Invalid URL format');
      break;

    case 'number': {
      let numSchema = z.number().int();
      if (field.min !== undefined) numSchema = numSchema.min(field.min);
      if (field.max !== undefined) numSchema = numSchema.max(field.max);
      schema = numSchema;
      break;
    }

    case 'decimal':
    case 'currency': {
      let decSchema = z.number();
      if (field.min !== undefined) decSchema = decSchema.min(field.min);
      if (field.max !== undefined) decSchema = decSchema.max(field.max);
      schema = decSchema;
      break;
    }

    case 'boolean':
      schema = z.boolean();
      break;

    case 'date':
      schema = z
        .string()
        .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Invalid date format (must be YYYY-MM-DD with 4-digit year >= 1000)')
        .refine(
          (val) => {
            const [y, m, d] = val.split('-').map(Number);
            if (y < 1000 || y > 9999) return false;
            const dateObj = new Date(0);
            dateObj.setUTCFullYear(y, m - 1, d);
            dateObj.setUTCHours(0, 0, 0, 0);
            return (
              dateObj.getUTCFullYear() === y &&
              dateObj.getUTCMonth() === m - 1 &&
              dateObj.getUTCDate() === d
            );
          },
          { message: 'Invalid calendar date (day does not exist in this month)' }
        );
      break;

    case 'datetime':
      schema = z.string().or(z.date());
      break;

    case 'time':
      schema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/, 'Invalid time format (HH:mm or HH:mm:ss)');
      break;

    case 'file':
    case 'image':
      schema = z.object({
        id: z.string(),
        url: z.string(),
        name: z.string().optional(),
        size: z.number().optional(),
        mime_type: z.string().optional()
      }).or(z.string());
      break;

    case 'color':
      schema = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Invalid hex color code');
      break;

    case 'geo':
      schema = z.object({
        lat: z.number(),
        lng: z.number(),
        address: z.string().optional()
      });
      break;

    case 'vector':
      schema = z.array(z.number());
      break;

    case 'uuid':
      schema = z.string().uuid('Invalid UUID format');
      break;

    case 'autoincrement':
      schema = z.number().int().positive();
      break;

    case 'relation':
      schema = z.string();
      break;

    case 'sub_collection':
      schema = z.array(z.record(z.string(), z.any()));
      break;

    case 'json':
    default:
      schema = z.any();
      break;
  }

  if (field.default !== undefined) {
    schema = schema.default(field.default);
  }

  if (!field.required) {
    schema = schema.optional().nullable();
  }

  return schema;
}

/**
 * Compiles and freezes an EntitySpec into a runtime CompiledEntity
 * This runs ONCE at boot. Zero JSON parsing or schema building happens at request time.
 */
export function compileEntity(spec: EntitySpec, filePath?: string): CompiledEntity {
  validateEntitySpec(spec, filePath);

  const isAutoIncrementId = spec.settings?.id_strategy === 'autoincrement';
  const shape: Record<string, z.ZodTypeAny> = {
    id: isAutoIncrementId ? z.union([z.number().int(), z.string().min(1)]).optional() : z.string().min(1)
  };

  const fieldKeys = new Set<string>(['id', 'created_at', 'updated_at', 'deleted_at', 'deleted_by', '_lock_version']);
  const fieldTypeMap = new Map<string, any>();
  const searchableKeys = new Set<string>();
  const allowOnSubmitKeys = new Set<string>();
  const piiKeys = new Set<string>();
  const encryptedKeys = new Set<string>();

  fieldTypeMap.set('id', isAutoIncrementId ? 'number' : 'string');
  fieldTypeMap.set('created_at', 'datetime');
  fieldTypeMap.set('updated_at', 'datetime');
  fieldTypeMap.set('deleted_at', 'datetime');
  fieldTypeMap.set('deleted_by', 'string');
  fieldTypeMap.set('_lock_version', 'number');

  if (spec.docstatus_enabled) {
    fieldKeys.add('docstatus');
    fieldTypeMap.set('docstatus', 'number');
    shape.docstatus = z.number().int().min(0).max(2).default(0);

    fieldKeys.add('amended_from');
    fieldTypeMap.set('amended_from', 'string');
    shape.amended_from = z.string().optional().nullable();
  }

  if (spec.temporal) {
    fieldKeys.add('valid_from');
    fieldTypeMap.set('valid_from', 'datetime');
    shape.valid_from = z.string().optional();

    fieldKeys.add('valid_to');
    fieldTypeMap.set('valid_to', 'datetime');
    shape.valid_to = z.string().optional().nullable();
  }

  for (const field of spec.fields) {
    shape[field.key] = buildFieldZodSchema(field);
    if (!field.virtual) {
      fieldKeys.add(field.key);
      fieldTypeMap.set(field.key, field.type);
    }
    if (field.searchable) {
      searchableKeys.add(field.key);
    }
    if (field.allow_on_submit) {
      allowOnSubmitKeys.add(field.key);
    }
    if (field.pii) {
      piiKeys.add(field.key);
    }
    if (field.encrypted) {
      encryptedKeys.add(field.key);
    }
  }

  if (!shape.created_at) shape.created_at = z.string().optional();
  if (!shape.updated_at) shape.updated_at = z.string().optional();
  if (!shape.deleted_at) shape.deleted_at = z.string().optional().nullable();
  if (!shape.deleted_by) shape.deleted_by = z.string().optional().nullable();

  const validator = z.object(shape).strict();
  const partialValidator = validator.partial();

  return Object.freeze({
    spec: Object.freeze(JSON.parse(JSON.stringify(spec))),
    tableName: spec.table_name,
    fieldKeys: Object.freeze(fieldKeys),
    fieldTypeMap: Object.freeze(fieldTypeMap),
    searchableKeys: Object.freeze(searchableKeys),
    allowOnSubmitKeys: Object.freeze(allowOnSubmitKeys),
    piiKeys: Object.freeze(piiKeys),
    encryptedKeys: Object.freeze(encryptedKeys),
    validator,
    partialValidator
  });
}

/**
 * Compiles an entity along with all its declared historical/alternate versions
 * Enables developers to shift between versions instantly at runtime.
 */
export function compileEntityWithVersions(spec: EntitySpec, filePath?: string): Map<string, CompiledEntity> {
  const versionsMap = new Map<string, CompiledEntity>();
  const defaultVersion = spec.version || '1.0.0';

  // 1. Compile base entity as default
  const baseCompiled = compileEntity(spec, filePath);
  versionsMap.set(defaultVersion, baseCompiled);

  // 2. Compile any historical/alternate versions declared in spec.versions
  if (spec.versions) {
    for (const [vKey, vOverrides] of Object.entries(spec.versions)) {
      const mergedSpec: EntitySpec = {
        ...spec,
        ...vOverrides,
        version: vKey,
        fields: (vOverrides.fields as any) || spec.fields
      };
      versionsMap.set(vKey, compileEntity(mergedSpec, filePath));
    }
  }

  return versionsMap;
}

/**
 * Validates query filters and sorting against the compiled entity whitelist
 * Rejects illegal fields, invalid operators, or mismatched types with exact diagnostic feedback.
 */
export function validateQueryAgainstEntity(
  compiled: CompiledEntity,
  options: {
    filters?: FilterCondition[];
    sort?: { field: string; direction: 'asc' | 'desc' }[];
    select?: string[];
    userRoles?: string[];
  }
): void {
  const allowedFieldList = Array.from(new Set([...compiled.fieldKeys, ...compiled.spec.fields.map((f) => f.key)]));
  const allowedFieldSet = new Set(allowedFieldList);

  // 1. Validate Select / Projection
  if (options.select) {
    for (const field of options.select) {
      if (!allowedFieldSet.has(field)) {
        throw new NandiDiagnosticError({
          category: 'QUERY',
          message: `Unwhitelisted select field: "${field}"`,
          entity: compiled.spec.entity,
          field,
          why: `Field "${field}" does not exist on entity "${compiled.spec.entity}".`,
          validOptions: allowedFieldList
        });
      }
    }
  }

  // 2. Validate Sort
  if (options.sort) {
    for (const s of options.sort) {
      if (!compiled.fieldKeys.has(s.field)) {
        throw new NandiDiagnosticError({
          category: 'QUERY',
          message: `Unwhitelisted sort field: "${s.field}"`,
          entity: compiled.spec.entity,
          field: s.field,
          why: `Cannot sort by "${s.field}" because it does not exist on entity "${compiled.spec.entity}".`,
          validOptions: allowedFieldList
        });
      }
      if (s.direction !== 'asc' && s.direction !== 'desc') {
        throw new NandiDiagnosticError({
          category: 'QUERY',
          message: `Invalid sort direction: "${s.direction}"`,
          entity: compiled.spec.entity,
          field: s.field,
          why: `Sort direction must be either "asc" or "desc".`,
          suggestion: 'Change direction to "asc" or "desc".'
        });
      }
      checkFieldPermission(compiled, s.field, options.userRoles);
    }
  }

  // 3. Validate Filters
  if (options.filters) {
    if (options.filters.length > 10) {
      throw new NandiDiagnosticError({
        category: 'QUERY',
        message: `Exceeded maximum filter count limit (received ${options.filters.length}, max allowed: 10)`,
        entity: compiled.spec.entity,
        why: 'To prevent Denial of Service and excessive database query plan complexity, Nandi clamps queries to a maximum of 10 filters.',
        suggestion: 'Reduce the number of filter conditions or use full-text search.'
      });
    }

    for (const f of options.filters) {
      if (!compiled.fieldKeys.has(f.field)) {
        throw new NandiDiagnosticError({
          category: 'QUERY',
          message: `Unwhitelisted filter field: "${f.field}"`,
          entity: compiled.spec.entity,
          field: f.field,
          why: `Cannot filter on "${f.field}" because it does not exist on entity "${compiled.spec.entity}".`,
          validOptions: allowedFieldList
        });
      }

      if (!ALLOWED_OPERATORS.has(f.operator)) {
        const allowedOpsList = Array.from(ALLOWED_OPERATORS);
        throw new NandiDiagnosticError({
          category: 'QUERY',
          message: `Illegal query operator: "${f.operator}" on field "${f.field}"`,
          entity: compiled.spec.entity,
          field: f.field,
          why: `"${f.operator}" is not a permitted query operator.`,
          validOptions: allowedOpsList
        });
      }

      checkFieldPermission(compiled, f.field, options.userRoles);

      const expectedType = compiled.fieldTypeMap.get(f.field);
      if (expectedType === 'number' || expectedType === 'currency' || expectedType === 'decimal') {
        if (f.operator === 'in') {
          if (!Array.isArray(f.value) || f.value.some((v: any) => typeof v !== 'number' && isNaN(Number(v)))) {
            throw new NandiDiagnosticError({
              category: 'QUERY',
              message: `Type mismatch on field "${f.field}" with "in" operator`,
              entity: compiled.spec.entity,
              field: f.field,
              why: `Field "${f.field}" is of type "${expectedType}" and expects an array of numbers.`,
              suggestion: 'Ensure all values in the array are valid numbers.'
            });
          }
        } else if (typeof f.value !== 'number' && isNaN(Number(f.value))) {
          throw new NandiDiagnosticError({
            category: 'QUERY',
            message: `Type mismatch on field "${f.field}"`,
            entity: compiled.spec.entity,
            field: f.field,
            why: `Field "${f.field}" expects a numeric value (${expectedType}), but received ${typeof f.value}: "${f.value}".`,
            suggestion: 'Pass a valid numeric value.'
          });
        }
      }
    }
  }
}

function checkFieldPermission(compiled: CompiledEntity, fieldKey: string, userRoles?: string[]): void {
  const fieldSpec = compiled.spec.fields.find(f => f.key === fieldKey);
  if (fieldSpec?.visible_to && fieldSpec.visible_to.length > 0) {
    if (!userRoles || !userRoles.some(r => fieldSpec.visible_to!.includes(r))) {
      throw new NandiDiagnosticError({
        category: 'PERMISSION',
        message: `Access denied to restricted field: "${fieldKey}"`,
        entity: compiled.spec.entity,
        field: fieldKey,
        why: `Field "${fieldKey}" is restricted to roles: [${fieldSpec.visible_to.join(', ')}]. The current user does not have clearance.`,
        suggestion: 'Grant the required role or remove this field from your query/sort parameters.'
      });
    }
  }
}

/**
 * Extends a base entity specification with dynamic custom fields or overrides.
 * Custom fields are flagged with { custom: true } for UI rendering and migration separation.
 */
export function extendEntity(
  baseSpec: EntitySpec,
  extensions: {
    fields?: FieldSpec[];
    permissions?: EntitySpec['permissions'];
    settings?: Partial<NonNullable<EntitySpec['settings']>>;
  }
): EntitySpec {
  const mergedFields = [...baseSpec.fields];
  const existingKeys = new Set(baseSpec.fields.map((f) => f.key));

  if (extensions.fields) {
    for (const extField of extensions.fields) {
      if (existingKeys.has(extField.key)) {
        throw new NandiDiagnosticError({
          code: 'E_SCHEMA_DUPLICATE_FIELD_KEY',
          category: 'SCHEMA',
          message: `Cannot add extension field "${extField.key}" to entity "${baseSpec.entity}"`,
          entity: baseSpec.entity,
          field: extField.key,
          why: `A core field with the key "${extField.key}" already exists on entity "${baseSpec.entity}".`,
          suggestion: `Rename the custom field (e.g. "custom_${extField.key}") to avoid collisions.`
        });
      }
      mergedFields.push({ ...extField, custom: true });
      existingKeys.add(extField.key);
    }
  }

  return {
    ...baseSpec,
    fields: mergedFields,
    permissions: {
      ...baseSpec.permissions,
      ...extensions.permissions
    },
    settings: {
      ...baseSpec.settings,
      ...extensions.settings
    }
  };
}
