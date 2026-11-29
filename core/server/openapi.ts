import { CompiledEntity, FieldSpec } from '../schema/types.js';

export interface OpenApiSpecOptions {
  title?: string;
  version?: string;
  description?: string;
}

/**
 * Maps Nandi field types to OpenAPI 3.0 JSON Schema data types
 */
function mapFieldToOpenApiProperty(field: FieldSpec): any {
  switch (field.type) {
    case 'number':
      return { type: 'integer', description: field.label };
    case 'decimal':
    case 'currency':
      return { type: 'number', format: 'double', description: field.label };
    case 'boolean':
      return { type: 'boolean', description: field.label };
    case 'date':
      return { type: 'string', format: 'date', description: field.label };
    case 'datetime':
      return { type: 'string', format: 'date-time', description: field.label };
    case 'email':
      return { type: 'string', format: 'email', description: field.label };
    case 'url':
      return { type: 'string', format: 'uri', description: field.label };
    case 'select':
      return {
        type: 'string',
        enum: field.options || [],
        description: field.label
      };
    case 'multi_select':
      return {
        type: 'array',
        items: { type: 'string', enum: field.options || [] },
        description: field.label
      };
    case 'vector':
      return {
        type: 'array',
        items: { type: 'number' },
        description: field.label
      };
    case 'file':
    case 'image':
      return {
        type: 'object',
        properties: {
          id: { type: 'string' },
          url: { type: 'string' },
          name: { type: 'string' },
          size: { type: 'integer' },
          mime_type: { type: 'string' }
        },
        description: field.label
      };
    case 'geo':
      return {
        type: 'object',
        properties: {
          lat: { type: 'number' },
          lng: { type: 'number' },
          address: { type: 'string' }
        },
        description: field.label
      };
    case 'sub_collection':
      return {
        type: 'array',
        items: { type: 'object' },
        description: field.label
      };
    case 'json':
      return { type: 'object', description: field.label };
    case 'string':
    case 'text':
    case 'richtext':
    case 'phone':
    case 'badge':
    case 'relation':
    default:
      return { type: 'string', description: field.label };
  }
}

/**
 * Dynamically generates OpenAPI 3.0 specification from compiled Nandi entities
 */
export function generateOpenApiSpec(
  entities: CompiledEntity[],
  options: OpenApiSpecOptions = {}
): Record<string, any> {
  const title = options.title || 'NANDI Framework REST API';
  const version = options.version || '1.0.0';
  const description = options.description || 'Auto-generated metadata-driven REST API documentation';

  const paths: Record<string, any> = {};
  const schemas: Record<string, any> = {};

  for (const entity of entities) {
    const entityName = entity.spec.entity;
    const pathName = entity.spec.table_name || entityName.toLowerCase();
    const basePath = `/api/v1/${pathName}`;

    // 1. Build Entity Schema
    const properties: Record<string, any> = {
      id: { type: 'string', description: 'Primary Key' },
      created_at: { type: 'string', format: 'date-time' },
      updated_at: { type: 'string', format: 'date-time' },
      _lock_version: { type: 'integer', description: 'Optimistic locking version' }
    };

    const requiredFields: string[] = ['id'];

    for (const field of entity.spec.fields) {
      properties[field.key] = mapFieldToOpenApiProperty(field);
      if (field.required) {
        requiredFields.push(field.key);
      }
    }

    schemas[entityName] = {
      type: 'object',
      required: requiredFields,
      properties
    };

    // 2. Build Paths
    paths[basePath] = {
      get: {
        summary: `List ${entityName} records`,
        tags: [entity.spec.module || 'default'],
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 }, description: 'Page size' },
          { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 }, description: 'Offset' },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Full-text search' },
          { name: 'sort', in: 'query', schema: { type: 'string' }, description: 'Sort (e.g. -created_at,name)' },
          { name: 'include_deleted', in: 'query', schema: { type: 'boolean' }, description: 'Include soft-deleted records' }
        ],
        responses: {
          '200': {
            description: 'Successful response',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { type: 'array', items: { $ref: `#/components/schemas/${entityName}` } },
                    meta: {
                      type: 'object',
                      properties: {
                        limit: { type: 'integer' },
                        offset: { type: 'integer' },
                        count: { type: 'integer' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      },
      post: {
        summary: `Create ${entityName}`,
        tags: [entity.spec.module || 'default'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${entityName}` }
            }
          }
        },
        responses: {
          '201': {
            description: 'Created successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: `#/components/schemas/${entityName}` }
                  }
                }
              }
            }
          },
          '400': {
            description: 'Validation failed'
          }
        }
      }
    };

    paths[`${basePath}/{id}`] = {
      get: {
        summary: `Get ${entityName} by ID`,
        tags: [entity.spec.module || 'default'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            description: 'Found',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: `#/components/schemas/${entityName}` }
                  }
                }
              }
            }
          },
          '404': { description: 'Record not found' }
        }
      },
      put: {
        summary: `Update ${entityName}`,
        tags: [entity.spec.module || 'default'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object' }
            }
          }
        },
        responses: {
          '200': {
            description: 'Updated successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: `#/components/schemas/${entityName}` }
                  }
                }
              }
            }
          },
          '409': { description: 'Concurrency conflict (_lock_version mismatch)' }
        }
      },
      delete: {
        summary: `Delete ${entityName}`,
        tags: [entity.spec.module || 'default'],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'force', in: 'query', schema: { type: 'boolean' }, description: 'Hard purge from database' }
        ],
        responses: {
          '200': { description: 'Deleted successfully' }
        }
      }
    };

    paths[`${basePath}/{id}/restore`] = {
      post: {
        summary: `Restore soft-deleted ${entityName}`,
        tags: [entity.spec.module || 'default'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Restored successfully' }
        }
      }
    };
  }

  return {
    openapi: '3.0.3',
    info: {
      title,
      version,
      description
    },
    paths,
    components: {
      schemas
    }
  };
}
