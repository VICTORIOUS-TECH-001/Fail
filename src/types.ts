export type UserRole = 'admin' | 'counsel' | 'analyst';
export type UserStatus = 'active' | 'disabled';
export type DocumentStatus = 'uploaded' | 'analyzing' | 'analyzed' | 'error';

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuthStatus {
  needsBootstrap: boolean;
  bootstrapSecretRequired: boolean;
  userCount: number;
}

export interface RiskFinding {
  id: string;
  title: string;
  severity: 'High' | 'Medium' | 'Low';
  clauseReference: string;
  explanation: string;
  mitigation: string;
}

export interface KeyDate {
  label: string;
  dateOrTerm: string;
  importance: string;
}

export interface ObligationItem {
  party: string;
  obligation: string;
  triggerOrCadence: string;
}

export interface DocumentAnalysis {
  executiveSummary: string;
  documentCategory: string;
  jurisdictionOrScope: string;
  overallRiskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  parties: string[];
  keyDatesAndDeadlines: KeyDate[];
  riskFindings: RiskFinding[];
  obligations: ObligationItem[];
  missingProtections: string[];
}

export interface DocumentItem {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  docType: string;
  status: DocumentStatus;
  analysisError: string | null;
  analysis: DocumentAnalysis | null;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
  hasBinaryPayload: boolean;
  excerpt: string;
  contentText?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
}
