import { z } from 'zod'

// Mirrors the backend rule (ChangePasswordRequest / UserRules): 12 to 72 characters.
export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 72

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(PASSWORD_MAX_LENGTH, `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`),
  newPassword: z.string()
    .min(PASSWORD_MIN_LENGTH, `The new password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
    .max(PASSWORD_MAX_LENGTH, `The new password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`),
  confirmPassword: z.string().min(1, 'Repeat the new password.'),
}).superRefine((values, context) => {
  if (values.newPassword && values.confirmPassword && values.newPassword !== values.confirmPassword) {
    context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'The two new passwords do not match.' })
  }
  if (values.currentPassword && values.newPassword && values.currentPassword === values.newPassword) {
    context.addIssue({ code: 'custom', path: ['newPassword'], message: 'Choose a password different from the current one.' })
  }
})
