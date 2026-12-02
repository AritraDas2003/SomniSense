import { z } from 'zod'

export const createStaffSchema = z.object({
  username: z.string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(50, 'Username must be 50 characters or fewer.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use only letters, numbers, periods, underscores, and hyphens.'),
  email: z.string()
    .trim()
    .email('Enter a valid work email address.')
    .max(255, 'Email must be 255 characters or fewer.'),
  role: z.enum(['ADMIN', 'OPERATOR']),
})
