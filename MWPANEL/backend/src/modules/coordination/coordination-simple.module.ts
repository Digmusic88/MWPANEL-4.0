import { Module } from '@nestjs/common';
import { CoordinationSimpleController } from './coordination-simple.controller';

@Module({
  imports: [],
  controllers: [CoordinationSimpleController],
  providers: [],
  exports: [],
})
export class CoordinationSimpleModule {}
