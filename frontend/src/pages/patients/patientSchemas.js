import { z } from 'zod'

const optionalText = (maxLength, label) => z.string()
  .trim()
  .max(maxLength, `${label} must be ${maxLength} characters or fewer.`)

const dateOfBirth = z.string()
  .refine((value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Enter a valid date.')
  .refine((value) => !value || value >= '1900-01-01', 'Date of birth cannot be before 1900.')
  .refine((value) => !value || value < new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10), 'Date of birth must be in the past.')

const gender = z.enum(['', 'FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'])

export const patientProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter the patient’s full name.').max(150, 'Name must be 150 characters or fewer.'),
  alias: optionalText(100, 'Alias'),
  dateOfBirth,
  gender,
})

export const patientContactSchema = z.object({
  phone: optionalText(25, 'Phone number')
    .refine((value) => !value || /^[0-9+().\-\s]{3,25}$/.test(value), 'Use only digits, spaces, and + ( ) - .'),
  email: optionalText(255, 'Email')
    .refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address.'),
  addressLine: optionalText(500, 'Address'),
  city: optionalText(100, 'City'),
  state: optionalText(100, 'State'),
  postalCode: optionalText(15, 'Postal code'),
  emergencyContactName: optionalText(150, 'Emergency contact name'),
  emergencyContactPhone: optionalText(25, 'Emergency contact phone')
    .refine((value) => !value || /^[0-9+().\-\s]{3,25}$/.test(value), 'Use only digits, spaces, and + ( ) - .'),
  emergencyContactRelationship: optionalText(50, 'Relationship'),
})

export const patientMedicalDetailsSchema = z.object({
  medicalHistory: optionalText(5000, 'Medical history'),
  sleepDisorder: optionalText(150, 'Sleep disorder'),
  medications: optionalText(5000, 'Medications'),
  notes: optionalText(5000, 'Notes'),
})

export const patientCreateSchema = patientProfileSchema.extend({
  sourceType: z.enum(['SIMULATED', 'PHYSICAL']),
  contact: patientContactSchema,
  medicalDetails: patientMedicalDetailsSchema,
})

export function getTodayDateInputValue() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
