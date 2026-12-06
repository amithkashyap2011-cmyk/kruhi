import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { AdminPrincipal } from './admin-principal';

const SESSION_SECONDS = 8 * 60 * 60;

@Injectable()
export class AdminTokenService {
  private getSecret(): string {
    const secret = process.env.KRUSHIK_ADMIN_SESSION_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new ServiceUnavailableException(
        'Administrator session secret is not configured. Run the administrator setup script.',
      );
    }
    return secret;
  }

  issue(email: string): { token: string; expiresIn: number } {
    const issuedAt = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(JSON.stringify({
      sub: email,
      role: 'admin',
      iat: issuedAt,
      exp: issuedAt + SESSION_SECONDS,
      jti: randomUUID(),
    })).toString('base64url');

    const signature = createHmac('sha256', this.getSecret())
      .update(payload)
      .digest('base64url');

    return {
      token: `${payload}.${signature}`,
      expiresIn: SESSION_SECONDS,
    };
  }

  verify(token: string): AdminPrincipal | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 2) return null;

      const [payload, suppliedSignature] = parts;
      const expectedSignature = createHmac('sha256', this.getSecret())
        .update(payload)
        .digest();

      const actualSignature = Buffer.from(suppliedSignature, 'base64url');
      if (
        actualSignature.length !== expectedSignature.length ||
        !timingSafeEqual(actualSignature, expectedSignature)
      ) return null;

      const value = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;

      const now = Math.floor(Date.now() / 1000);
      const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

      if (
        value.role !== 'admin' ||
        typeof value.sub !== 'string' ||
        value.sub.toLowerCase() !== configuredEmail ||
        typeof value.iat !== 'number' ||
        typeof value.exp !== 'number' ||
        typeof value.jti !== 'string' ||
        value.exp <= now ||
        value.iat > now + 60 ||
        value.exp - value.iat > SESSION_SECONDS
      ) return null;

      return {
        email: value.sub,
        role: 'admin',
        issuedAt: value.iat,
        expiresAt: value.exp,
        tokenId: value.jti,
      };
    } catch {
      return null;
    }
  }
}
