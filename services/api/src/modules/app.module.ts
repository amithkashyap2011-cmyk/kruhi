import { Module } from '@nestjs/common';
import { AiAssistantModule } from './ai-assistant/ai-assistant.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthController } from './health.controller';
import { AgricultureModule } from './agriculture.module';
import { MarketIntelligenceModule } from './market-intelligence/market-intelligence.module';
import { AdminAuthModule } from './admin-auth/admin-auth.module';
import { MarketVerificationModule } from './market-verification/market-verification.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 5432),
      username: process.env.DB_USER || process.env.USER || 'postgres',
      password: process.env.DB_PASSWORD || undefined,
      database: process.env.DB_NAME || 'krushik_ai',
      autoLoadEntities: true,
      synchronize: false,
      retryAttempts: 3,
      retryDelay: 2000,
    }),
    AgricultureModule,
    MarketIntelligenceModule,
    AdminAuthModule,
    MarketVerificationModule,
    AiAssistantModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
