import { z } from 'zod';

export const UserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  createdAt: z.string(),
});
export type User = z.infer<typeof UserSchema>;

/** Prototype sign-in: email + name (the real auth system is out of Module 01 scope). */
export const SignInInputSchema = z.object({
  email: z.email('Enter a valid email'),
  name: z.string().trim().min(1, 'Enter your name').max(60),
});
