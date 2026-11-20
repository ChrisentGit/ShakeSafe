import { FormControl } from '@angular/forms';
import {
  cleanName,
  isValidName,
  isValidPhMobile,
  nameValidator,
  normalizePhMobile,
  phMobileValidator,
  sanitizeSosMessage,
} from './validators';

describe('name validation', () => {
  it('accepts normal names', () => {
    expect(isValidName('Maria Clara')).toBe(true);
    expect(isValidName("Jose P. Dela Cruz-O'Brien")).toBe(true);
    expect(isValidName('Peña')).toBe(true);
  });

  it('rejects a script tag (XSS attempt)', () => {
    expect(isValidName('<script>alert(1)</script>')).toBe(false);
    expect(nameValidator(new FormControl('<script>alert(1)</script>'))).toEqual({ nameChars: true });
  });

  it('rejects digits, empty and too long names', () => {
    expect(isValidName('Mom 2')).toBe(false);
    expect(isValidName('   ')).toBe(false);
    expect(isValidName('a'.repeat(41))).toBe(false);
  });

  it('trims and collapses spaces', () => {
    expect(cleanName('  Ana   Reyes ')).toBe('Ana Reyes');
  });
});

describe('PH mobile validation', () => {
  it('accepts 09XXXXXXXXX and +639XXXXXXXXX, with spaces or dashes', () => {
    expect(isValidPhMobile('09171234567')).toBe(true);
    expect(isValidPhMobile('+639171234567')).toBe(true);
    expect(isValidPhMobile('0917 123 4567')).toBe(true);
    expect(isValidPhMobile('0917-123-4567')).toBe(true);
  });

  it('rejects other formats', () => {
    expect(isValidPhMobile('9171234567')).toBe(false);
    expect(isValidPhMobile('0817123456')).toBe(false);
    expect(isValidPhMobile('+6309171234567')).toBe(false);
    expect(isValidPhMobile('0917123456a')).toBe(false);
    expect(phMobileValidator(new FormControl('12345'))).toEqual({ phMobile: true });
  });

  it('normalizes to +639XXXXXXXXX', () => {
    expect(normalizePhMobile('09171234567')).toBe('+639171234567');
    expect(normalizePhMobile('+63 917 123 4567')).toBe('+639171234567');
  });
});

describe('sanitizeSosMessage', () => {
  it('strips control characters and caps at 160 chars', () => {
    expect(sanitizeSosMessage('Help\u0000 me\n\tnow\u007F')).toBe('Help me now');
    expect(sanitizeSosMessage('x'.repeat(300)).length).toBe(160);
  });
});
