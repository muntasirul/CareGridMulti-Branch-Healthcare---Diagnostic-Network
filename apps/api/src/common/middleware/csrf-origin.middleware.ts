import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { RequestWithContext } from './correlation-id.middleware';
import { getAllowedOrigins } from '../utils/security.util';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class CsrfOriginMiddleware implements NestMiddleware {
  use(req: RequestWithContext, res: Response, next: NextFunction) {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      return next();
    }

    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;

    // Non-browser API/CLI callers with neither Origin nor Referer continue through Bearer/JWT auth
    if (originHeader === undefined && refererHeader === undefined) {
      return next();
    }

    const allowed = new Set<string>(getAllowedOrigins());
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (typeof host === 'string' && host.trim()) {
      const cleanHost = host.split(',')[0].trim();
      allowed.add(`https://${cleanHost}`);
      allowed.add(`http://${cleanHost}`);
    }

    // Reject sandboxed/opaque null origins immediately (classic CSRF bypass vector)
    if (originHeader === 'null') {
      return this.reject(req, res);
    }

    if (typeof originHeader === 'string' && originHeader.trim()) {
      const normalizedOrigin = originHeader.trim().replace(/\/+$/, '');
      if (!allowed.has(normalizedOrigin)) {
        return this.reject(req, res);
      }
      return next();
    }

    if (typeof refererHeader === 'string' && refererHeader.trim()) {
      try {
        const refOrigin = new URL(refererHeader).origin.replace(/\/+$/, '');
        if (!allowed.has(refOrigin)) {
          return this.reject(req, res);
        }
      } catch {
        return this.reject(req, res);
      }
    }

    return next();
  }

  private reject(req: RequestWithContext, res: Response) {
    return res.status(403).json({
      statusCode: 403,
      errorCode: 'CSRF_ORIGIN_MISMATCH',
      message: 'Cross-site request origin is not permitted.',
      correlationId: req.correlationId || 'unknown',
      timestamp: new Date().toISOString(),
      path: req.originalUrl || req.url,
    });
  }
}
