import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Coordination Test')
@Controller('coordination-test')
export class CoordinationTestController {
  @Get('health')
  getHealth() {
    return { 
      status: 'ok', 
      message: 'Coordination module is working!',
      timestamp: new Date().toISOString() 
    };
  }
}