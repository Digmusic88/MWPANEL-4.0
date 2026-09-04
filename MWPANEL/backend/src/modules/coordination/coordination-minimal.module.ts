import { Module } from '@nestjs/common';
import { CoordinationTestController } from './coordination-test.controller';

@Module({
  imports: [],
  controllers: [CoordinationTestController],
  providers: [],
  exports: [],
})
export class CoordinationMinimalModule {}