import { CompiledEntity, EntitySpec, FieldSpec } from '../schema/types.js';
import { compileEntity } from '../schema/compiler.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface FormVariantSpec {
  name: string;
  label?: string;
  fields: string[]; // List of field keys included in this presentation
  fieldOverrides?: Record<string, Partial<FieldSpec>>;
}

/**
 * Layer 3: Form Variants & Context Engine
 * Allows multiple distinct form presentations (e.g. quick_create vs enterprise)
 * over the same underlying database entity without duplicating schema code.
 */
export class FormVariantEngine {
  private static variantRegistry = new Map<string, Map<string, FormVariantSpec>>();

  public static registerVariant(entityName: string, variant: FormVariantSpec): void {
    let variants = this.variantRegistry.get(entityName);
    if (!variants) {
      variants = new Map();
      this.variantRegistry.set(entityName, variants);
    }
    variants.set(variant.name, variant);
  }

  public static getVariant(
    baseEntity: CompiledEntity,
    variantName: string
  ): CompiledEntity {
    const variants = this.variantRegistry.get(baseEntity.spec.entity);
    const variant = variants?.get(variantName);

    if (!variant) {
      const available = variants ? Array.from(variants.keys()) : [];
      throw new NandiDiagnosticError({
        category: 'SCHEMA',
        code: 'E_VARIANT_NOT_FOUND',
        message: `Form variant "${variantName}" not found on entity "${baseEntity.spec.entity}"`,
        entity: baseEntity.spec.entity,
        why: `No form presentation named "${variantName}" has been registered for "${baseEntity.spec.entity}".`,
        suggestion: `Choose from available variants: [${available.join(', ')}]`,
        validOptions: available
      });
    }

    const fieldKeySet = new Set(variant.fields);
    const filteredFields: FieldSpec[] = [];

    for (const f of baseEntity.spec.fields) {
      if (fieldKeySet.has(f.key)) {
        const overrides = variant.fieldOverrides?.[f.key] || {};
        filteredFields.push({ ...f, ...overrides });
      }
    }

    const variantSpec: EntitySpec = {
      ...baseEntity.spec,
      entity: `${baseEntity.spec.entity}_Variant_${variant.name}`,
      label: variant.label || `${baseEntity.spec.label} (${variant.name})`,
      fields: filteredFields
    };

    return compileEntity(variantSpec);
  }

  public static clear(): void {
    this.variantRegistry.clear();
  }
}
