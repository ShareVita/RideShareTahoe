/** Reasons a member can pick when reporting someone. The report form and the alert email share them. */
export const REPORT_REASONS = {
  harassment: 'Harassment or Bullying',
  safety: 'Safety Concern / Dangerous Behavior',
  spam: 'Spam or Scam',
  inappropriate: 'Inappropriate Content',
  other: 'Other',
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

export const REPORT_DETAILS_MAX_LENGTH = 2000;
