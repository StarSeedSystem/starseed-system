/**
 * deducir-pais — deducción de país ISO-3166 alpha-2 desde zona horaria y/o idioma (RAD1217).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO: sin React, sin red, sin `node:*`. Nunca lanza.
 */

const ZONA_A_PAI: Record<string, string> = {
  "America/Argentina/Buenos_Aires": "AR",
  "America/Barbados": "BB",
  "America/Belize": "BZ",
  "America/Cancun": "MX",
  "America/Cayenne": "GY",
  "America/Campo_Grande": "BR",
  "America/Chicago": "US",
  "America/Costa_Rica": "CR",
  "America/Guatemala": "GT",
  "America/Havana": "CU",
  "America/Indiana/Indianapolis": "US",
  "America/Indiana/Marengo": "US",
  "America/Indiana/Petersburg": "US",
  "America/Indiana/Vincennes": "US",
  "America/Jamaica": "JM",
  "America/Managua": "NI",
  "America/Mexico_City": "MX",
  "America/Merida": "MX",
  "America/Monterrey": "MX",
  "America/New_York": "US",
  "America/Panama": "PA",
  "America/Paramaribo": "SR",
  "America/Phoenix": "US",
  "America/Porto_Alegre": "BR",
  "America/Porto_Velho": "BR",
  "America/Rio_Branco": "BR",
  "America/Santiago": "CL",
  "America/Sao_Paulo": "BR",
  "America/St_Juana": "MX",
  "America/Tegucigalpa": "HN",
  "America/Tel_Aviv": "IL",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Europe/London": "GB",
  "Europe/Madrid": "ES",
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Rome": "IT",
  "Europe/Zurich": "CH",
  "Europe/Amsterdam": "NL",
  "Europe/Stockholm": "SE",
  "Europe/Helsinki": "FI",
  "Europe/Prague": "CZ",
  "Europe/Warsaw": "PL",
  "Europe/Vienna": "AT",
  "Europe/Budapest": "HU",
  "Europe/Athens": "GR",
  "Asia/Dubai": "AE",
  "Asia/Riyadh": "SA",
  "Africa/Cairo": "EG",
  "Africa/Johannesburg": "ZA",
  "Australia/Sydney": "AU",
  "Pacific/Auckland": "NZ",
};

const ZONA_A_PAI_ESPANOL: Record<string, string> = {
  "Europe/Madrid": "ES",
  "America/Argentina/Buenos_Aires": "AR",
};

const AMERICA_NORTeamINA = new Set([
  "America/Detroit", "America/Grand_rapids", "America/Indianapolis", "America/Kentucky/Louisville",
  "America/Louisville", "America/Menominee", "America/Miquelon", "America/Montreal",
  "America/Mountain_time", "America/Nassau", "America/New_York", "America/North_Dakota/Beulah",
  "America/North_Dakota/Center", "America/North_Dakota/New_Salem", "America/Ojinaga",
  "America/Panama", "America/Paramaribo", "America/Philadelphia", "America/Sao_Paulo",
  "America/St_Johns", "America/St_Lucia", "America/St_Tomas", "America/St_Vincent",
  "America/Swift_Current", "America/Tegucigalpa", "America/Toronto", "America/Thunder_Bay",
  "America/Tucson", "America/Vancouver", "America/Viqa", "America/Whitehorse",
]);

function deducirPorZona(zona: string): string | undefined {
  return ZONA_A_PAI[zona];
}

function deducirPorZonaEspañol(zona: string): string | undefined {
  if (zona.startsWith("America/")) {
    if (zona === "America/Mexico_City" || zona === "America/Monterrey" || zona === "America/Cancun") {
      return "MX";
    }
    if (zona.includes("Argentina") || zona.includes("Brasil")) {
      return zona.includes("Argentina") ? "AR" : "BR";
    }
    return zona === "America/Chicago" || zona === "America/New_York" ? "US" : undefined;
  }
  return ZONA_A_PAI_ESPANOL[zona];
}

function deducirPorIdioma(zona: string, idiomaBase: string): string | undefined {
  if (!zona.startsWith("America/")) return undefined;
  if (idiomaBase === "es") {
    return "MX";
  }
  return "US";
}

export function deducirPaisDesdeZona(
  zona: string | null | undefined,
  idiomaBase?: string,
): string | undefined {
  if (!zona || typeof zona !== "string") return undefined;
  const z = zona.trim();
  if (!z) return undefined;

  const directo = deducirPorZona(z);
  if (directo) return directo;

  const porEspañol = deducirPorZonaEspañol(z);
  if (porEspañol) return porEspañol;

  if (z.startsWith("America/")) {
    if (AMERICA_NORTeamINA.has(z)) {
      if (idiomaBase === "es") return "MX";
      return "US";
    }
    if (idiomaBase === "es") return "MX";
    return "US";
  }

  const zonaBase = z.split("/")[0];
  if (zonaBase === "Europe") return "ES";
  if (zonaBase === "Asia") {
    if (z.startsWith("Asia/Tokyo") || z.startsWith("Asia/Sapporo") || z.startsWith("Asia/Hiroshima")) {
      return "JP";
    }
    if (z.startsWith("Asia/Seoul") || z.startsWith("Asia/Pyongyang")) {
      return "KR";
    }
    if (z.startsWith("Asia/Dubai") || z.startsWith("Asia/Riyadh")) {
      return "SA";
    }
    if (z.startsWith("Asia/Dhaka")) {
      return "BD";
    }
    if (z.startsWith("Asia/Colombo") || z.startsWith("Asia/Kolkata")) {
      return "IN";
    }
    if (z.startsWith("Asia/Shanghai") || z.startsWith("Asia/Urumqi")) {
      return "CN";
    }
  }
  if (zonaBase === "Africa") {
    if (z.startsWith("Africa/Cairo")) return "EG";
    if (z.startsWith("Africa/Johannesburg")) return "ZA";
    if (z.startsWith("Africa/Lagos")) return "NG";
  }
  if (zonaBase === "Australia") return "AU";
  if (zonaBase === "Pacific") {
    if (z.startsWith("Pacific/Auckland") || z.startsWith("Pacific/Norfolk")) {
      return "NZ";
    }
  }

  return undefined;
}