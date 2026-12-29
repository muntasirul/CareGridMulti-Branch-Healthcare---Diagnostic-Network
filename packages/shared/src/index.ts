export enum UserRole {
  PATIENT = 'PATIENT',
  RECEPTIONIST = 'RECEPTIONIST',
  DOCTOR = 'DOCTOR',
  LAB_TECH = 'LAB_TECH',
  PATHOLOGIST = 'PATHOLOGIST',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum AppointmentStatus {
  BOOKED = 'BOOKED',
  CHECKED_IN = 'CHECKED_IN',
  IN_CONSULTATION = 'IN_CONSULTATION',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
  DISRUPTED = 'DISRUPTED',
}

export enum QueueStatus {
  WAITING = 'WAITING',
  CALLED = 'CALLED',
  IN_CONSULTATION = 'IN_CONSULTATION',
  COMPLETED = 'COMPLETED',
  SKIPPED = 'SKIPPED',
  NO_SHOW = 'NO_SHOW',
}

export enum DiagnosticStatus {
  ORDERED = 'ORDERED',
  SAMPLE_COLLECTED = 'SAMPLE_COLLECTED',
  IN_TESTING = 'IN_TESTING',
  RESULT_ENTERED = 'RESULT_ENTERED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED_PUBLISHED = 'APPROVED_PUBLISHED',
  REJECTED_RETEST = 'REJECTED_RETEST',
  CANCELLED = 'CANCELLED',
}

export enum ResultFlag {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum InvoiceStatus {
  UNPAID = 'UNPAID',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
  VOID = 'VOID',
}

export enum PaymentTransactionType {
  PAYMENT = 'PAYMENT',
  REFUND = 'REFUND',
}

export enum PaymentMethod {
  CASH = 'CASH',
  CARD = 'CARD',
  MOBILE_BANKING = 'MOBILE_BANKING',
  BANK_TRANSFER = 'BANK_TRANSFER',
  INSURANCE = 'INSURANCE',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  SMS = 'SMS',
  EMAIL = 'EMAIL',
}

export enum NotificationStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

/**
 * Allowed diagnostic state transitions enforced by both server domain logic and UI controls.
 */
export const DIAGNOSTIC_ALLOWED_TRANSITIONS: Record<DiagnosticStatus, DiagnosticStatus[]> = {
  [DiagnosticStatus.ORDERED]: [DiagnosticStatus.SAMPLE_COLLECTED, DiagnosticStatus.CANCELLED],
  [DiagnosticStatus.SAMPLE_COLLECTED]: [DiagnosticStatus.IN_TESTING, DiagnosticStatus.CANCELLED],
  [DiagnosticStatus.IN_TESTING]: [DiagnosticStatus.RESULT_ENTERED],
  [DiagnosticStatus.RESULT_ENTERED]: [DiagnosticStatus.UNDER_REVIEW, DiagnosticStatus.IN_TESTING],
  [DiagnosticStatus.UNDER_REVIEW]: [
    DiagnosticStatus.APPROVED_PUBLISHED,
    DiagnosticStatus.REJECTED_RETEST,
  ],
  [DiagnosticStatus.REJECTED_RETEST]: [DiagnosticStatus.IN_TESTING, DiagnosticStatus.RESULT_ENTERED],
  [DiagnosticStatus.APPROVED_PUBLISHED]: [],
  [DiagnosticStatus.CANCELLED]: [],
};

export function canTransitionDiagnosticStatus(
  from: DiagnosticStatus,
  to: DiagnosticStatus,
): boolean {
  return DIAGNOSTIC_ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export const SOCKET_EVENTS = {
  QUEUE_UPDATED: 'queue.updated',
  DISRUPTION_CREATED: 'schedule.disrupted',
  NOTIFICATION_CREATED: 'notification.created',
  DIAGNOSTIC_UPDATED: 'diagnostic.updated',
} as const;

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: unknown;
  correlationId?: string;
  timestamp: string;
  path?: string;
}
