import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { RequestWithContext } from '../middleware/correlation-id.middleware';
import { resolveRuntimeDatabaseUrl } from '../../prisma/prisma.service';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithContext>();
    const correlationId = request?.correlationId || 'unknown';
    const path = request?.url || '';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred. Please try again.';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        errorCode = HttpStatus[statusCode] || 'HTTP_ERROR';
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        errorCode =
          typeof obj.errorCode === 'string'
            ? obj.errorCode
            : typeof obj.error === 'string'
              ? obj.error.toUpperCase().replace(/\s+/g, '_')
              : HttpStatus[statusCode] || 'HTTP_ERROR';
        if (Array.isArray(obj.message)) {
          message = 'Validation failed on one or more fields.';
          details = obj.message;
          errorCode = 'VALIDATION_ERROR';
        } else if (typeof obj.message === 'string') {
          message = obj.message;
          const { message: _m, error: _e, statusCode: _s, errorCode: _ec, ...rest } = obj;
          if (Object.keys(rest).length > 0) {
            details = rest;
          }
        }
      }
    } else if (exception instanceof Prisma.PrismaClientInitializationError) {
      statusCode = HttpStatus.SERVICE_UNAVAILABLE;
      errorCode = 'DATABASE_NOT_CONFIGURED';
      message = !resolveRuntimeDatabaseUrl()
        ? 'PostgreSQL database is not connected yet on this deployment. Connect PostgreSQL (Supabase/Neon/Prisma) in Vercel Storage and redeploy caregrid-api.'
        : 'Unable to connect to the PostgreSQL database. Please verify database availability and retry.';
      this.logger.error(`[${correlationId}] Prisma init error: ${exception.message}`);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        errorCode = 'UNIQUE_CONSTRAINT_VIOLATION';
        const target = (exception.meta?.target as string[] | string | undefined) || '';
        const targetStr = Array.isArray(target) ? target.join(', ') : String(target);
        if (targetStr.includes('slot') || targetStr.includes('uniq_active_doctor_slot')) {
          errorCode = 'SLOT_ALREADY_BOOKED';
          message = 'This appointment slot was just booked by another patient.';
        } else if (targetStr.includes('phone')) {
          errorCode = 'DUPLICATE_PHONE';
          message = 'A patient record with this phone number already exists across CareGrid branches.';
        } else if (targetStr.includes('email')) {
          errorCode = 'DUPLICATE_EMAIL';
          message = 'An account with this email address already exists.';
        } else {
          message = 'A conflicting record already exists.';
        }
      } else if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        errorCode = 'RECORD_NOT_FOUND';
        message = 'The requested record could not be found.';
      } else if (exception.code === 'P2034') {
        statusCode = HttpStatus.CONFLICT;
        errorCode = 'TRANSACTION_CONFLICT';
        message = 'Concurrent update conflict detected. Please retry your request.';
      } else {
        this.logger.error(
          `[${correlationId}] Prisma error ${exception.code}: ${exception.message}`,
        );
      }
    } else {
      const errMsg = exception instanceof Error ? exception.message : String(exception);
      this.logger.error(
        `[${correlationId}] Unhandled error on ${request?.method} ${path}: ${errMsg}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(statusCode).json({
      statusCode,
      errorCode,
      message,
      ...(details !== undefined ? { details } : {}),
      correlationId,
      timestamp: new Date().toISOString(),
      path,
    });
  }
}
