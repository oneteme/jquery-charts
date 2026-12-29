/** Ordre naturel : « item 2 » avant « item 10 ». */
export const compareNatural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

export const pad = (value: number, size = 2): string => String(value).padStart(size, '0');
