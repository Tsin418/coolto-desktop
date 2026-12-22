/** Outlook writes Windows zone names into invitations. Source: Unicode CLDR windowsZones, territory 001. */
const ZONES: Record<string, string> = {
  "utc": "UTC", "greenwich standard time": "Atlantic/Reykjavik", "gmt standard time": "Europe/London",
  "w. europe standard time": "Europe/Berlin", "central europe standard time": "Europe/Budapest",
  "romance standard time": "Europe/Paris", "central european standard time": "Europe/Warsaw",
  "e. europe standard time": "Europe/Chisinau", "gtb standard time": "Europe/Bucharest",
  "fle standard time": "Europe/Kiev", "turkey standard time": "Europe/Istanbul",
  "israel standard time": "Asia/Jerusalem", "south africa standard time": "Africa/Johannesburg",
  "egypt standard time": "Africa/Cairo", "russian standard time": "Europe/Moscow",
  "arab standard time": "Asia/Riyadh", "arabian standard time": "Asia/Dubai",
  "iran standard time": "Asia/Tehran", "pakistan standard time": "Asia/Karachi",
  "west asia standard time": "Asia/Tashkent", "central asia standard time": "Asia/Bishkek",
  "india standard time": "Asia/Calcutta", "sri lanka standard time": "Asia/Colombo",
  "nepal standard time": "Asia/Katmandu", "bangladesh standard time": "Asia/Dhaka",
  "myanmar standard time": "Asia/Rangoon", "se asia standard time": "Asia/Bangkok",
  "china standard time": "Asia/Shanghai", "singapore standard time": "Asia/Singapore",
  "taipei standard time": "Asia/Taipei", "w. australia standard time": "Australia/Perth",
  "ulaanbaatar standard time": "Asia/Ulaanbaatar", "north asia standard time": "Asia/Krasnoyarsk",
  "tokyo standard time": "Asia/Tokyo", "korea standard time": "Asia/Seoul",
  "cen. australia standard time": "Australia/Adelaide", "aus central standard time": "Australia/Darwin",
  "e. australia standard time": "Australia/Brisbane", "aus eastern standard time": "Australia/Sydney",
  "tasmania standard time": "Australia/Hobart", "new zealand standard time": "Pacific/Auckland",
  "vladivostok standard time": "Asia/Vladivostok", "hawaiian standard time": "Pacific/Honolulu",
  "alaskan standard time": "America/Anchorage", "pacific standard time": "America/Los_Angeles",
  "us mountain standard time": "America/Phoenix", "mountain standard time": "America/Denver",
  "central standard time": "America/Chicago", "canada central standard time": "America/Regina",
  "central standard time (mexico)": "America/Mexico_City", "eastern standard time": "America/New_York",
  "us eastern standard time": "America/Indianapolis", "sa pacific standard time": "America/Bogota",
  "atlantic standard time": "America/Halifax", "pacific sa standard time": "America/Santiago",
  "newfoundland standard time": "America/St_Johns", "argentina standard time": "America/Buenos_Aires",
  "e. south america standard time": "America/Sao_Paulo",
};

export function windowsTimeZone(name: string): string | undefined {
  return ZONES[name.trim().toLowerCase()];
}
