export const preferredCurrencies = ['USD', 'VND', 'KRW'];
export const currencies = [...preferredCurrencies, ...Intl.supportedValuesOf('currency').filter(code => !preferredCurrencies.includes(code))];
const names = new Intl.DisplayNames('en', { type: 'currency' });
export const currencyName = (code: string) => names.of(code) ?? code;
const decimalPlaces = new Map<string, number>();
export const currencyDecimals = (code: string) => {
 let digits = decimalPlaces.get(code);
 if (digits === undefined) {
  digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  decimalPlaces.set(code, digits);
 }
 return digits;
};
