import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, RegisterPatientDto } from './dto/auth.dto';
import { CorrelationId, CurrentUser, Public } from '../../common/decorators/auth.decorators';
import {
  AuthenticatedUser,
  RequestWithContext,
} from '../../common/middleware/correlation-id.middleware';

const REFRESH_COOKIE_NAME = 'caregrid_refresh_token';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  private setRefreshCookie(res: Response, token: string) {
    const secure = this.configService.get<string>('COOKIE_SECURE') === 'true';
    const configuredSameSite = (
      this.configService.get<string>('COOKIE_SAMESITE') || 'lax'
    ).toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      configuredSameSite === 'none' && secure
        ? 'none'
        : configuredSameSite === 'strict'
          ? 'strict'
          : 'lax';
    const days = Number(this.configService.get<string>('JWT_REFRESH_TTL_DAYS') || 7);
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite,
      secure,
      path: '/api/v1/auth',
      maxAge: days * 24 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 60 : 10, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue JWT access token + HttpOnly refresh cookie' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @CorrelationId() correlationId: string,
  ) {
    const result = await this.authService.login(
      dto,
      req.ip,
      req.headers['user-agent'],
      correlationId,
    );
    this.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 40 : 6, ttl: 60000 } })
  @Post('register-patient')
  @ApiOperation({ summary: 'Register a patient portal account (or link existing cross-branch walk-in MRN)' })
  async registerPatient(
    @Body() dto: RegisterPatientDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @CorrelationId() correlationId: string,
  ) {
    const result = await this.authService.registerPatient(
      dto,
      req.ip,
      req.headers['user-agent'],
      correlationId,
    );
    this.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 60 : 20, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token cookie with replay reuse detection' })
  async refresh(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @CorrelationId() correlationId: string,
  ) {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const result = await this.authService.refresh(
      rawToken,
      req.ip,
      req.headers['user-agent'],
      correlationId,
    );
    this.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke refresh session and clear authentication cookie' })
  async logout(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await this.authService.logout(rawToken);
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return { ok: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fetch authenticated user profile, role, branch, and linked clinical identity' })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }
}
