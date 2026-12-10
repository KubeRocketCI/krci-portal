import { t } from "../../trpc.js";
import { authLoginProcedure } from "./procedures/login/index.js";
import { authLoginCallbackProcedure } from "./procedures/loginCallback/index.js";
import { authLoginWithTokenProcedure } from "./procedures/loginWithToken/index.js";
import { authLoginWithServiceAccountTokenProcedure } from "./procedures/loginWithServiceAccountToken/index.js";
import { authLogoutProcedure } from "./procedures/logout/index.js";
import { authMeProcedure } from "./procedures/me/index.js";
import { authAssistantConnectionProcedure } from "./procedures/assistantConnection/index.js";

export const authRouter = t.router({
  assistantConnection: authAssistantConnectionProcedure,
  login: authLoginProcedure,
  loginCallback: authLoginCallbackProcedure,
  loginWithToken: authLoginWithTokenProcedure,
  loginWithServiceAccountToken: authLoginWithServiceAccountTokenProcedure,
  logout: authLogoutProcedure,
  me: authMeProcedure,
});
