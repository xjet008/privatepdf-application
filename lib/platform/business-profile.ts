export type BusinessProfile = {
  companyName: string;
  companyAddress: string;
  contactEmail: string;
  defaultCurrency: string;
  defaultTaxRate: number;
  defaultFooter: string;
  defaultBatesPrefix: string;
};

export const BUSINESS_PROFILE_KEY = 'privatepdf-business-profile';

export const defaultBusinessProfile: BusinessProfile = {
  companyName: '',
  companyAddress: '',
  contactEmail: '',
  defaultCurrency: 'USD',
  defaultTaxRate: 0,
  defaultFooter: 'Confidential · Page {page} of {pages}',
  defaultBatesPrefix: 'DOC-',
};

export function loadBusinessProfile(): BusinessProfile {
  if (typeof window === 'undefined') return { ...defaultBusinessProfile };
  try {
    const raw = localStorage.getItem(BUSINESS_PROFILE_KEY);
    if (!raw) return { ...defaultBusinessProfile };
    const parsed = JSON.parse(raw) as Partial<BusinessProfile>;
    return {
      companyName: typeof parsed.companyName === 'string' ? parsed.companyName : '',
      companyAddress: typeof parsed.companyAddress === 'string' ? parsed.companyAddress : '',
      contactEmail: typeof parsed.contactEmail === 'string' ? parsed.contactEmail : '',
      defaultCurrency:
        typeof parsed.defaultCurrency === 'string' && parsed.defaultCurrency.trim()
          ? parsed.defaultCurrency.trim().slice(0, 6).toUpperCase()
          : 'USD',
      defaultTaxRate:
        typeof parsed.defaultTaxRate === 'number' &&
        Number.isFinite(parsed.defaultTaxRate) &&
        parsed.defaultTaxRate >= 0 &&
        parsed.defaultTaxRate <= 100
          ? parsed.defaultTaxRate
          : 0,
      defaultFooter:
        typeof parsed.defaultFooter === 'string'
          ? parsed.defaultFooter
          : defaultBusinessProfile.defaultFooter,
      defaultBatesPrefix:
        typeof parsed.defaultBatesPrefix === 'string'
          ? parsed.defaultBatesPrefix
          : defaultBusinessProfile.defaultBatesPrefix,
    };
  } catch {
    return { ...defaultBusinessProfile };
  }
}

export function saveBusinessProfile(profile: BusinessProfile): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(BUSINESS_PROFILE_KEY, JSON.stringify(profile));
    window.dispatchEvent(new CustomEvent('privatepdf-profile-updated', { detail: profile }));
    return true;
  } catch {
    return false;
  }
}

export function clearBusinessProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(BUSINESS_PROFILE_KEY);
    window.dispatchEvent(
      new CustomEvent('privatepdf-profile-updated', { detail: { ...defaultBusinessProfile } }),
    );
  } catch {}
}
