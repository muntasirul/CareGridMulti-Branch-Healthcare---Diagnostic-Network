import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/services/audit.service';
import { getJwtAccessSecret } from '../../common/utils/security.util';
import { LoginDto, RegisterPatientDto } from './dto/auth.dto';

// Valid bcrypt hash used for constant-time comparison when an email does not exist (defends against timing enumeration)
const DUMMY_PASSWORD_HASH =
  '$2a$10$CwTycUXWue0Thq9StjUM0uJ8M/Y0R2b4u4J/8fY7lX8V8mY2b0rG6';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

interface LoginFailureState {
  count: number;
  firstFailedAt: number;
  lockedUntil: number;
}

@Injectable()
export class AuthService {
  private readonly failedLoginMap = new Map<string, LoginFailureState>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  private checkAccountLockout(normalizedEmail: string) {
    const state = this.failedLoginMap.get(normalizedEmail);
    if (!state) return;

    const now = Date.now();
    if (state.lockedUntil > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((state.lockedUntil - now) / 1000));
      throw new HttpException(
        {
          errorCode: 'ACCOUNT_TEMPORARILY_LOCKED',
          message: `Too many unsuccessful login attempts. Please wait ${Math.ceil(retryAfterSeconds / 60)} minute(s) before trying again.`,
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (now - state.firstFailedAt > LOGIN_LOCKOUT_MS) {
      this.failedLoginMap.delete(normalizedEmail);
    }
  }

  private async recordFailedLogin(
    normalizedEmail: string,
    user: { id: string; fullName: string; role: UserRole; branchId: string | null } | null,
    ipAddress?: string,
    correlationId?: string,
  ) {
    const now = Date.now();
    const existing = this.failedLoginMap.get(normalizedEmail);
    const next: LoginFailureState =
      !existing || now - existing.firstFailedAt > LOGIN_LOCKOUT_MS
        ? { count: 1, firstFailedAt: now, lockedUntil: 0 }
        : { ...existing, count: existing.count + 1 };

    if (next.count >= MAX_FAILED_LOGIN_ATTEMPTS) {
      next.lockedUntil = now + LOGIN_LOCKOUT_MS;
      if (user) {
        await this.auditService.record(this.prisma, {
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          branchId: user.branchId,
          entityType: 'UserSession',
          entityId: user.id,
          action: 'AUTH_BRUTE_FORCE_LOCKED',
          reason: `Account locked for 15 minutes after ${next.count} consecutive failed password attempts.`,
          ipAddress,
          correlationId,
        });
      }
    }

    // Prevent unbounded memory growth from random credential-stuffing emails
    if (this.failedLoginMap.size > 5000) {
      const oldestKey = this.failedLoginMap.keys().next().value;
      if (oldestKey) this.failedLoginMap.delete(oldestKey);
    }
    this.failedLoginMap.set(normalizedEmail, next);
  }

  private clearFailedLogin(normalizedEmail: string) {
    this.failedLoginMap.delete(normalizedEmail);
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private getRefreshTtlMs(): number {
    const days = Number(this.configService.get<string>('JWT_REFRESH_TTL_DAYS') || 7);
    return days * 24 * 60 * 60 * 1000;
  }

  private signAccessToken(user: { id: string; email: string; role: string }): string {
    return this.jwtService.sign(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: getJwtAccessSecret(this.configService),
        expiresIn: this.configService.get<string>('JWT_ACCESS_TTL') || '15m',
      },
    );
  }

  private async issueSession(
    userId: string,
    ipAddress?: string,
    userAgent?: string,
    familyId?: string,
  ) {
    const rawRefresh = randomBytes(48).toString('hex');
    const tokenHash = this.hashToken(rawRefresh);
    const expiresAt = new Date(Date.now() + this.getRefreshTtlMs());

    const tokenRow = await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        familyId: familyId || randomUUID(),
        expiresAt,
        ipAddress: ipAddress || null,
        userAgent: userAgent ? userAgent.slice(0, 250) : null,
      },
    });

