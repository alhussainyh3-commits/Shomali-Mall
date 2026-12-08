export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}

export function isValidIraqiPhone(phone: string): boolean {
  const digits = normalizeDigits(phone);
  return /^07[3-9]\d{8}$/.test(digits);
}
