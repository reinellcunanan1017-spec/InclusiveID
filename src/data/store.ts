
export interface EconomicIdentity {
  id: string;
  displayName: string;
  occupation: string;
  serviceArea: string;
  skills: string[];
  verificationStatus: "self-declared";
  createdAt: string;
}

export interface TrustEvidence {
  id: string;
  identityId: string;
  skill: string;
  evidenceDescription: string;
  evidenceReference?: string;
  status: "pending" | "approved" | "rejected";
  submittedAt: string;
  reviewedAt?: string;
  verifierId?: string;
  decisionReason?: string;
}

export interface AuditRecord {
  id: string;
  evidenceId: string;
  action: "evidence_submitted" | "evidence_approved" | "evidence_rejected";
  actorId: string;
  reason?: string;
  timestamp: string;
}

export const identities = new Map<string, EconomicIdentity>();

export const evidenceRecords = new Map<string, TrustEvidence>();

export const auditRecords = new Map<string, AuditRecord>();