    return { rawRefresh, tokenRow };
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string, correlationId?: string) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    this.checkAccountLockout(normalizedEmail);

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        branch: true,
        doctorProfile: true,
        patientProfile: true,
      },
    });

    if (!user || !user.isActive) {
      // Constant-time dummy bcrypt check prevents email-existence timing attacks
      await bcrypt.compare(dto.password, DUMMY_PASSWORD_HASH);
      await this.recordFailedLogin(normalizedEmail, null, ipAddress, correlationId);
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      await this.recordFailedLogin(normalizedEmail, user, ipAddress, correlationId);
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    this.clearFailedLogin(normalizedEmail);

    const accessToken = this.signAccessToken(user);
    const { rawRefresh } = await this.issueSession(user.id, ipAddress, userAgent);

    await this.auditService.record(this.prisma, {
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      branchId: user.branchId,
      entityType: 'UserSession',
      entityId: user.id,
      action: 'AUTH_LOGIN',
      ipAddress,
      correlationId,
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      user: this.sanitizeUser(user),
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    ipAddress?: string,
    userAgent?: string,
    correlationId?: string,
  ) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        errorCode: 'MISSING_REFRESH_TOKEN',
        message: 'Refresh token cookie is missing.',
      });
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            branch: true,
            doctorProfile: true,
            patientProfile: true,
          },
        },
      },
    });

    if (!existing) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'Session is invalid or expired. Please sign in again.',
      });
    }

    // Reuse detection: if an already-revoked token is replayed, revoke entire token family
    if (existing.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.record(this.prisma, {
        actorId: existing.user.id,
        actorName: existing.user.fullName,
        actorRole: existing.user.role,
        branchId: existing.user.branchId,
        entityType: 'UserSession',
        entityId: existing.familyId,
        action: 'AUTH_REFRESH_REUSE_REVOKED_FAMILY',
        reason: 'Detected replay of rotated refresh token; revoked entire session family.',
        ipAddress,
        correlationId,
      });
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_REUSE_DETECTED',
        message: 'Security alert: session token replay detected. Please sign in again.',
      });
    }

    if (existing.expiresAt <= new Date() || !existing.user.isActive) {
      await this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        errorCode: 'EXPIRED_REFRESH_TOKEN',
        message: 'Session has expired. Please sign in again.',
      });
    }

    const newRawRefresh = randomBytes(48).toString('hex');
    const newHash = this.hashToken(newRawRefresh);
    const newExpires = new Date(Date.now() + this.getRefreshTtlMs());

    await this.prisma.$transaction(async (tx) => {
      const nextToken = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newHash,
          familyId: existing.familyId,
          expiresAt: newExpires,
          ipAddress: ipAddress || null,
          userAgent: userAgent ? userAgent.slice(0, 250) : null,
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), replacedById: nextToken.id },
      });
    });

    const accessToken = this.signAccessToken(existing.user);
    return {
      accessToken,
      refreshToken: newRawRefresh,
      user: this.sanitizeUser(existing.user),
    };
  }

  async logout(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) return { ok: true };
    const tokenHash = this.hashToken(rawRefreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async registerPatient(
    dto: RegisterPatientDto,
    ipAddress?: string,
    userAgent?: string,
    correlationId?: string,
  ) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone.trim();

    const existingEmail = await this.prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictException({
        errorCode: 'DUPLICATE_EMAIL',
        message: 'An account with this email already exists.',
      });
    }

    const existingPhone = await this.prisma.patient.findUnique({ where: { phone } });
    if (existingPhone && existingPhone.userId) {
      throw new ConflictException({
        errorCode: 'DUPLICATE_PHONE',
        message: 'A patient portal account already exists for this phone number.',
      });
    }

    let branchId = dto.registeredBranchId;
    if (!branchId) {
      const defaultBranch = await this.prisma.branch.findFirst({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      });
      if (!defaultBranch) {
        throw new BadRequestException('No active clinic branch found.');
      }
      branchId = defaultBranch.id;
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: dto.fullName.trim(),
          phone,
          role: UserRole.PATIENT,
          branchId: null,
        },
      });

      if (existingPhone && !existingPhone.userId) {
        // Link existing walk-in patient record across branches to their new portal login
        await tx.patient.update({
          where: { id: existingPhone.id },
          data: { userId: user.id, email },
        });
      } else {
        const mrnSuffix = String(Math.floor(100000 + Math.random() * 899999));
        const mrn = `MRN-${new Date().getFullYear()}-${mrnSuffix}`;
        await tx.patient.create({
          data: {
            mrn,
            userId: user.id,
            fullName: dto.fullName.trim(),
            dateOfBirth: new Date(dto.dateOfBirth),
            gender: dto.gender,
            bloodGroup: dto.bloodGroup || null,
            phone,
            email,
            address: dto.address || null,
            registeredBranchId: branchId!,
          },
        });
      }

      await this.auditService.record(tx, {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        branchId,
        entityType: 'Patient',
        entityId: user.id,
        action: 'PATIENT_SELF_REGISTERED',
        afterJson: { email, phone, linkedExistingWalkIn: Boolean(existingPhone) },
        ipAddress,
        correlationId,
      });

      return tx.user.findUniqueOrThrow({
        where: { id: user.id },
        include: { branch: true, doctorProfile: true, patientProfile: true },
      });
    });

    const accessToken = this.signAccessToken(createdUser);
    const { rawRefresh } = await this.issueSession(createdUser.id, ipAddress, userAgent);

    return {
      accessToken,
      refreshToken: rawRefresh,
      user: this.sanitizeUser(createdUser),
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        branch: true,
        doctorProfile: true,
        patientProfile: {
          include: { registeredBranch: true },
        },
      },
    });
    return this.sanitizeUser(user);
  }

  private sanitizeUser(user: any) {
    const { passwordHash: _pw, ...safe } = user;
    return safe;
  }
}
