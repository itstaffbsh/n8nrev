import { z } from 'zod'

/** Password rules, shared by the browser (instant feedback) and the server (enforcement). */
export const PASSWORD_MIN_LENGTH = 10

const COMMON = ['password', '1234567890', 'qwertyuiop', 'villa12345', 'welcome123', 'admin12345', 'letmein123']

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(128, 'Use at most 128 characters')
  .refine((p) => /[a-zA-Z]/.test(p) && /[^a-zA-Z]/.test(p), 'Use letters and at least one number or symbol')
  .refine((p) => !COMMON.some((c) => p.toLowerCase().includes(c)), 'This password is too common')
