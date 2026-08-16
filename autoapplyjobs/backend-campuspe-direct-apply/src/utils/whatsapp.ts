import { AppError } from './errors';

export function normalizeWhatsappNumber(input: string): string {
  const raw = input.trim();
  if (!raw) {
    throw new AppError('INVALID_REQUEST', { message: 'WhatsApp number is required.' });
  }

  let digits = raw.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);

  if (!/^\d+$/.test(digits)) {
    throw new AppError('INVALID_REQUEST', { message: 'Enter a valid WhatsApp number.' });
  }

  if (digits.length === 10) {
    digits = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = `91${digits.slice(1)}`;
  }

  if (digits.length < 8 || digits.length > 15 || /^0+$/.test(digits)) {
    throw new AppError('INVALID_REQUEST', { message: 'Enter a valid WhatsApp number.' });
  }

  return digits;
}

export function maskWhatsappNumber(normalized: string): string {
  if (normalized.length <= 4) return '****';
  return `****${normalized.slice(-4)}`;
}
