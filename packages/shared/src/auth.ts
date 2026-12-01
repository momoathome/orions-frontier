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

export const RegisterRequestSchema = z.object({
  // Legacy bot names; a bot is identified by its @system.invalid email, not its name.
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .refine((name) => !name.toLowerCase().startsWith('orion-bot-'), 'Username is reserved'),
  // Lowercased, so Bob@x.com and bob@x.com are one account.
  email: z
    .email()
    .max(255)
    .toLowerCase()
    .refine((email) => !email.endsWith('@system.invalid'), 'Email domain is reserved'),
  password: z.string().min(12).max(128),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.email().max(255).toLowerCase(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

// Response schemas

export const AuthResponseSchema = z
  .object({
    token: z.string().describe('JWT for the Authorization header: `Bearer <token>`.'),
    user: AuthenticatedUserSchema,
  })
  .meta({ id: 'AuthResponse' });
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
