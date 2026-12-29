import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

export interface RequestWithContext extends Request {
  correlationId?: string;
  user?: AuthenticatedUser;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  branchId: string | null;
  doctorProfileId?: string | null;
  patientId?: string | null;
}

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: RequestWithContext, res: Response, next: NextFunction) {
    const incoming = req.header('x-correlation-id');
    const correlationId =
      incoming && incoming.trim().length > 0 && incoming.length <= 128
        ? incoming.trim()
        : randomUUID();
    req.correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);
    next();
  }
}
