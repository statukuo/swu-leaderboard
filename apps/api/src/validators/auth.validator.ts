import { z } from 'zod';
import { displayName, email, password } from './common.validator.js';

export const registerSchema = z.object({ email, password, displayName });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required') });

export const verifyEmailSchema = z.object({ token: z.string().min(1, 'Token is required') });

export const resendVerificationSchema = z.object({ email });
