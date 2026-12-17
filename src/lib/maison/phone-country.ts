/** Country of a phone number, from the calling code. Local Iranian mobiles are recognised too. */
const PREFIXES: [string, string][] = [
  ["971", "United Arab Emirates"],
  ["966", "Saudi Arabia"],
  ["964", "Iraq"],
  ["962", "Jordan"],
  ["961", "Lebanon"],
  ["358", "Finland"],
  ["98", "Iran"],
  ["93", "Afghanistan"],
  ["92", "Pakistan"],
  ["91", "India"],
  ["90", "Turkey"],
  ["86", "China"],
  ["82", "South Korea"],
  ["81", "Japan"],
  ["64", "New Zealand"],
  ["61", "Australia"],
  ["55", "Brazil"],
  ["52", "Mexico"],
  ["49", "Germany"],
  ["48", "Poland"],
  ["47", "Norway"],
  ["46", "Sweden"],
  ["45", "Denmark"],
  ["44", "United Kingdom"],
  ["43", "Austria"],
  ["41", "Switzerland"],
  ["39", "Italy"],
  ["34", "Spain"],
  ["33", "France"],
  ["32", "Belgium"],
  ["31", "Netherlands"],
  ["27", "South Africa"],
  ["20", "Egypt"],
  ["7", "Russia / Kazakhstan"],
  ["1", "United States / Canada"],
];

export function phoneCountry(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (/^09\d{9}$/.test(digits) || /^9\d{9}$/.test(digits)) return "Iran";
  const intl = digits.startsWith("00") ? digits.slice(2) : digits;
  if (intl.length < 8) return null;
  for (const [code, name] of PREFIXES) {
    if (intl.startsWith(code) && intl.length >= code.length + 6) return name;
  }
  return null;
}
