import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AdminTokenService } from './admin-token.service';
import { AdminPrincipal } from './admin-principal';

type AuthenticatedRequest = {
  headers: { authorization?: string };
  admin?: AdminPrincipal;
};

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly tokens: AdminTokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Administrator login required.');
    }

    const token = authorization.slice(7).trim();
    const principal = token ? this.tokens.verify(token) : null;

    if (!principal) {
      throw new UnauthorizedException('Administrator session is invalid or expired.');
    }

    request.admin = principal;
    return true;
  }
}
