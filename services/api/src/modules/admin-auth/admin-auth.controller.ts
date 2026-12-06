import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminPrincipal } from './admin-principal';

@Controller('admin-auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  login(
    @Body() body: unknown,
    @Req() request: { ip?: string },
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A JSON object is required.');
    }

    const input = body as Record<string, unknown>;
    if (
      typeof input.email !== 'string' ||
      input.email.length < 3 ||
      input.email.length > 254 ||
      typeof input.password !== 'string' ||
      input.password.length < 1 ||
      input.password.length > 256
    ) {
      throw new BadRequestException('Valid email and password are required.');
    }

    return this.auth.login(
      input.email,
      input.password,
      request.ip || 'unknown-client',
    );
  }

  @Get('session')
  @UseGuards(AdminAuthGuard)
  session(@Req() request: { admin?: AdminPrincipal }) {
    return {
      success: true,
      email: request.admin?.email,
      role: request.admin?.role,
      expiresAt: request.admin?.expiresAt,
    };
  }
}
