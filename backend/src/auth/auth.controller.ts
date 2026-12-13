import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AuthRateLimit, AuthRateLimitGuard } from '../security/auth-rate-limit.guard';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RegisterCODDto,
  RegisterLecturerDto,
  RegisterStudentDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto';

@Controller('auth')
@UseGuards(AuthRateLimitGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private extractIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || undefined;
  }

  private isCrossSiteHttps() {
    return (
      this.config.get('NODE_ENV') === 'production' ||
      this.config.get<string>('FRONTEND_URL', '').startsWith('https://')
    );
  }

  private cookieOptions() {
    const crossSite = this.isCrossSiteHttps();
    return {
      httpOnly: true,
      secure: crossSite,
      sameSite: (crossSite ? 'none' : 'lax') as 'none' | 'lax',
      path: '/',
      maxAge: 8 * 60 * 60 * 1000,
    };
  }

  @Post('register/student')
  @AuthRateLimit({ bucket: 'register', maxRequests: 10, windowMs: 15 * 60 * 1000, keyByBodyField: 'email' })
  registerStudent(@Body() dto: RegisterStudentDto, @Req() req: Request) {
    return this.auth.registerStudent(dto, this.extractIp(req));
  }

  @Post('register/lecturer')
  @AuthRateLimit({ bucket: 'register', maxRequests: 10, windowMs: 15 * 60 * 1000, keyByBodyField: 'email' })
  registerLecturer(@Body() dto: RegisterLecturerDto, @Req() req: Request) {
    return this.auth.registerLecturer(dto, this.extractIp(req));
  }

  @Post('register/cod')
  @AuthRateLimit({ bucket: 'register', maxRequests: 10, windowMs: 15 * 60 * 1000, keyByBodyField: 'email' })
  registerCOD(@Body() dto: RegisterCODDto, @Req() req: Request) {
    return this.auth.registerCOD(dto, this.extractIp(req));
  }

  @Post('verify-email')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'verify-email', maxRequests: 15, windowMs: 15 * 60 * 1000 })
  verifyEmail(@Body() dto: VerifyEmailDto, @Req() req: Request) {
    return this.auth.verifyEmail(dto.token, this.extractIp(req));
  }

  @Post('resend-verification')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'resend-verification', maxRequests: 5, windowMs: 15 * 60 * 1000, keyByBodyField: 'email' })
  resendVerification(@Body() dto: ResendVerificationDto, @Req() req: Request) {
    return this.auth.resendVerification(dto.email, this.extractIp(req));
  }

  @Post('forgot-password')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'forgot-password', maxRequests: 5, windowMs: 15 * 60 * 1000, keyByBodyField: 'email' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.auth.forgotPassword(dto.email, this.extractIp(req));
  }

  @Post('reset-password')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'reset-password', maxRequests: 8, windowMs: 15 * 60 * 1000 })
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.auth.resetPassword(dto.token, dto.password, this.extractIp(req));
  }

  @Post('login/student')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'login', maxRequests: 15, windowMs: 10 * 60 * 1000, keyByBodyField: 'identifier' })
  async loginStudent(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.STUDENT, dto.identifier, dto.password);
    response.cookie(
      this.config.get<string>('COOKIE_NAME', 'examguard_token'),
      result.token,
      this.cookieOptions(),
    );
    return { user: result.user };
  }

  @Post('login/lecturer')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'login', maxRequests: 15, windowMs: 10 * 60 * 1000, keyByBodyField: 'identifier' })
  async loginLecturer(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.LECTURER, dto.identifier, dto.password);
    response.cookie(
      this.config.get<string>('COOKIE_NAME', 'examguard_token'),
      result.token,
      this.cookieOptions(),
    );
    return { user: result.user };
  }

  @Post('login/cod')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'login', maxRequests: 15, windowMs: 10 * 60 * 1000, keyByBodyField: 'identifier' })
  async loginCOD(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.COD, dto.identifier, dto.password);
    response.cookie(
      this.config.get<string>('COOKIE_NAME', 'examguard_token'),
      result.token,
      this.cookieOptions(),
    );
    return { user: result.user };
  }

  @Post('login/admin')
  @HttpCode(200)
  @AuthRateLimit({ bucket: 'login', maxRequests: 15, windowMs: 10 * 60 * 1000, keyByBodyField: 'identifier' })
  async loginAdmin(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(Role.ADMIN, dto.identifier, dto.password);
    response.cookie(
      this.config.get<string>('COOKIE_NAME', 'examguard_token'),
      result.token,
      this.cookieOptions(),
    );
    return { user: result.user };
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.id);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) response: Response, @Req() _request: Request) {
    const crossSite = this.isCrossSiteHttps();
    response.clearCookie(this.config.get<string>('COOKIE_NAME', 'examguard_token'), {
      httpOnly: true,
      secure: crossSite,
      sameSite: (crossSite ? 'none' : 'lax') as 'none' | 'lax',
      path: '/',
    });
    return { success: true };
  }
}
