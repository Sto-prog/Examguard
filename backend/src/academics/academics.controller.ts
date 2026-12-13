import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Min, Max, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { RolesGuard } from '../common/guards/roles.guard';
import { AcademicsService } from './academics.service';

class SchoolDto { @IsString() @MinLength(2) name!: string; @IsOptional() @IsString() code?: string; }
class ProgrammeDto { @IsUUID() schoolId!: string; @IsString() @MinLength(2) name!: string; @IsOptional() @IsString() code?: string; }
class UnitDto { @IsString() @MinLength(2) code!: string; @IsString() @MinLength(2) name!: string; @IsOptional() @IsString() description?: string; }
class ProgrammeUnitDto { @IsUUID() programmeId!: string; @IsUUID() unitId!: string; @IsInt() @Min(1) @Max(4) yearOfStudy!: number; @IsOptional() @IsUUID() semesterId?: string; }
class AcademicYearDto { @IsString() @MinLength(3) name!: string; @IsDateString() startsAt!: string; @IsDateString() endsAt!: string; @IsOptional() @IsBoolean() isCurrent?: boolean; }
class SemesterDto { @IsUUID() academicYearId!: string; @IsString() @MinLength(2) name!: string; @IsDateString() startsAt!: string; @IsDateString() endsAt!: string; }

@Controller('academics')
export class AcademicsController {
  constructor(private readonly academics: AcademicsService) {}
  @Get('catalog') catalog() { return this.academics.catalog(); }
  @UseGuards(AuthGuard('jwt')) @Get('units') units(@CurrentUser() user: AuthenticatedUser) { return this.academics.units(user.institutionId); }
  @UseGuards(AuthGuard('jwt')) @Get('programme-units') programmeUnits(@CurrentUser() user: AuthenticatedUser) { return this.academics.programmeUnits(user.institutionId); }
  @UseGuards(AuthGuard('jwt')) @Get('academic-years') academicYears(@CurrentUser() user: AuthenticatedUser) { return this.academics.academicYears(user.institutionId); }
  @UseGuards(AuthGuard('jwt')) @Get('semesters') semesters(@CurrentUser() user: AuthenticatedUser) { return this.academics.semesters(user.institutionId); }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('academic-years') createAcademicYear(@CurrentUser() user: AuthenticatedUser, @Body() dto: AcademicYearDto) { return this.academics.createAcademicYear(user.institutionId, dto); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('semesters') createSemester(@CurrentUser() user: AuthenticatedUser, @Body() dto: SemesterDto) { return this.academics.createSemester(user.institutionId, dto); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('schools') createSchool(@CurrentUser() user: AuthenticatedUser, @Body() dto: SchoolDto) { return this.academics.createSchool(user.institutionId, dto.name, dto.code); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('programmes') createProgramme(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProgrammeDto) { return this.academics.createProgramme(user.institutionId, dto.schoolId, dto.name, dto.code); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('units') createUnit(@CurrentUser() user: AuthenticatedUser, @Body() dto: UnitDto) { return this.academics.createUnit(user.institutionId, dto.code, dto.name, dto.description); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('programme-units') assignUnit(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProgrammeUnitDto) { return this.academics.assignUnit(user.institutionId, dto.programmeId, dto.unitId, dto.yearOfStudy, dto.semesterId); }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Delete('programme-units/:programmeUnitId') deleteProgrammeUnit(@CurrentUser() user: AuthenticatedUser, @Param('programmeUnitId') programmeUnitId: string) { return this.academics.deleteProgrammeUnit(user.institutionId, programmeUnitId); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Delete('schools/:schoolId') deleteSchool(@CurrentUser() user: AuthenticatedUser, @Param('schoolId') schoolId: string) { return this.academics.deleteSchool(user.institutionId, schoolId); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Delete('programmes/:programmeId') deleteProgramme(@CurrentUser() user: AuthenticatedUser, @Param('programmeId') programmeId: string) { return this.academics.deleteProgramme(user.institutionId, programmeId); }
  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Delete('units/:unitId') deleteUnit(@CurrentUser() user: AuthenticatedUser, @Param('unitId') unitId: string) { return this.academics.deleteUnit(user.institutionId, unitId); }
}
