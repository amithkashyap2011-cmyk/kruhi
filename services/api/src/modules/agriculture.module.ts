import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgricultureController } from './agriculture.controller';
import { AgricultureService } from './agriculture.service';
import { Farmer } from './entities/farmer.entity';
import { Crop } from './entities/crop.entity';
import { Mandi } from './entities/mandi.entity';
import { Commodity } from './entities/commodity.entity';
import { MarketPrice } from './entities/market-price.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Farmer, Crop, Mandi, Commodity, MarketPrice])],
  controllers: [AgricultureController],
  providers: [AgricultureService],
})
export class AgricultureModule {}
