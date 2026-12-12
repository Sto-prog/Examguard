import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RolesGuard } from '../common/guards/roles.guard';
import { LecturersService } from './lecturers.service';

@Controller('lecturers')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.LECTURER)
export class LecturersController {
  constructor(private readonly lecturers: LecturersService) {}
  @Get('me/dashboard') dashboard(@CurrentUser() user: AuthenticatedUser) { return this.lecturers.dashboard(user.id); }
  @Get('me/assignments') assignments(@CurrentUser() user: AuthenticatedUser) { return this.lecturers.myAssignments(user.id); }
  @Get('me/units') units(@CurrentUser() user: AuthenticatedUser) { return this.lecturers.myUnits(user.id); }
}
