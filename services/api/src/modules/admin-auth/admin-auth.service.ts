import {
  Injectable,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { AdminTokenService } from './admin-token.service';

type Attempt = {
  count: number;
  resetAt: number;
  blockedUntil?: number;
};

@Injectable()
export class AdminAuthService {
  private readonly attempts = new Map<string, Attempt>();

  constructor(private readonly tokens: AdminTokenService) {}

  private assertLoginConfigured(): { email: string; hash: string } {
    const email = process.env.ADMIN_EMAIL?.trim();
    const hash = process.env.ADMIN_PASSWORD_HASH?.trim();

    if (!email || !hash) {
      throw new ServiceUnavailableException(
        'Administrator credentials are not configured. Run scripts/setup_admin_credentials.py.',
      );
    }

    // Also verifies that the session secret is available before login.
    if (!process.env.KRUSHIK_ADMIN_SESSION_SECRET ||
        Buffer.byteLength(process.env.KRUSHIK_ADMIN_SESSION_SECRET, 'utf8') < 32) {
      throw new ServiceUnavailableException(
        'Administrator session secret is not configured.',
      );
    }

    return { email, hash };
  }

  private assertRateLimit(key: string): void {
    const now = Date.now();
    const entry = this.attempts.get(key);

    if (!entry) return;

    if (entry.blockedUntil && entry.blockedUntil > now) {
      throw new HttpException(
        'Too many failed login attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (entry.resetAt <= now || (entry.blockedUntil && entry.blockedUntil <= now)) {
      this.attempts.delete(key);
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const entry = this.attempts.get(key) ?? {
      count: 0,
      resetAt: now + 15 * 60 * 1000,
    };

    entry.count += 1;
    if (entry.count >= 5) {
      entry.blockedUntil = now + 15 * 60 * 1000;
    }
    this.attempts.set(key, entry);
  }

  private verifyPassword(password: string, encoded: string): boolean {
    try {
      const parts = encoded.split('$');
      if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

      const salt = Buffer.from(parts[1], 'base64url');
      const expected = Buffer.from(parts[2], 'base64url');
      if (salt.length < 16 || expected.length !== 64) return false;

      const actual = scryptSync(password, salt, expected.length);
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  login(
    emailInput: string,
    password: string,
    clientKey: string,
  ): { token: string; email: string; expiresIn: number } {
    const config = this.assertLoginConfigured();
    this.assertRateLimit(clientKey);

    const email = emailInput.trim().toLowerCase();
    const emailMatches = email === config.email.toLowerCase();
    const passwordMatches = this.verifyPassword(password, config.hash);

    if (!emailMatches || !passwordMatches) {
      this.recordFailure(clientKey);
      throw new UnauthorizedException('Invalid administrator credentials.');
    }

    this.attempts.delete(clientKey);
    const session = this.tokens.issue(config.email);
    return {
      token: session.token,
      email: config.email,
      expiresIn: session.expiresIn,
    };
  }
}
