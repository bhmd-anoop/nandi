export type AuditAction = 'create' | 'update' | 'delete' | 'restore' | 'rollback';

export interface FieldChange {
  old: any;
  new: any;
}

export interface AuditEntry {
  id: string;
  entity: string;
  record_id: string;
  action: AuditAction;
  changes: Record<string, FieldChange>;
  snapshot?: any;
  user_id?: string | null;
  user_email?: string | null;
  ip_address?: string | null;
  prev_hash?: string | null;
  hash?: string | null;
  timestamp: string;
}

export interface AuditRecordOptions {
  entity: string;
  recordId: string;
  action: AuditAction;
  oldRecord?: any;
  newRecord?: any;
  userId?: string | null;
  userEmail?: string | null;
  ipAddress?: string | null;
}

export interface AuditVerificationResult {
  verified: boolean;
  total_checked: number;
  genesis_hash?: string;
  latest_hash?: string;
  broken_at?: {
    id: string;
    entity: string;
    record_id: string;
    reason: string;
    expected_hash?: string;
    actual_hash?: string;
  };
}
