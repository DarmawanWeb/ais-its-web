export {
  authApi,
  normalizeMemberships,
  VIEW_AS_ROLES,
  viewAsRolesFor,
  type AuthSession,
  type AuthUser,
  type Me,
  type Membership,
  type MfaSetup,
  type ViewAs,
  type ViewAsRole,
} from './auth-api';
export { Can, RedirectIfAuthenticated, RequireAuth, RequirePermission } from './guards';
export {
  useActiveView,
  useCanAccessOrg,
  useMe,
  usePermission,
  usePermissions,
  useSession,
  type ActiveView,
  type SessionView,
} from './hooks';
export { AUTH_PATHS, HOME_PATH, loginPath, safeRedirect } from './paths';
export {
  claimsCanAccessOrg,
  permissionsOfRoles,
  satisfies,
  type PermissionRequirement,
} from './permissions';
export {
  bootstrapSession,
  clearSession,
  exitViewAs,
  getAccessToken,
  initSession,
  login,
  logout,
  refreshAccessToken,
  retryPendingLogout,
  SessionEndedError,
  sessionStore,
  startViewAs,
  switchOrganization,
  useSessionStore,
  verifyMfa,
  type LoginOutcome,
  type LogoutResult,
  type SessionState,
  type SessionStatus,
} from './session';
export { decodeJwtPayload, parseAccessToken, type SessionClaims } from './token';
