import { CompiledEntity, WorkflowTransition } from '../schema/types.js';
import { Repository } from '../repository/base.js';
import { AuthUser, RbacEngine } from '../auth/rbac.js';
import { evaluateFormula } from '../schema/formula.js';
import { HookPipeline } from '../logic/hooks.js';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface AvailableAction {
  action: string;
  label: string;
  from: string | string[];
  to: string;
  requires_comment?: boolean;
}

export interface TransitionResult {
  record: any;
  action: string;
  previousState: string;
  newState: string;
  comment?: string;
  by: string;
  timestamp: string;
}

/**
 * Enterprise Workflow & State Machine Engine
 * Models document lifecycles, validates role-gated transitions, evaluates conditional rules,
 * and tracks state transition history.
 */
export class WorkflowEngine {
  /**
   * Discovers all available workflow actions currently permitted for the user on this record
   */
  public static getAvailableActions(
    entity: CompiledEntity,
    record: Record<string, any>,
    user?: AuthUser
  ): AvailableAction[] {
    const workflow = entity.spec.workflow;
    if (!workflow || !Array.isArray(workflow.transitions)) {
      return [];
    }

    const stateField = workflow.state_field;
    const currentState = record[stateField] || workflow.initial_state;
    const userRoles = this.getUserRoles(user);
    const isAdmin = RbacEngine.isAdmin(user);

    const available: AvailableAction[] = [];

    for (const trans of workflow.transitions) {
      // 1. Check 'from' state
      const allowedFrom = Array.isArray(trans.from) ? trans.from : [trans.from];
      if (!allowedFrom.includes(currentState) && !allowedFrom.includes('*')) {
        continue;
      }

      // 2. Check role authorization
      if (!isAdmin && trans.roles && trans.roles.length > 0) {
        const hasRole = userRoles.some((r) => trans.roles!.includes(r));
        if (!hasRole) continue;
      }

      // 3. Evaluate conditional rule (e.g. "total_amount <= 100000")
      if (trans.condition) {
        try {
          const conditionPassed = Boolean(evaluateFormula(trans.condition, record));
          if (!conditionPassed) continue;
        } catch {
          continue;
        }
      }

      available.push({
        action: trans.action,
        label: trans.label || trans.action,
        from: trans.from,
        to: trans.to,
        requires_comment: trans.requires_comment
      });
    }

    return available;
  }

  /**
   * Executes a workflow transition with strict validation, condition checking, and audit tracking
   */
  public static async executeTransition(
    entity: CompiledEntity,
    repo: Repository,
    recordId: string,
    actionName: string,
    user?: AuthUser,
    payload: { comment?: string } = {}
  ): Promise<TransitionResult> {
    const workflow = entity.spec.workflow;
    if (!workflow) {
      throw new NandiDiagnosticError({
        category: 'BUSINESS_RULE',
        code: 'E_WORKFLOW_NOT_CONFIGURED',
        message: `Entity "${entity.spec.entity}" does not have a workflow configured`,
        entity: entity.spec.entity,
        why: 'The document does not define a "workflow" specification in its schema.',
        suggestion: 'Declare a workflow block with state_field and transitions in the entity schema.'
      });
    }

    const currentRecord = repo.findById(recordId);
    if (!currentRecord) {
      throw new NandiDiagnosticError({
        category: 'BUSINESS_RULE',
        code: 'E_RECORD_NOT_FOUND',
        message: `Record "${recordId}" not found for workflow transition`,
        entity: entity.spec.entity,
        why: `The target record with ID "${recordId}" does not exist in ${entity.spec.entity}.`
      });
    }

    const stateField = workflow.state_field;
    const currentState = currentRecord[stateField] || workflow.initial_state;

    // 1. Find matching transition
    const matchingTrans = workflow.transitions.find((t) => {
      if (t.action !== actionName) return false;
      const allowedFrom = Array.isArray(t.from) ? t.from : [t.from];
      return allowedFrom.includes(currentState) || allowedFrom.includes('*');
    });

    if (!matchingTrans) {
      const validTransitions = workflow.transitions
        .filter((t) => {
          const allowedFrom = Array.isArray(t.from) ? t.from : [t.from];
          return allowedFrom.includes(currentState) || allowedFrom.includes('*');
        })
        .map((t) => t.action);

      throw new NandiDiagnosticError({
        category: 'BUSINESS_RULE',
        code: 'E_WORKFLOW_INVALID_TRANSITION',
        message: `Cannot execute action "${actionName}" from state "${currentState}" on ${entity.spec.entity}`,
        entity: entity.spec.entity,
        why: `No transition with action "${actionName}" is valid when document is in state "${currentState}".`,
        suggestion: `Valid actions from "${currentState}": [${validTransitions.join(', ')}]`,
        validOptions: validTransitions
      });
    }

    // 2. Role authorization check (Level 3 RBAC)
    const isAdmin = RbacEngine.isAdmin(user);
    if (!isAdmin && matchingTrans.roles && matchingTrans.roles.length > 0) {
      const userRoles = this.getUserRoles(user);
      const hasRole = userRoles.some((r) => matchingTrans.roles!.includes(r));
      if (!hasRole) {
        throw new NandiDiagnosticError({
          category: 'PERMISSION',
          code: 'E_PERMISSION_DENIED',
          message: `Permission denied: Cannot execute workflow action "${actionName}"`,
          entity: entity.spec.entity,
          why: `Action "${actionName}" requires one of the following roles: [${matchingTrans.roles.join(', ')}]. Caller role: "${user?.role || 'anonymous'}".`,
          suggestion: 'Request elevation or approval from an authorized user.'
        });
      }
    }

    // 3. Comment requirement check
    if (matchingTrans.requires_comment && (!payload.comment || !payload.comment.trim())) {
      throw new NandiDiagnosticError({
        category: 'VALIDATION',
        code: 'E_WORKFLOW_COMMENT_REQUIRED',
        message: `Action "${actionName}" requires a mandatory explanation comment`,
        entity: entity.spec.entity,
        why: `The transition from "${currentState}" to "${matchingTrans.to}" requires an audit justification comment.`,
        suggestion: 'Provide a non-empty "comment" in the request payload.'
      });
    }

    // 4. Dynamic Condition check
    if (matchingTrans.condition) {
      const conditionPassed = Boolean(evaluateFormula(matchingTrans.condition, currentRecord));
      if (!conditionPassed) {
        throw new NandiDiagnosticError({
          category: 'BUSINESS_RULE',
          code: 'E_WORKFLOW_CONDITION_FAILED',
          message: `Condition failed for action "${actionName}": "${matchingTrans.condition}"`,
          entity: entity.spec.entity,
          why: `The document data did not meet the condition "${matchingTrans.condition}" required for this transition.`,
          suggestion: 'Ensure the document values satisfy the workflow criteria before executing this action.'
        });
      }
    }

    // 5. Update state atomically
    const updates: Record<string, any> = {
      [stateField]: matchingTrans.to
    };

    const updatedRecord = repo.update(recordId, updates as any, { user });

    const result: TransitionResult = {
      record: updatedRecord,
      action: actionName,
      previousState: currentState,
      newState: matchingTrans.to,
      comment: payload.comment,
      by: user?.id || 'system',
      timestamp: new Date().toISOString()
    };

    return result;
  }

  private static getUserRoles(user?: AuthUser): string[] {
    if (!user) return ['anonymous'];
    const roles = new Set<string>();
    if (user.role) roles.add(user.role);
    if (Array.isArray(user.roles)) {
      user.roles.forEach((r) => roles.add(r));
    }
    return Array.from(roles);
  }
}
