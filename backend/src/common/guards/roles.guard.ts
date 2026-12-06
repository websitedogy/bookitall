import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../enums/user-role.enum';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthUser } from '../decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { DataSource } from 'typeorm';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();

    if (requiredRoles?.length && (!user || !requiredRoles.includes(user.role as UserRole))) {
      throw new ForbiddenException('You do not have access to this resource');
    }

    if (!requiredRoles?.length && !requiredPermissions?.length) {
      return true;
    }

    if (!user) {
      throw new ForbiddenException('You do not have access to this resource');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    if (requiredPermissions?.length) {
      if (user.role !== UserRole.SUB_EDITOR) {
        throw new ForbiddenException('Permission denied. Contact your administrator.');
      }

      const rows = await this.dataSource.query(
        'SELECT permissions FROM sub_editor_permissions WHERE user_id = $1 LIMIT 1',
        [user.id],
      );

      const permissions = rows[0]?.permissions ?? {};
      const allowed = requiredPermissions.every((key) => permissions[key] === true);

      if (!allowed) {
        throw new ForbiddenException('Permission denied. Contact your administrator.');
      }
    }

    return true;
  }
}
