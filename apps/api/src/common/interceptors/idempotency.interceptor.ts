import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { Observable, of } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RequestWithContext } from '../middleware/correlation-id.middleware';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const res = context.switchToHttp().getResponse<Response>();

    const rawKey = req.header('idempotency-key');
    if (!rawKey || !['POST', 'PATCH', 'PUT'].includes(req.method)) {
      return next.handle();
    }

    const key = rawKey.trim();
    if (key.length < 4 || key.length > 128) {
      return next.handle();
    }

    const actorId = req.user?.id ?? null;
    const scopedKey = `${actorId ?? 'anon'}:${req.method}:${req.path}:${key}`;
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ body: req.body ?? {}, query: req.query ?? {} }))
      .digest('hex');

    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { key: scopedKey },
    });

    if (existing && existing.expiresAt > new Date()) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException({
          errorCode: 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH',
          message:
            'This Idempotency-Key was already used with a different request payload.',
        });
      }
      res.setHeader('X-Idempotent-Replayed', 'true');
      res.status(existing.statusCode);
      return of(existing.responseBody);
    }

    return next.handle().pipe(
      mergeMap(async (responseBody) => {
        const statusCode = res.statusCode || 200;
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        try {
          await this.prisma.idempotencyKey.upsert({
            where: { key: scopedKey },
            create: {
              key: scopedKey,
              actorId,
              method: req.method,
              path: req.path,
              requestHash,
              statusCode,
              responseBody: JSON.parse(
                JSON.stringify(responseBody ?? {}),
              ) as Prisma.InputJsonValue,
              expiresAt,
            },
            update: {
              requestHash,
              statusCode,
              responseBody: JSON.parse(
                JSON.stringify(responseBody ?? {}),
              ) as Prisma.InputJsonValue,
              expiresAt,
            },
          });
        } catch {
          // Non-fatal if concurrent replay already persisted key
        }
        return responseBody;
      }),
    );
  }
}
