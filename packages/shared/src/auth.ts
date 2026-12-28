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

export const RegisterRequestSchema = z.object({
  // Legacy bot names; a bot is identified by its @system.invalid email, not its name.
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .refine((name) => !name.toLowerCase().startsWith('orion-bot-'), 'Username is reserved')
    .refine(
      (name) => !name.toLowerCase().startsWith(DELETED_NAME_PREFIX.toLowerCase()),
      'Username is reserved'
    ),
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
