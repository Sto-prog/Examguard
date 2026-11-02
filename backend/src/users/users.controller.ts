import { Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccountStatus, Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(AuthGuard('jwt'))
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get('me') me(@CurrentUser() user: AuthenticatedUser) { return this.users.findMe(user.id); }

  @Get('admin/pending-lecturers')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  pendingLecturers(@CurrentUser() user: AuthenticatedUser) { return this.users.pendingLecturers(user.institutionId); }

  @Patch('admin/lecturers/:userId/approve')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  approve(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string) {
    return this.users.setLecturerStatus(user.institutionId, userId, AccountStatus.ACTIVE);
  }

  @Patch('admin/lecturers/:userId/suspend')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  suspend(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string) {
    return this.users.setLecturerStatus(user.institutionId, userId, AccountStatus.SUSPENDED);
  }
}
