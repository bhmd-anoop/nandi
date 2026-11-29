import type { EntityRegistry } from '../registry/entity.js';
import { RbacEngine, type AuthUser } from '../auth/rbac.js';

export interface SearchResultItem {
  entity: string;
  entityLabel: string;
  module: string;
  id: string;
  title: string;
  snippet: string;
  score: number;
  data: Record<string, any>;
}

export interface UniversalSearchResult {
  query: string;
  totalMatches: number;
  results: SearchResultItem[];
}

export class UniversalSearchEngine {
  constructor(private registry: EntityRegistry) {}

  search(
    query: string,
    caller?: AuthUser,
    options: { limit?: number; module?: string; entities?: string[] } = {}
  ): UniversalSearchResult {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) {
      return { query, totalMatches: 0, results: [] };
    }

    const limit = options.limit || 20;
    const allEntities = this.registry.getAllEntities();
    const results: SearchResultItem[] = [];

    for (const compiledEntity of allEntities) {
      const entityName = compiledEntity.spec.entity;

      // Filter by module/entity whitelist if provided
      if (options.module && compiledEntity.spec.module !== options.module) continue;
      if (options.entities && !options.entities.includes(entityName)) continue;

      // Check RBAC Level 2 (Entity read permission)
      try {
        RbacEngine.checkEntityAccess(compiledEntity, 'read', caller);
      } catch {
        continue; // Caller has no access to this entity
      }

      const repo = this.registry.getRepository(entityName);
      if (!repo) continue;

      const titleField =
        compiledEntity.spec.settings?.title_field ||
        compiledEntity.spec.fields.find(f => f.key === 'name' || f.key === 'title')?.key ||
        'id';

      // Determine search columns
      const searchableKeys: string[] = compiledEntity.searchableKeys.size > 0
        ? Array.from(compiledEntity.searchableKeys)
        : compiledEntity.spec.fields
            .filter(f => f.type === 'string' || f.type === 'text' || f.type === 'email')
            .map(f => f.key);

      if (searchableKeys.length === 0) continue;

      // Query records
      let queryOptions: any = { limit: 100 };
      try {
        queryOptions = RbacEngine.applyRowLevelSecurity(compiledEntity, queryOptions, caller);
      } catch {
        continue;
      }

      const records = repo.findMany(queryOptions);

      for (const rec of records) {
        let matched = false;
        let matchedKey = '';
        let matchedValue = '';
        let score = 0;

        const titleVal = String(rec[titleField] ?? rec.id ?? '');
        const lowerTitle = titleVal.toLowerCase();

        // Exact match
        if (lowerTitle === cleanQuery || String(rec.id).toLowerCase() === cleanQuery) {
          matched = true;
          matchedKey = titleField;
          matchedValue = titleVal;
          score = 100;
        } else if (lowerTitle.startsWith(cleanQuery)) {
          matched = true;
          matchedKey = titleField;
          matchedValue = titleVal;
          score = 80;
        } else if (lowerTitle.includes(cleanQuery)) {
          matched = true;
          matchedKey = titleField;
          matchedValue = titleVal;
          score = 50;
        } else {
          // Search other fields
          for (const key of searchableKeys) {
            const val = rec[key];
            if (val !== undefined && val !== null) {
              const strVal = String(val);
              if (strVal.toLowerCase().includes(cleanQuery)) {
                matched = true;
                matchedKey = key;
                matchedValue = strVal;
                score = 30;
                break;
              }
            }
          }
        }

        if (matched) {
          // Level 4 visible fields filter
          const sanitized = RbacEngine.filterVisibleFields(compiledEntity, rec, caller);

          results.push({
            entity: entityName,
            entityLabel: compiledEntity.spec.label || entityName,
            module: compiledEntity.spec.module,
            id: String(rec.id),
            title: titleVal,
            snippet: `Found in ${matchedKey}: "${matchedValue.slice(0, 80)}"`,
            score,
            data: sanitized
          });
        }
      }
    }

    // Rank by score descending, then by title
    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.title.localeCompare(b.title);
    });

    const finalResults = results.slice(0, limit);

    return {
      query,
      totalMatches: results.length,
      results: finalResults
    };
  }
}
