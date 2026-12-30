import { describe, expect, it } from 'vitest';
import { safeWebUrl } from './safeUrl.ts';

describe('safeWebUrl', () => {
  it('keeps ordinary web addresses', () => {
    expect(safeWebUrl('https://www.example.com/photo.jpg')).toBe('https://www.example.com/photo.jpg');
    expect(safeWebUrl('  http://example.com  ')).toBe('http://example.com/');
  });

  it('drops anything that could run code or is not a link at all', () => {
    expect(safeWebUrl('javascript:alert(1)')).toBeNull();
    expect(safeWebUrl('JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeWebUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeWebUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeWebUrl('example.com')).toBeNull();
    expect(safeWebUrl('')).toBeNull();
    expect(safeWebUrl(undefined)).toBeNull();
  });

  it('can upgrade to https, for images loaded without a tap', () => {
    expect(safeWebUrl('http://example.com/a.jpg', { upgrade: true })).toBe('https://example.com/a.jpg');
    expect(safeWebUrl('https://example.com/a.jpg', { upgrade: true })).toBe('https://example.com/a.jpg');
    expect(safeWebUrl('javascript:alert(1)', { upgrade: true })).toBeNull();
  });
});
