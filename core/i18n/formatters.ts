/**
 * Regional localization formatters for Currency, Numbers (Indian Lakhs/Crores vs Western), and Dates.
 */

/**
 * Formats a number according to the Indian Numbering System (Lakhs, Crores).
 * e.g. 100000 -> "1,00,000", 12345678 -> "1,23,45,678"
 */
export function formatIndianNumber(val: number | string, decimals: number = 2): string {
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num)) return String(val);

  const parts = num.toFixed(decimals).split('.');
  let integerPart = parts[0];
  const decimalPart = parts[1];

  const isNegative = integerPart.startsWith('-');
  if (isNegative) integerPart = integerPart.slice(1);

  if (integerPart.length <= 3) {
    return (isNegative ? '-' : '') + integerPart + (decimals > 0 ? '.' + decimalPart : '');
  }

  // The last 3 digits
  const last3 = integerPart.slice(-3);
  const remaining = integerPart.slice(0, -3);

  // Group remaining digits by 2s from right to left
  const groupedRemaining = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');

  const formatted = groupedRemaining + ',' + last3 + (decimals > 0 ? '.' + decimalPart : '');
  return isNegative ? '-' + formatted : formatted;
}

/**
 * Formats currency amount based on currency code and locale
 */
export function formatCurrency(
  amount: number | string,
  currencyCode: string = 'INR',
  locale: string = 'en-IN'
): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return String(amount);

  if (currencyCode === 'INR') {
    return '₹ ' + formatIndianNumber(num, 2);
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode
    }).format(num);
  } catch {
    return `${currencyCode} ${num.toFixed(2)}`;
  }
}

/**
 * Formats date and time adhering to timezone and locale
 */
export function formatDateTime(
  dateInput: Date | string | number,
  timezone: string = 'Asia/Kolkata',
  locale: string = 'en-IN'
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(date.getTime())) return String(dateInput);

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(date);
  } catch {
    return date.toISOString();
  }
}
