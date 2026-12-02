import { describe, expect, it } from 'vitest'
import {
  changePatientStatus,
  createPatient,
  getPatient,
  listPatients,
  updatePatientContact,
  updatePatientMedicalDetails,
  updatePatientProfile,
} from '../services/mocks/mockPatientService'

describe('mockPatientService', () => {
  it('creates detail records with generated codes while keeping private fields out of list rows', async () => {
    const created = await createPatient({
      fullName: `Profile Test ${Date.now()}`,
      alias: 'Profile Test',
      sourceType: 'SIMULATED',
      dateOfBirth: '1980-05-17',
      gender: 'OTHER',
      contact: { phone: '123', email: 'person@example.test' },
      medicalDetails: { sleepDisorder: 'Suspected OSA' },
    })

    expect(created.patientCode).toMatch(/^PT-[2-9A-HJ-NP-Z]{8}$/)
    expect(created.contact).toMatchObject({ phone: '123', email: 'person@example.test' })
    expect(created.medicalDetails).toMatchObject({ sleepDisorder: 'Suspected OSA' })

    const page = await listPatients({ q: created.patientCode })
    expect(page.content[0]).not.toHaveProperty('dateOfBirth')
    expect(page.content[0]).not.toHaveProperty('contact')
    expect(page.content[0]).not.toHaveProperty('medicalDetails')
    expect(await getPatient(created.id)).toMatchObject({
      id: created.id,
      dateOfBirth: '1980-05-17',
      gender: 'OTHER',
    })
  })

  it('supports replacement updates and blocks inactive status when a device is assigned', async () => {
    const created = await createPatient({
      fullName: `Update Test ${Date.now()}`,
      sourceType: 'PHYSICAL',
    })
    const profile = await updatePatientProfile(created.id, {
      fullName: 'Updated Profile',
      alias: null,
      dateOfBirth: null,
      gender: null,
    })
    const contact = await updatePatientContact(created.id, {
      phone: '222',
      email: null,
      addressLine: null,
      city: null,
      state: null,
      postalCode: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelationship: null,
    })
    const medical = await updatePatientMedicalDetails(created.id, {
      medicalHistory: null,
      sleepDisorder: null,
      medications: 'Medication note',
      notes: null,
    })

    expect(profile.fullName).toBe('Updated Profile')
    expect(contact.contact).toMatchObject({ phone: '222', email: null })
    expect(medical.medicalDetails).toMatchObject({ medications: 'Medication note' })
    await expect(changePatientStatus(created.id, 'INACTIVE')).resolves.toMatchObject({ status: 'INACTIVE' })

    await expect(changePatientStatus('patient-001', 'INACTIVE')).rejects.toMatchObject({
      status: 409,
      code: 'PATIENT_HAS_ACTIVE_DEVICE',
    })
  })
})
