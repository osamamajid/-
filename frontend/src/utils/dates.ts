// اليوم بتوقيت بغداد بصيغة YYYY-MM-DD، كما يحسبه الخادم
export const todayInOffice = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);

// 31 يناير + شهر = آخر فبراير، لا 3 مارس
export const addMonths = (day: string, months: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
};

export const dayOf = (value?: string | null): string => (value ? value.slice(0, 10) : '');
