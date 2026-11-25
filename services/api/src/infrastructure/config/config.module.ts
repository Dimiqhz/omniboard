import { Module } from '@nestjs/common';
import { APP_CONFIG, parseAppConfig } from './app-config.js';

@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => parseAppConfig(process.env) }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
