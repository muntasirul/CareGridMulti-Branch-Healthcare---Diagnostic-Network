import {
  canTransitionDiagnosticStatus,
  DiagnosticStatus,
} from '@caregrid/shared';

describe('Diagnostic State Machine Rules (Unit)', () => {
  it('permits valid clinical workflow transitions', () => {
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.ORDERED,
        DiagnosticStatus.SAMPLE_COLLECTED,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.SAMPLE_COLLECTED,
        DiagnosticStatus.IN_TESTING,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.IN_TESTING,
        DiagnosticStatus.RESULT_ENTERED,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.RESULT_ENTERED,
        DiagnosticStatus.UNDER_REVIEW,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.UNDER_REVIEW,
        DiagnosticStatus.APPROVED_PUBLISHED,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.UNDER_REVIEW,
        DiagnosticStatus.REJECTED_RETEST,
      ),
    ).toBe(true);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.REJECTED_RETEST,
        DiagnosticStatus.IN_TESTING,
      ),
    ).toBe(true);
  });

  it('rejects illegal state skips and post-publication mutations', () => {
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.ORDERED,
        DiagnosticStatus.APPROVED_PUBLISHED,
      ),
    ).toBe(false);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.IN_TESTING,
        DiagnosticStatus.APPROVED_PUBLISHED,
      ),
    ).toBe(false);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.APPROVED_PUBLISHED,
        DiagnosticStatus.IN_TESTING,
      ),
    ).toBe(false);
    expect(
      canTransitionDiagnosticStatus(
        DiagnosticStatus.CANCELLED,
        DiagnosticStatus.SAMPLE_COLLECTED,
      ),
    ).toBe(false);
  });
});
