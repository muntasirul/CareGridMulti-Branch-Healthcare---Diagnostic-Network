export function formatCurrency(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return `BDT ${num.toLocaleString('en-GB', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateOnly(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function getDefaultRouteForRole(role: string): string {
  switch (role) {
    case 'PATIENT':
      return '/patient';
    case 'RECEPTIONIST':
      return '/reception';
    case 'DOCTOR':
      return '/doctor';
    case 'LAB_TECH':
    case 'PATHOLOGIST':
      return '/lab';
    case 'SUPER_ADMIN':
      return '/admin';
    default:
      return '/patient';
  }
}

export function formatRoleLabel(role: string): string {
  const map: Record<string, string> = {
    PATIENT: 'Patient',
    RECEPTIONIST: 'Reception & Front Desk',
    DOCTOR: 'Attending Physician',
    LAB_TECH: 'Medical Technologist',
    PATHOLOGIST: 'Consultant Pathologist',
    SUPER_ADMIN: 'Operations Director',
  };
  return map[role] || role;
}

export function formatTestTitle(name?: string | null, code?: string | null): string {
  const cleanName = (name || '').trim();
  const cleanCode = (code || '').trim();
  if (!cleanCode) return cleanName;
  if (cleanName.toLowerCase().includes(`(${cleanCode.toLowerCase()})`)) {
    return cleanName;
  }
  return `${cleanName} (${cleanCode})`;
}
