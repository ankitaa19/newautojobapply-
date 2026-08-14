/** Identity extracted from a verified access token. Never from the request body. */
export interface AuthenticatedUser {
  /** Auth provider subject (Supabase `auth.users.id` or CampusPe user id). */
  userId: string;
  email?: string;
}

/**
 * Pluggable authentication so the service can sit behind Supabase Auth or the
 * existing CampusPe session/JWT stack without changing call sites.
 */
export interface AuthProvider {
  readonly name: string;
  verifyAccessToken(token: string): Promise<AuthenticatedUser>;
}

/** Authenticated user resolved to a CampusPe student row. */
export interface AuthContext {
  user: AuthenticatedUser;
  studentId: string;
}
