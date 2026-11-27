import { Module } from '@nestjs/common';
import { BoardsController } from './boards.controller.js';
import { CardsController } from './cards.controller.js';
import { ColumnsController } from './columns.controller.js';
import { HealthController } from './health.controller.js';

@Module({ controllers: [HealthController, BoardsController, ColumnsController, CardsController] })
export class HttpModule {}
