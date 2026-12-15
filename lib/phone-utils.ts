export function formatBrazilianPhoneInput(value: string): string {
  const rawDigits = value.replace(/\D/g, '');
  if (!rawDigits) return '';

  const localDigits =
    rawDigits.length >= 12 && rawDigits.startsWith('55')
      ? rawDigits.slice(2, 13)
      : rawDigits.slice(0, 11);

  if (localDigits.length <= 2) {
    return `(${localDigits}`;
  }
  if (localDigits.length <= 6) {
    return `(${localDigits.slice(0, 2)}) ${localDigits.slice(2)}`;
  }
  if (localDigits.length <= 10) {
    return `(${localDigits.slice(0, 2)}) ${localDigits.slice(2, 6)}-${localDigits.slice(6)}`;
  }
  return `(${localDigits.slice(0, 2)}) ${localDigits.slice(2, 7)}-${localDigits.slice(7, 11)}`;
}

export function formatBrazilianPhoneDisplay(value?: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  if (/[a-zA-Z]/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (
    digits.length === 10 ||
    digits.length === 11 ||
    (digits.length >= 12 && digits.startsWith('55'))
  ) {
    return formatBrazilianPhoneInput(trimmed);
  }
  return trimmed;
}
