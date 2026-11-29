import { EntitySpec } from './types.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export type MigrationStepFn = (spec: Record<string, any>) => Record<string, any>;

export class EntitySchemaMigrator {
  private static steps: Map<string, MigrationStepFn> = new Map();

  /**
   * Registers a permanent, immutable migration step from one schema_version to the next.
   * Once released, migration steps are never mutated.
   */
  public static registerStep(fromVersion: number, toVersion: number, fn: MigrationStepFn): void {
    const key = `${fromVersion}->${toVersion}`;
    this.steps.set(key, fn);
  }

  /**
   * Upgrades an entity schema definition through registered migration steps
   * to reach the target schema_version.
   */
  public static migrate(rawSpec: Record<string, any>, targetVersion: number = 1): EntitySpec {
    let currentSpec = JSON.parse(JSON.stringify(rawSpec));
    let currentVersion = currentSpec.schema_version || 1;

    if (currentVersion === targetVersion) {
      return currentSpec as EntitySpec;
    }

    if (currentVersion > targetVersion) {
      throw new NandiDiagnosticError({
        code: 'E_SCHEMA_DOWNGRADE_UNSUPPORTED',
        category: 'SCHEMA',
        message: `Cannot downgrade entity schema from v${currentVersion} to v${targetVersion}`,
        jsonPointer: '/schema_version',
        entity: currentSpec.entity,
        why: 'Schema downgrades are not supported because newer features cannot be represented in older schemas.'
      });
    }

    while (currentVersion < targetVersion) {
      const nextVersion = currentVersion + 1;
      const stepKey = `${currentVersion}->${nextVersion}`;
      const stepFn = this.steps.get(stepKey);

      if (!stepFn) {
        throw new NandiDiagnosticError({
          code: 'E_SCHEMA_MIGRATION_STEP_MISSING',
          category: 'SCHEMA',
          message: `No migration path found for entity "${currentSpec.entity}" from v${currentVersion} to v${nextVersion}`,
          jsonPointer: '/schema_version',
          entity: currentSpec.entity,
          why: `The schema version v${currentVersion} has no registered migrator to reach v${nextVersion}.`,
          suggestion: 'Check if you have all required Nandi schema migration plugins loaded.'
        });
      }

      currentSpec = stepFn(currentSpec);
      currentSpec.schema_version = nextVersion;
      currentVersion = nextVersion;
    }

    return currentSpec as EntitySpec;
  }
}
