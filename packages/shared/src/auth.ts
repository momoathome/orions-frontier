import { z } from 'zod';

// Roles & Status

export const UserRoleSchema = z.enum(['admin', 'player', 'bot']);
export type UserRole = z.infer<typeof UserRoleSchema>;
export const UserStatusSchema = z.enum(['active', 'inactive', 'banned']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

// JWT

export interface JwtPayload {
  userId: string;
  role: UserRole;
  /** Must match the account's; a new password raises it. Missing in older tokens, which count as 0. */
  tokenVersion?: number;
}

export const AuthenticatedUserSchema = z
  .object({
    id: z.uuid(),
    username: z.string(),
    email: z.string(),
    role: UserRoleSchema,
    status: UserStatusSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'AuthenticatedUser', description: 'The signed-in user, without password hash.' });
export type AuthenticatedUser = z.infer<typeof AuthenticatedUserSchema>;

// Request schemas

const NewPasswordSchema = z.string().min(12).max(128);
/** Emails and names of deleted accounts; nobody can register them. */
export const DELETED_EMAIL_DOMAIN = '@deleted.invalid';
export const DELETED_NAME_PREFIX = 'Deleted commander';

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 50;
/** A player's name, at the registration and when the operator changes it. */
export const UsernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN)
  .max(USERNAME_MAX)
  // PostgreSQL cannot store it.
  .refine((name) => !name.includes('\0'), 'Must not contain a null character')
  // Legacy bot names; a bot is identified by its @system.invalid email, not its name.
  .refine((name) => !name.toLowerCase().startsWith('orion-bot-'), 'This name is reserved')
  .refine(
    (name) => !name.toLowerCase().startsWith(DELETED_NAME_PREFIX.toLowerCase()),
    'This name is reserved'
  );

export const RegisterRequestSchema = z.object({
  username: UsernameSchema,
  // Lowercased, so Bob@x.com and bob@x.com are one account.
  email: z
    .email()
    .max(255)
    .toLowerCase()
    .refine(
      (email) => !email.endsWith('@system.invalid') && !email.endsWith(DELETED_EMAIL_DOMAIN),
      'Email domain is reserved'
    ),
  password: NewPasswordSchema,
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.email().max(255).toLowerCase(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: NewPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const ForgotPasswordRequestSchema = z.object({ email: z.email().max(255).toLowerCase() });
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(1).max(1_000),
  newPassword: NewPasswordSchema,
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const DeleteAccountRequestSchema = z.object({ password: z.string().min(1).max(128) });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>;

// Response schemas

export const AuthResponseSchema = z
  .object({
    token: z.string().describe('JWT for the Authorization header: `Bearer <token>`.'),
    user: AuthenticatedUserSchema,
  })
  .meta({ id: 'AuthResponse' });
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/** Set on requests of a game tab in the background; they do not count as a visit of the player. */
export const BACKGROUND_HEADER = 'x-in-background';

// API tokens

/** Tells an API token from a login token, also for secret scanners. */
export const API_TOKEN_PREFIX = 'orion_';
export const API_TOKEN_LIMIT = 5;
export const API_TOKEN_DAYS = 365;

export const CreateApiTokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(50).describe('For the player, to tell the tokens apart.'),
  password: z.string().min(1).max(128),
});
export type CreateApiTokenRequest = z.infer<typeof CreateApiTokenRequestSchema>;

export const ApiTokenSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'ApiToken', description: 'Read-only access a player gave to a tool.' });
export type ApiToken = z.infer<typeof ApiTokenSchema>;

export const CreatedApiTokenSchema = ApiTokenSchema.extend({
  token: z.string().describe('For the Authorization header; it is never shown again.'),
}).meta({ id: 'CreatedApiToken' });
export type CreatedApiToken = z.infer<typeof CreatedApiTokenSchema>;
