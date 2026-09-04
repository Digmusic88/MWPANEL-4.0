import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    // Check if the route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest();

    if (isPublic) {
      // For public routes, still try to extract user if token is present
      // but don't require authentication
      const authHeader = request.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        // Try to validate token and extract user, but don't fail if invalid
        return new Promise((resolve) => {
          const parentActivate = super.canActivate(context);
          if (parentActivate instanceof Promise) {
            parentActivate
              .then(() => {
                resolve(true);
              })
              .catch(() => {
                resolve(true); // Still allow access, just without user
              });
          } else if (parentActivate instanceof Observable) {
            parentActivate.subscribe({
              next: () => {
                resolve(true);
              },
              error: () => {
                resolve(true);
              }
            });
          } else {
            resolve(true);
          }
        });
      }
      return true;
    }

    return super.canActivate(context);
  }
}
