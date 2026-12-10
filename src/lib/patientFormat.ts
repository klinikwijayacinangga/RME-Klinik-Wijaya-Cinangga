import type { Patient } from '../types/clinic.ts';

export const DEFAULT_CLINIC_LOGO_URL =
  '/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg';

export function formatPatientBinLabel(
  patient?: Pick<Patient, 'parentName' | 'gender'> | null
): string {
  const raw = (patient?.parentName || '').trim();
  if (!raw) return '';
  if (/^(bin|binti)\s+/i.test(raw)) {
    return raw;
  }
  const prefix = patient?.gender === 'P' ? 'binti' : 'bin';
  return `${prefix} ${raw}`;
}

export function formatPatientFullWithBin(
  patient?: Pick<Patient, 'fullName' | 'parentName' | 'gender'> | null,
  fallback = '-'
): string {
  if (!patient?.fullName) return fallback;
  const bin = formatPatientBinLabel(patient);
  return bin ? `${patient.fullName} (${bin})` : patient.fullName;
}
