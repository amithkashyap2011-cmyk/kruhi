import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { MarketVerificationController } from './market-verification.controller';
import { MarketVerificationService } from './market-verification.service';

@Module({
  imports: [AdminAuthModule],
  controllers: [MarketVerificationController],
  providers: [MarketVerificationService],
})
export class MarketVerificationModule {}
