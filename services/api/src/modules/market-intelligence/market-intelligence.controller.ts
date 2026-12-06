import { Get, Query } from '@nestjs/common';
import {
  BadRequestException,
  Body,
  Controller,
  Post,
} from '@nestjs/common';
import { MarketIntelligenceService } from './market-intelligence.service';

@Controller('market-intelligence')
export class MarketIntelligenceController {
  constructor(private readonly service: MarketIntelligenceService) {}

  @Post('query')
  query(@Body() body: unknown) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException('A JSON object is required');
    }

    const input = body as Record<string, unknown>;

    if (
      typeof input.question !== 'string' ||
      input.question.trim().length < 3 ||
      input.question.trim().length > 500
    ) {
      throw new BadRequestException(
        'question must contain between 3 and 500 characters',
      );
    }

    if (
      input.includeAI !== undefined &&
      typeof input.includeAI !== 'boolean'
    ) {
      throw new BadRequestException('includeAI must be a boolean');
    }

    return this.service.query(
      input.question.trim(),
      input.includeAI === true,
    );
  }


  @Get('prices')
  prices(
    @Query('page') pageInput?: string,
    @Query('limit') limitInput?: string,
    @Query('market') market?: string,
    @Query('commodity') commodity?: string,
  ) {
    const page = pageInput === undefined ? 1 : Number(pageInput);
    const limit = limitInput === undefined ? 20 : Number(limitInput);

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException('page must be a positive integer');
    }

    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException('limit must be an integer between 1 and 100');
    }

    if (market !== undefined && (market.trim().length < 1 || market.length > 100)) {
      throw new BadRequestException('market must contain between 1 and 100 characters');
    }

    if (commodity !== undefined && (commodity.trim().length < 1 || commodity.length > 100)) {
      throw new BadRequestException('commodity must contain between 1 and 100 characters');
    }

    return this.service.verifiedPrices(
      page,
      limit,
      market?.trim() || null,
      commodity?.trim() || null,
    );
  }


  @Get('agmarknet/daily-history')
  agmarknetDailyHistory(
    @Query('market') marketInput?: string,
    @Query('commodity') commodityInput?: string,
    @Query('variety') varietyInput?: string,
    @Query('fromDate') fromDateInput?: string,
    @Query('toDate') toDateInput?: string,
  ) {
    const filters = [
      ['market', marketInput],
      ['commodity', commodityInput],
      ['variety', varietyInput],
    ] as const;

    for (const [name, value] of filters) {
      if (value !== undefined && (value.trim().length < 1 || value.length > 100)) {
        throw new BadRequestException(
          name + ' must contain between 1 and 100 characters',
        );
      }
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const validateDate = (name: string, value?: string) => {
      if (value === undefined) return null;
      if (!datePattern.test(value)) {
        throw new BadRequestException(name + ' must use YYYY-MM-DD format');
      }
      const parsed = new Date(value + 'T00:00:00Z');
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException(name + ' must be a valid calendar date');
      }
      return value;
    };

    const fromDate = validateDate('fromDate', fromDateInput);
    const toDate = validateDate('toDate', toDateInput);

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('fromDate must not be after toDate');
    }

    return this.service.agmarknetDailyHistory(
      marketInput?.trim() || null,
      commodityInput?.trim() || null,
      varietyInput?.trim() || null,
      fromDate,
      toDate,
    );
  }


  @Get('mamcos/daily-history')
  mamcosDailyHistory(
    @Query('branch') branchInput?: string,
    @Query('variety') varietyInput?: string,
    @Query('fromDate') fromDateInput?: string,
    @Query('toDate') toDateInput?: string,
  ) {
    for (const [name, value] of [
      ['branch', branchInput],
      ['variety', varietyInput],
    ] as const) {
      if (value !== undefined && (value.trim().length < 1 || value.length > 100)) {
        throw new BadRequestException(
          name + ' must contain between 1 and 100 characters',
        );
      }
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const validateDate = (name: string, value?: string) => {
      if (value === undefined) return null;
      if (!datePattern.test(value)) {
        throw new BadRequestException(name + ' must use YYYY-MM-DD format');
      }
      const parsed = new Date(value + 'T00:00:00Z');
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException(name + ' must be a valid calendar date');
      }
      return value;
    };

    const fromDate = validateDate('fromDate', fromDateInput);
    const toDate = validateDate('toDate', toDateInput);

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('fromDate must not be after toDate');
    }

    return this.service.mamcosDailyHistory(
      branchInput?.trim() || null,
      varietyInput?.trim() || null,
      fromDate,
      toDate,
    );
  }

  @Get('forecasts/monthly')
  monthlyForecasts() {
    return this.service.monthlyForecasts();
  }

  @Get('source-health')
  sourceHealth() {
    return this.service.sourceHealth();
  }

  @Get('locations')
  locations() {
    return this.service.locations();
  }

  @Get('trends')
  trends(
    @Query('market') market?: string,
    @Query('commodity') commodity?: string,
    @Query('days') daysInput?: string,
    @Query('period') periodInput?: string,
    @Query('state') stateInput?: string,
    @Query('district') districtInput?: string,
    @Query('pincode') pincodeInput?: string,
    @Query('fromDate') fromDateInput?: string,
    @Query('toDate') toDateInput?: string,
  ) {
    const days = daysInput === undefined ? 90 : Number(daysInput);
    const period = periodInput ?? 'day';

    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new BadRequestException('days must be an integer between 1 and 3650');
    }

    if (!['day', 'week', 'month'].includes(period)) {
      throw new BadRequestException('period must be day, week, or month');
    }

    for (const [name, value] of [
      ['market', market],
      ['commodity', commodity],
      ['state', stateInput],
      ['district', districtInput],
      ['pincode', pincodeInput],
    ] as const) {
      if (value !== undefined && (value.trim().length < 1 || value.length > 100)) {
        throw new BadRequestException(`${name} must contain between 1 and 100 characters`);
      }
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const validateDate = (name: string, value?: string) => {
      if (value === undefined) return null;
      if (!datePattern.test(value)) {
        throw new BadRequestException(`${name} must use YYYY-MM-DD format`);
      }
      const parsed = new Date(`${value}T00:00:00Z`);
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException(`${name} must be a valid calendar date`);
      }
      return value;
    };

    const fromDate = validateDate('fromDate', fromDateInput);
    const toDate = validateDate('toDate', toDateInput);

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('fromDate must not be after toDate');
    }

    return this.service.trends(
      market?.trim() || null,
      commodity?.trim() || null,
      days,
      period as 'day' | 'week' | 'month',
      stateInput?.trim() || null,
      districtInput?.trim() || null,
      pincodeInput?.trim() || null,
      fromDate,
      toDate,
    );
  }

}
