import { Controller, Get } from '@nestjs/common';
import { InstitutionsService } from './institutions.service';

@Controller('institutions')
export class InstitutionsController {
  constructor(private readonly institutions: InstitutionsService) {}
  @Get('current') current() { return this.institutions.current(); }
}
