import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccountStatus, Role } from '@prisma/client';
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { UsersService } from './users.service';

class ReviewAccountDto {
  @IsIn([AccountStatus.ACTIVE, AccountStatus.REJECTED]) status!: 'ACTIVE' | 'REJECTED';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
class LecturerSchoolDto { @IsUUID() schoolId!: string; }
class ProfilePictureDto { @IsString() @MaxLength(4_300_000) dataUrl!: string; }

class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) fullName?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(20) phoneNumber?: string;
  @IsOptional() @IsIn(['CLASS_REP', 'CLASS_REP_ASSISTANT', null]) leadershipRole?: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null;
}


@Controller('users')
@UseGuards(AuthGuard('jwt'))
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get('me') me(@CurrentUser() user: AuthenticatedUser) { return this.users.findMe(user.id); }

  @Patch('me/profile')
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Post('me/profile-picture')
  uploadProfilePicture(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProfilePictureDto) {
    return this.users.updateProfilePicture(user.id, dto.dataUrl);
  }

  @Get('admin/summary')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  summary(@CurrentUser() user: AuthenticatedUser) { return this.users.adminSummary(user.institutionId); }

  @Get('admin/accounts')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  accounts(@CurrentUser() user: AuthenticatedUser) { return this.users.adminAccounts(user.institutionId); }

  @Patch('admin/accounts/:userId/review')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  review(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string, @Body() dto: ReviewAccountDto) {
    return this.users.reviewAccount(user.id, user.institutionId, userId, dto.status, dto.reason);
  }

  @Patch('admin/lecturers/:userId/school')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  lecturerSchool(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string, @Body() dto: LecturerSchoolDto) {
    return this.users.setLecturerSchool(user.institutionId, userId, dto.schoolId);
  }

  // Retained for compatibility with the previous admin screen.
  @Get('admin/pending-lecturers')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  pendingLecturers(@CurrentUser() user: AuthenticatedUser) { return this.users.pendingLecturers(user.institutionId); }

  @Get('admin/pending-students')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  pendingStudents(@CurrentUser() user: AuthenticatedUser) { return this.users.pendingStudents(user.institutionId); }

  @Patch('admin/students/:userId/approve')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  approveStudent(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string) {
    return this.users.reviewAccount(user.id, user.institutionId, userId, AccountStatus.ACTIVE);
  }

  @Patch('admin/lecturers/:userId/approve')
  @UseGuards(RolesGuard) @Roles(Role.ADMIN)
  approveLecturer(@CurrentUser() user: AuthenticatedUser, @Param('userId') userId: string) {
    return this.users.reviewAccount(user.id, user.institutionId, userId, AccountStatus.ACTIVE);
  }
}
