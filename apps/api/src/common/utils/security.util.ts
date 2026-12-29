import { ConfigService } from '@nestjs/config';

const DEV_FALLBACK_ACCESS_SECRET = 'caregrid-dev-access-secret-fallback';

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function getAllowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN || (isProductionRuntime() ? '' : 'http://localhost:3000');
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function assertProductionSecrets(): void {
  if (!isProductionRuntime()) return;

  const accessSecret = process.env.JWT_ACCESS_SECRET || '';
  const refreshSecret = process.env.JWT_REFRESH_SECRET || '';

  if (accessSecret.length < 32 || accessSecret === DEV_FALLBACK_ACCESS_SECRET) {
    throw new Error(
      'SECURITY MISCONFIGURATION: JWT_ACCESS_SECRET must be configured with at least 32 characters in production.',
    );
  }
  if (refreshSecret.length < 32) {
    throw new Error(
      'SECURITY MISCONFIGURATION: JWT_REFRESH_SECRET must be configured with at least 32 characters in production.',
    );
  }
}

export function getJwtAccessSecret(configService?: ConfigService): string {
  const secret = configService
    ? configService.get<string>('JWT_ACCESS_SECRET')
    : process.env.JWT_ACCESS_SECRET;

  if (secret && secret.length > 0) {
    return secret;
  }

  if (isProductionRuntime()) {
    throw new Error('JWT_ACCESS_SECRET is required in production.');
  }

  return DEV_FALLBACK_ACCESS_SECRET;
}
