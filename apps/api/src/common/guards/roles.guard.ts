import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/auth.decorators';
import { RequestWithContext } from '../middleware/correlation-id.middleware';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException({
        errorCode: 'UNAUTHORIZED_ROLE',
        message: 'Authentication required for this resource.',
      });
    }

    if (!requiredRoles.includes(user.role as UserRole)) {
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_ROLE_PERMISSIONS',
        message: `Role "${user.role}" is not authorized to perform this action.`,
      });
    }
    return true;
  }
}
