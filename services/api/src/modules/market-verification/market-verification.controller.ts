import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { AdminPrincipal } from '../admin-auth/admin-principal';
import { MarketVerificationService } from './market-verification.service';

type AdminRequest = { admin?: AdminPrincipal };

@Controller('market-verification')
@UseGuards(AdminAuthGuard)
export class MarketVerificationController {
  constructor(private readonly service: MarketVerificationService) {}

  @Get('records')
  records(
    @Query('status') statusInput = 'pending',
    @Query('limit') limitInput = '25',
    @Query('offset') offsetInput = '0',
  ) {
    const status = statusInput || 'pending';
    if (!['pending', 'verified', 'rejected', 'all'].includes(status)) {
      throw new BadRequestException('status must be pending, verified, rejected, or all.');
    }

    const limit = Number(limitInput);
    const offset = Number(offsetInput);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException('limit must be between 1 and 100.');
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw new BadRequestException('offset must be a non-negative integer.');
    }

    return this.service.listRecords(status, limit, offset);
  }

  @Get('records/:id/audit')
  audit(@Param('id') id: string) {
    this.validateId(id);
    return this.service.audit(id);
  }

  @Post('records/:id/approve')
  approve(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AdminRequest,
  ) {
    this.validateId(id);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A JSON object is required.');
    }

    const input = body as Record<string, unknown>;
    if (input.evidenceReviewed !== true) {
      throw new BadRequestException('Source evidence review confirmation is required.');
    }
    if (
      input.note !== undefined &&
      (typeof input.note !== 'string' || input.note.length > 1000)
    ) {
      throw new BadRequestException('Review note must be 1000 characters or fewer.');
    }

    return this.service.approve(
      id,
      request.admin!.email,
      true,
      typeof input.note === 'string' && input.note.trim()
        ? input.note.trim()
        : null,
    );
  }

  @Post('records/:id/reject')
  reject(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AdminRequest,
  ) {
    this.validateId(id);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A JSON object is required.');
    }

    const reason = (body as Record<string, unknown>).reason;
    if (typeof reason !== 'string') {
      throw new BadRequestException('A rejection reason is required.');
    }

    return this.service.reject(id, request.admin!.email, reason);
  }

  private validateId(id: string): void {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('A valid market-price UUID is required.');
    }
  }
}
