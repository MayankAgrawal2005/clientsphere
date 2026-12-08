import { describe, expect, it } from 'vitest';
import {
  formatINRFromPaise,
  normalizeEmail,
  normalizePhone,
  rupeesToPaise,
  sanitizeCsvCell,
} from './utils';
import { hasPermission, UserRole } from './roles';

describe('shared utilities', () => {
  it('converts rupees to paise without floating point drift', () => {
    expect(rupeesToPaise(75000)).toBe(7500000);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('0.1')).toBe(10);
  });

  it('formats INR from paise', () => {
    expect(formatINRFromPaise(7500000)).toContain('75,000');
  });

  it('sanitizes CSV formula injection payloads', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1234')).toBe("'+1234");
    expect(sanitizeCsvCell('normal, value')).toBe('"normal, value"');
  });

  it('normalizes email and Indian phone numbers', () => {
    expect(normalizeEmail('  Test@Example.COM ')).toBe('test@example.com');
    expect(normalizePhone('9876543210')).toBe('+919876543210');
  });

  it('enforces role permissions centrally', () => {
    expect(hasPermission(UserRole.CRM_ADMIN, 'org:manage')).toBe(true);
    expect(hasPermission(UserRole.SUPPORT_USER, 'payment:request')).toBe(false);
    expect(hasPermission(UserRole.SALES_REP, 'lead:convert')).toBe(true);
  });
});
