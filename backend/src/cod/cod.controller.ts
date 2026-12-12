import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AssignLecturerDto, SendLecturerAdvisoryDto, SetStudentLeadershipDto } from './dto';
import { CODService } from './cod.service';

@Controller('cod')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.COD)
export class CODController {
  constructor(private readonly cod: CODService) {}

  @Get('me/dashboard') dashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.cod.dashboard(user.id, user.institutionId);
  }

  @Get('me/performance') performance(@CurrentUser() user: AuthenticatedUser) {
    return this.cod.performanceAnalytics(user.id, user.institutionId);
  }

  @Post('assignments') assignLecturer(@CurrentUser() user: AuthenticatedUser, @Body() dto: AssignLecturerDto) {
    return this.cod.assignLecturer(user.id, user.institutionId, dto.programmeUnitId, dto.lecturerId);
  }

  @Post('lecturers/:lecturerId/advisory') sendAdvisory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lecturerId') lecturerId: string,
    @Body() dto: SendLecturerAdvisoryDto,
  ) {
    return this.cod.sendLecturerAdvisory(user.id, user.institutionId, lecturerId, dto);
  }

  @Patch('students/:studentProfileId/leadership') setLeadership(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentProfileId') studentProfileId: string,
    @Body() dto: SetStudentLeadershipDto,
  ) {
    return this.cod.setStudentLeadership(user.id, user.institutionId, studentProfileId, dto.leadershipRole ?? null);
  }
}
