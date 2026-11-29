import { QueryOptions, FilterCondition, QueryOperator, CompiledEntity } from '../schema/types.js';

/**
 * Parses URL search parameters into structured Nandi QueryOptions
 * Supports field filtering (?price__gt=100), sorting (?sort=-created_at,name),
 * pagination (?limit=25&offset=50), full-text search (?search=keyword),
 * and recycle bin queries (?include_deleted=true).
 */
export function parseQueryParams(
  searchParams: URLSearchParams,
  entity?: CompiledEntity
): QueryOptions {
  const options: QueryOptions = {};
  const filters: FilterCondition[] = [];

  // 1. Pagination: limit & offset
  const limitParam = searchParams.get('limit');
  if (limitParam !== null) {
    const parsedLimit = parseInt(limitParam, 10);
    if (!isNaN(parsedLimit) && parsedLimit > 0) {
      options.limit = Math.min(parsedLimit, 1000); // safety cap
    }
  }

  const offsetParam = searchParams.get('offset');
  if (offsetParam !== null) {
    const parsedOffset = parseInt(offsetParam, 10);
    if (!isNaN(parsedOffset) && parsedOffset >= 0) {
      options.offset = parsedOffset;
    }
  }

  // 2. Full-text search
  const searchParam = searchParams.get('search') || searchParams.get('q');
  if (searchParam) {
    options.search = searchParam.trim();
  }

  // 3. Sorting (?sort=-created_at,name)
  const sortParam = searchParams.get('sort');
  if (sortParam) {
    const sortList: { field: string; direction: 'asc' | 'desc' }[] = [];
    const fields = sortParam.split(',');
    for (const rawField of fields) {
      const trimmed = rawField.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('-')) {
        sortList.push({ field: trimmed.slice(1), direction: 'desc' });
      } else {
        sortList.push({ field: trimmed, direction: 'asc' });
      }
    }
    if (sortList.length > 0) {
      options.sort = sortList;
    }
  }

  // 4. Projection (?select=id,name,email)
  const selectParam = searchParams.get('select') || searchParams.get('fields');
  if (selectParam) {
    options.select = selectParam.split(',').map((s) => s.trim()).filter(Boolean);
  }

  // 5. Soft-delete flags
  if (searchParams.get('include_deleted') === 'true') {
    options.includeDeleted = true;
  }
  if (searchParams.get('only_deleted') === 'true') {
    options.onlyDeleted = true;
  }

  // 6. Filtering
  const reservedParams = new Set([
    'limit',
    'offset',
    'page',
    'sort',
    'search',
    'q',
    'select',
    'fields',
    'include_deleted',
    'only_deleted',
    'force'
  ]);

  for (const [key, rawValue] of searchParams.entries()) {
    if (reservedParams.has(key)) continue;

    let field = key;
    let operator: QueryOperator = 'eq';

    if (key.includes('__')) {
      const [f, op] = key.split('__');
      field = f;
      switch (op) {
        case 'gt':
        case 'gte':
        case 'lt':
        case 'lte':
        case 'neq':
        case 'like':
        case 'in':
          operator = op;
          break;
        default:
          operator = 'eq';
      }
    }

    let value: any = rawValue;

    // Type coercion if entity schema is provided
    if (entity) {
      const fieldType = entity.fieldTypeMap.get(field);
      if (operator === 'in') {
        const parts = rawValue.split(',').map((p) => p.trim());
        if (fieldType === 'number' || fieldType === 'currency' || fieldType === 'decimal') {
          value = parts.map((p) => Number(p));
        } else {
          value = parts;
        }
      } else if (fieldType === 'number') {
        const num = parseInt(rawValue, 10);
        value = isNaN(num) ? rawValue : num;
      } else if (fieldType === 'decimal' || fieldType === 'currency') {
        const num = parseFloat(rawValue);
        value = isNaN(num) ? rawValue : num;
      } else if (fieldType === 'boolean') {
        value = rawValue === 'true' || rawValue === '1';
      }
    }

    filters.push({ field, operator, value });
  }

  if (filters.length > 0) {
    options.filters = filters;
  }

  return options;
}
