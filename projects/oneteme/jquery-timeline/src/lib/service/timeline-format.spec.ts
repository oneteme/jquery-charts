import { formatTimelineRange, httpStatusClass } from './timeline-format';

describe('formatTimelineRange', () => {
  it('affiche début, fin et durée', () => {
    const start = new Date(2026, 0, 1, 9, 5, 3, 7);
    const end = new Date(2026, 0, 1, 9, 5, 4, 207);
    expect(formatTimelineRange(start, end)).toBe('09:05:03.007 - 09:05:04.207 (1,2 s)');
  });

  it("n'affiche que le début sans fin", () => {
    expect(formatTimelineRange(new Date(2026, 0, 1, 23, 59, 59, 999), null)).toBe('23:59:59.999');
  });
});

describe('httpStatusClass', () => {
  it('mappe 4xx et 5xx, vide sinon', () => {
    expect(httpStatusClass(404)).toBe('client-error');
    expect(httpStatusClass(503)).toBe('error');
    expect(httpStatusClass(200)).toBe('');
    expect(httpStatusClass(undefined)).toBe('');
  });

  it('accepte des classes personnalisées', () => {
    expect(httpStatusClass(500, { serverError: 'ko' })).toBe('ko');
  });
});
