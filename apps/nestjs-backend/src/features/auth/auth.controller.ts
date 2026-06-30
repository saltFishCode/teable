import { Controller, Delete, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { HttpErrorCode } from '@teable/core';
import {
  deleteUserSchemaRo,
  IDeleteUserSchema,
  type IGetTempTokenVo,
  type ISignoutVo,
  type IUserMeVo,
} from '@teable/openapi';
import { Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { AuthConfig, type IAuthConfig } from '../../configs/auth.config';
import { AUTH_SESSION_COOKIE_NAME } from '../../const';
import { CustomHttpException } from '../../custom.exception';
import { EmitControllerEvent } from '../../event-emitter/decorators/emit-controller-event.decorator';
import { Events } from '../../event-emitter/events';
import type { IClsStore } from '../../types/cls';
import { ZodValidationPipe } from '../../zod.validation.pipe';
import { DeleteUserService } from '../user/delete-user/delete-user.service';
import { AuthService } from './auth.service';
import { AllowAnonymous, AllowAnonymousType } from './decorators/allow-anonymous.decorator';
import { TokenAccess } from './decorators/token.decorator';
import { SessionService } from './session/session.service';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly cls: ClsService<IClsStore>,
    private readonly deleteUserService: DeleteUserService,
    @AuthConfig() private readonly authConfig: IAuthConfig
  ) {}

  private getOidcSignoutRedirectUrl() {
    const { clientID, endSessionURL, postLogoutRedirectURL } = this.authConfig.oidc;
    if (!endSessionURL) {
      return;
    }

    const redirectUrl = new URL(endSessionURL);
    if (clientID) {
      redirectUrl.searchParams.set('client_id', clientID);
    }
    redirectUrl.searchParams.set(
      'post_logout_redirect_uri',
      postLogoutRedirectURL || `${process.env.PUBLIC_ORIGIN || ''}/auth/login`
    );
    return redirectUrl.toString();
  }

  @Post('signout')
  @HttpCode(200)
  @EmitControllerEvent(Events.USER_SIGNOUT)
  async signout(
    @Req() req: Express.Request,
    @Res({ passthrough: true }) res: Response
  ): Promise<ISignoutVo> {
    const redirectUrl = this.getOidcSignoutRedirectUrl();
    await this.sessionService.signout(req);
    res.clearCookie(AUTH_SESSION_COOKIE_NAME);
    return redirectUrl ? { redirectUrl } : {};
  }

  @AllowAnonymous(AllowAnonymousType.USER)
  @Get('/user/me')
  async me(@Req() request: Express.Request) {
    return {
      ...request.user,
      organization: this.cls.get('organization'),
    };
  }

  @Get('/user')
  @TokenAccess()
  async user(@Req() request: Express.Request) {
    return this.authService.getUserInfo(request.user as IUserMeVo);
  }

  @Get('temp-token')
  async tempToken(): Promise<IGetTempTokenVo> {
    return this.authService.getTempToken();
  }

  @Delete('user')
  async deleteUser(
    @Req() req: Express.Request,
    @Res({ passthrough: true }) res: Response,
    @Query(new ZodValidationPipe(deleteUserSchemaRo)) query: IDeleteUserSchema
  ) {
    if (query.confirm !== 'DELETE') {
      throw new CustomHttpException('Invalid confirm', HttpErrorCode.VALIDATION_ERROR, {
        localization: {
          i18nKey: 'httpErrors.auth.invalidConfirm',
        },
      });
    }
    await this.deleteUserService.deleteUser();
    await this.sessionService.signout(req);
    res.clearCookie(AUTH_SESSION_COOKIE_NAME);
  }
}
