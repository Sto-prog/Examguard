import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { LoginDto, RegisterLecturerDto, RegisterStudentDto } from './dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: ConfigService) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 8 * 60 * 60 * 1000,
    };
  }

  @Post('register/student')
  async registerStudent(@Body() dto: RegisterStudentDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.registerStudent(dto);
    response.cookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), result.token, this.cookieOptions());
    return { user: result.user };
  }

  @Post('register/lecturer')
  registerLecturer(@Body() dto: RegisterLecturerDto) {
    return this.auth.registerLecturer(dto);
  }

  @Post('login/student')
  async loginStudent(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.STUDENT, dto.identifier, dto.password);
    response.cookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), result.token, this.cookieOptions());
    return { user: result.user };
  }

  @Post('login/lecturer')
  async loginLecturer(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.LECTURER, dto.identifier, dto.password);
    response.cookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), result.token, this.cookieOptions());
    return { user: result.user };
  }


  @Post('login/admin')
  async loginAdmin(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.ADMIN, dto.identifier, dto.password);
    response.cookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), result.token, this.cookieOptions());
    return { user: result.user };
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.id);
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) response: Response, @Req() _request: Request) {
    response.clearCookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return { success: true };
  }
}
