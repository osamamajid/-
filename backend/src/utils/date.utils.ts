const OFFICE_TIME_ZONE = 'Asia/Baghdad';
const DAY_MS = 24 * 60 * 60 * 1000;

// تاريخ اليوم في بغداد بصيغة YYYY-MM-DD، أياً كانت المنطقة الزمنية للخادم
export const officeDay = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: OFFICE_TIME_ZONE }).format(now);

export const officeHour = (now = new Date()): number =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: OFFICE_TIME_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(now));

// التواريخ تُحفظ كمنتصف ليل UTC، فتُقارن ببداية اليوم لا باللحظة الحالية
export const startOfOfficeDay = (now = new Date()): Date => new Date(`${officeDay(now)}T00:00:00.000Z`);

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);
