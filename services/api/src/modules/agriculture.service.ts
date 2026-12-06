import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Farmer } from './entities/farmer.entity';
import { Crop } from './entities/crop.entity';
import { Mandi } from './entities/mandi.entity';
import { Commodity } from './entities/commodity.entity';
import { MarketPrice } from './entities/market-price.entity';

@Injectable()
export class AgricultureService {
  constructor(
    @InjectRepository(Farmer) private readonly farmers: Repository<Farmer>,
    @InjectRepository(Crop) private readonly crops: Repository<Crop>,
    @InjectRepository(Mandi) private readonly mandis: Repository<Mandi>,
    @InjectRepository(Commodity) private readonly commodities: Repository<Commodity>,
    @InjectRepository(MarketPrice) private readonly prices: Repository<MarketPrice>,
  ) {}

  private clean(body: Record<string, unknown>, fields: string[]) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('A JSON object is required');
    }
    return Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
  }

  private async list(repo: Repository<any>, page = '1', limit = '20', orderBy = 'createdAt') {
    const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const [data, total] = await repo.findAndCount({
      skip: (currentPage - 1) * pageSize,
      take: pageSize,
      order: { [orderBy]: 'DESC' },
    });
    return {
      data,
      pagination: {
        page: currentPage,
        limit: pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async get(repo: Repository<any>, id: string) {
    const record = await repo.findOne({ where: { id } });
    if (!record) throw new NotFoundException('Record not found');
    return record;
  }

  private async create(repo: Repository<any>, body: Record<string, unknown>, fields: string[], required: string[]) {
    const data = this.clean(body, fields);
    for (const field of required) {
      if (data[field] === undefined || data[field] === null || data[field] === '') {
        throw new BadRequestException(`${field} is required`);
      }
    }
    return repo.save(repo.create(data));
  }

  private async update(repo: Repository<any>, id: string, body: Record<string, unknown>, fields: string[]) {
    const record = await this.get(repo, id);
    const data = this.clean(body, fields);
    if (Object.keys(data).length === 0) throw new BadRequestException('At least one editable field is required');
    repo.merge(record, data);
    return repo.save(record);
  }

  private async remove(repo: Repository<any>, id: string) {
    const record = await this.get(repo, id);
    await repo.remove(record);
    return { message: 'Record deleted', id };
  }

  listFarmers(page?: string, limit?: string) { return this.list(this.farmers, page, limit); }
  getFarmer(id: string) { return this.get(this.farmers, id); }
  createFarmer(body: Record<string, unknown>) {
    return this.create(this.farmers, body, ['fullName', 'phone', 'preferredLanguage', 'state', 'district', 'village', 'latitude', 'longitude', 'farmSizeAcres'], ['fullName']);
  }
  updateFarmer(id: string, body: Record<string, unknown>) {
    return this.update(this.farmers, id, body, ['fullName', 'phone', 'preferredLanguage', 'state', 'district', 'village', 'latitude', 'longitude', 'farmSizeAcres']);
  }
  deleteFarmer(id: string) { return this.remove(this.farmers, id); }

  listCrops(page?: string, limit?: string) { return this.list(this.crops, page, limit); }
  getCrop(id: string) { return this.get(this.crops, id); }
  createCrop(body: Record<string, unknown>) {
    return this.create(this.crops, body, ['name', 'localName', 'scientificName', 'category', 'variety', 'growingSeason', 'description', 'isActive'], ['name']);
  }
  updateCrop(id: string, body: Record<string, unknown>) {
    return this.update(this.crops, id, body, ['name', 'localName', 'scientificName', 'category', 'variety', 'growingSeason', 'description', 'isActive']);
  }
  deleteCrop(id: string) { return this.remove(this.crops, id); }

  listMandis(page?: string, limit?: string) { return this.list(this.mandis, page, limit); }
  getMandi(id: string) { return this.get(this.mandis, id); }
  createMandi(body: Record<string, unknown>) {
    return this.create(this.mandis, body, ['name', 'marketCode', 'state', 'district', 'address', 'latitude', 'longitude', 'pincode', 'isActive'], ['name', 'state', 'district']);
  }
  updateMandi(id: string, body: Record<string, unknown>) {
    return this.update(this.mandis, id, body, ['name', 'marketCode', 'state', 'district', 'address', 'latitude', 'longitude', 'pincode', 'isActive']);
  }
  deleteMandi(id: string) { return this.remove(this.mandis, id); }

  listCommodities(page?: string, limit?: string) { return this.list(this.commodities, page, limit); }
  getCommodity(id: string) { return this.get(this.commodities, id); }
  createCommodity(body: Record<string, unknown>) {
    return this.create(this.commodities, body, ['cropId', 'name', 'variety', 'grade', 'standardUnit', 'isActive'], ['name']);
  }
  updateCommodity(id: string, body: Record<string, unknown>) {
    return this.update(this.commodities, id, body, ['cropId', 'name', 'variety', 'grade', 'standardUnit', 'isActive']);
  }
  deleteCommodity(id: string) { return this.remove(this.commodities, id); }

  listPrices(page?: string, limit?: string) { return this.list(this.prices, page, limit, 'priceDate'); }
  getPrice(id: string) { return this.get(this.prices, id); }
  createPrice(body: Record<string, unknown>) {
    return this.create(this.prices, body, ['mandiId', 'commodityId', 'priceDate', 'minPrice', 'maxPrice', 'modalPrice', 'priceUnit', 'arrivalsQuantity', 'arrivalsUnit', 'sourceName', 'sourceRecordId', 'sourceUrl', 'verificationStatus', 'verifiedAt', 'observedAt'], ['mandiId', 'commodityId', 'priceDate', 'modalPrice', 'sourceName']);
  }
  updatePrice(id: string, body: Record<string, unknown>) {
    return this.update(this.prices, id, body, ['mandiId', 'commodityId', 'priceDate', 'minPrice', 'maxPrice', 'modalPrice', 'priceUnit', 'arrivalsQuantity', 'arrivalsUnit', 'sourceName', 'sourceRecordId', 'sourceUrl', 'verificationStatus', 'verifiedAt', 'observedAt']);
  }
  deletePrice(id: string) { return this.remove(this.prices, id); }
}
