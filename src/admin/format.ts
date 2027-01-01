// How days and differences are written on the admin page. Days are "YYYY-MM-DD" strings.

export const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
export const weekday = (day: string) => "日月火水木金土"[new Date(day).getUTCDay()];
export const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${-value}` : "±0");
