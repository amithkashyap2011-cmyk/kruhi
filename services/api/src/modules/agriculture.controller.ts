import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { AgricultureService } from './agriculture.service';

@Controller()
export class AgricultureController {
  constructor(private readonly service: AgricultureService) {}

  @Get('farmers')
  listFarmers(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.listFarmers(page, limit);
  }
  @Post('farmers')
  createFarmer(@Body() body: Record<string, unknown>) { return this.service.createFarmer(body); }
  @Get('farmers/:id')
  getFarmer(@Param('id') id: string) { return this.service.getFarmer(id); }
  @Patch('farmers/:id')
  updateFarmer(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.service.updateFarmer(id, body); }
  @Delete('farmers/:id')
  deleteFarmer(@Param('id') id: string) { return this.service.deleteFarmer(id); }

  @Get('crops')
  listCrops(@Query('page') page?: string, @Query('limit') limit?: string) { return this.service.listCrops(page, limit); }
  @Post('crops')
  createCrop(@Body() body: Record<string, unknown>) { return this.service.createCrop(body); }
  @Get('crops/:id')
  getCrop(@Param('id') id: string) { return this.service.getCrop(id); }
  @Patch('crops/:id')
  updateCrop(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.service.updateCrop(id, body); }
  @Delete('crops/:id')
  deleteCrop(@Param('id') id: string) { return this.service.deleteCrop(id); }

  @Get('mandis')
  listMandis(@Query('page') page?: string, @Query('limit') limit?: string) { return this.service.listMandis(page, limit); }
  @Post('mandis')
  createMandi(@Body() body: Record<string, unknown>) { return this.service.createMandi(body); }
  @Get('mandis/:id')
  getMandi(@Param('id') id: string) { return this.service.getMandi(id); }
  @Patch('mandis/:id')
  updateMandi(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.service.updateMandi(id, body); }
  @Delete('mandis/:id')
  deleteMandi(@Param('id') id: string) { return this.service.deleteMandi(id); }

  @Get('commodities')
  listCommodities(@Query('page') page?: string, @Query('limit') limit?: string) { return this.service.listCommodities(page, limit); }
  @Post('commodities')
  createCommodity(@Body() body: Record<string, unknown>) { return this.service.createCommodity(body); }
  @Get('commodities/:id')
  getCommodity(@Param('id') id: string) { return this.service.getCommodity(id); }
  @Patch('commodities/:id')
  updateCommodity(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.service.updateCommodity(id, body); }
  @Delete('commodities/:id')
  deleteCommodity(@Param('id') id: string) { return this.service.deleteCommodity(id); }

  @Get('market-prices')
  listPrices(@Query('page') page?: string, @Query('limit') limit?: string) { return this.service.listPrices(page, limit); }
  @Post('market-prices')
  createPrice(@Body() body: Record<string, unknown>) { return this.service.createPrice(body); }
  @Get('market-prices/:id')
  getPrice(@Param('id') id: string) { return this.service.getPrice(id); }
  @Patch('market-prices/:id')
  updatePrice(@Param('id') id: string, @Body() body: Record<string, unknown>) { return this.service.updatePrice(id, body); }
  @Delete('market-prices/:id')
  deletePrice(@Param('id') id: string) { return this.service.deletePrice(id); }
}
