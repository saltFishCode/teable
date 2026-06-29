import type { Response } from 'express';
import type { IOauth2State } from '../../../cache/types';

// 校验登录后的回跳地址，防开放重定向。放行两类：
// 1) 相对路径（如 /share/xxx/view）—— resolve 后 origin 仍是占位 base；
// 2) 同源绝对 URL —— origin 必须等于本站 PUBLIC_ORIGIN（前端 isValidRedirectPath 以
//    window.location.origin 为准会放行同源绝对 URL，后端若只认相对路径会把合法回跳静默丢成 '/'）。
// 其余（跨站、javascript: 等危险协议、//host 协议相对）一律拒绝。
export function isValidRedirectPath(path: string): boolean {
  try {
    const base = 'http://placeholder.local';
    const url = new URL(path, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }
    if (url.origin === base) {
      return true;
    }
    const publicOrigin = process.env.PUBLIC_ORIGIN;
    if (!publicOrigin) {
      return false;
    }
    return url.origin === new URL(publicOrigin).origin;
  } catch {
    return false;
  }
}

export class ControllerAdapter {
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  async authenticate() {}

  async callback(req: Express.Request, res: Response, defaultRedirectUri?: string) {
    const user = req.user!;
    // set cookie, passport login
    await new Promise<void>((resolve, reject) => {
      req.login(user, (err) => (err ? reject(err) : resolve()));
    });
    const redirectUri = (req.authInfo as { state: IOauth2State })?.state?.redirectUri;
    if (redirectUri && isValidRedirectPath(redirectUri)) {
      return res.redirect(redirectUri);
    }
    return res.redirect(defaultRedirectUri || '/');
  }
}
