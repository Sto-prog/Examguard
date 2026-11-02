import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';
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
class ProgrammeUnitDto { @IsUUID() programmeId!: string; @IsUUID() unitId!: string; @IsInt() @Min(1) yearOfStudy!: number; @IsOptional() @IsUUID() semesterId?: string; }

@Controller('academics')
export class AcademicsController {
  constructor(private readonly academics: AcademicsService) {}

  @Get('catalog') catalog() { return this.academics.catalog(); }

  @UseGuards(AuthGuard('jwt'))
  @Get('units') units(@CurrentUser() user: AuthenticatedUser) { return this.academics.units(user.institutionId); }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('schools') createSchool(@CurrentUser() user: AuthenticatedUser, @Body() dto: SchoolDto) {
    return this.academics.createSchool(user.institutionId, dto.name, dto.code);
  }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('programmes') createProgramme(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProgrammeDto) {
    return this.academics.createProgramme(user.institutionId, dto.schoolId, dto.name, dto.code);
  }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('units') createUnit(@CurrentUser() user: AuthenticatedUser, @Body() dto: UnitDto) {
    return this.academics.createUnit(user.institutionId, dto.code, dto.name, dto.description);
  }

  @UseGuards(AuthGuard('jwt'), RolesGuard) @Roles(Role.ADMIN)
  @Post('programme-units') assignUnit(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProgrammeUnitDto) {
    return this.academics.assignUnit(user.institutionId, dto.programmeId, dto.unitId, dto.yearOfStudy, dto.semesterId);
  }
}
