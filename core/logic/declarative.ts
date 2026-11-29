import { CompiledEntity, FieldSpec } from '../schema/types.js';
import { evaluateFormula } from '../schema/formula.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

/**
 * Layer 1: Zero-Code Declarative Business Logic Engine
 * Evaluates required_if and show_if rules declared directly in schema JSON.
 */
export class DeclarativeLogicEngine {
  /**
   * Validates conditional requirements (required_if) against a record
   */
  public static validateConditionalRules(
    entity: CompiledEntity,
    record: Record<string, any>
  ): void {
    for (const field of entity.spec.fields) {
      const requiredIf = (field as any).required_if as string | undefined;
      if (!requiredIf) continue;

      let conditionMet = false;
      try {
        conditionMet = Boolean(evaluateFormula(requiredIf, record));
      } catch {
        conditionMet = false;
      }

      if (conditionMet) {
        const val = record[field.key];
        const isEmpty = val === undefined || val === null || val === '';

        if (isEmpty) {
          throw new NandiDiagnosticError({
            category: 'VALIDATION',
            code: 'E_VALIDATION_CONDITIONAL_REQUIRED',
            message: `Field "${field.label || field.key}" is required when "${requiredIf}" is true`,
            entity: entity.spec.entity,
            field: field.key,
            why: `The condition "${requiredIf}" evaluated to true, making "${field.key}" mandatory.`,
            suggestion: `Provide a valid value for "${field.label || field.key}".`
          });
        }
      }
    }
  }

  /**
   * Determines if a field should be shown based on its show_if rule
   */
  public static isFieldVisible(field: FieldSpec, record: Record<string, any>): boolean {
    if (!field.show_if) return true;
    try {
      return Boolean(evaluateFormula(field.show_if, record));
    } catch {
      return true;
    }
  }
}
