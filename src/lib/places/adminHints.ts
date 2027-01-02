export type PlaceAdminHints = {
  oblast?: string;
  raion?: string;
};

const OBLAST_RULES: { re: RegExp; id: string }[] = [
  { re: /хмельницьк|хмельн\.?\s*обл/i, id: 'khmelnytskyi' },
  { re: /полтав/i, id: 'poltava' },
  { re: /київськ/i, id: 'kyiv' },
  { re: /дніпропетров|дніпр/i, id: 'dnipro' },
  { re: /сумськ/i, id: 'sumy' },
  { re: /чернігів/i, id: 'chernihiv' },
  { re: /вінниц/i, id: 'vinnytsia' },
  { re: /житомир/i, id: 'zhytomyr' },
  { re: /черкас/i, id: 'cherkasy' },
  { re: /кировоград|кропивниц/i, id: 'kirovohrad' },
  { re: /одес/i, id: 'odesa' },
  { re: /донецьк/i, id: 'donetsk' },
  { re: /львів/i, id: 'lviv' },
  { re: /рівнен/i, id: 'rivne' },
  { re: /волин|луцьк/i, id: 'volyn' },
  { re: /тернопіль/i, id: 'ternopil' },
  { re: /закарпат/i, id: 'zakarpattia' },
  { re: /чернівец/i, id: 'chernivtsi' },
  { re: /миколаїв/i, id: 'mykolaiv' },
  { re: /херсон/i, id: 'kherson' },
  { re: /запоріж/i, id: 'zaporizhzhia' },
];

const RAION_RULES: { re: RegExp; id: string }[] = [
  { re: /летичів/i, id: 'lietychiv' },
  { re: /кременчуц/i, id: 'kremenchuk' },
  { re: /старосиняв/i, id: 'starosyniava' },
  { re: /полтавський\s*р-н|полтавський\s*район/i, id: 'poltava_district' },
];

const DISPLAY_OBLAST: Record<string, RegExp> = {
  khmelnytskyi: /хмельницьк/i,
  poltava: /полтав/i,
  kyiv: /київськ|kyiv oblast/i,
  sumy: /сумськ/i,
  dnipro: /дніпропетров|дніпро/i,
};

const DISPLAY_RAION: Record<string, RegExp> = {
  lietychiv: /летичів|letychiv/i,
  kremenchuk: /кременчуц|kremenchuk/i,
  starosyniava: /старосиняв|starosyniava/i,
  poltava_district: /полтавський|poltava district/i,
};

/** Admin fragments parsed from GEDCOM PLAC (Ukraine). */
export function adminHintsFromPlace(place: string): PlaceAdminHints {
  const hints: PlaceAdminHints = {};
  for (const { re, id } of OBLAST_RULES) {
    if (re.test(place)) {
      hints.oblast = id;
      break;
    }
  }
  for (const { re, id } of RAION_RULES) {
    if (re.test(place)) {
      hints.raion = id;
      break;
    }
  }
  return hints;
}

export function villageStem(place: string): string | null {
  const p = place.trim();
  const m =
    p.match(/^(?:с\.|сіл\.|село|смт)\s*([а-яіїєґ'’-]+)/i) ??
    p.match(/^([а-яіїєґ'’-]+)\s+(?:летичів|кременчуц)/i);
  return m ? m[1]!.toLowerCase() : null;
}

/** Merge oblast/raion from longer PLAC strings that mention the same settlement name. */
export function mergeHintsFromRelatedPlaces(place: string, catalog: string[]): PlaceAdminHints {
  const stem = villageStem(place);
  const own = adminHintsFromPlace(place);
  if (!stem) return own;
  const merged: PlaceAdminHints = { ...own };
  for (const other of catalog) {
    if (other === place) continue;
    if (!other.toLowerCase().includes(stem)) continue;
    const h = adminHintsFromPlace(other);
    if (!merged.oblast && h.oblast) merged.oblast = h.oblast;
    if (!merged.raion && h.raion) merged.raion = h.raion;
  }
  return merged;
}

export function hintsForPlace(place: string, catalog: string[]): PlaceAdminHints {
  const keys = [...new Set([place, ...catalog])];
  const merged: PlaceAdminHints = { ...mergeHintsFromRelatedPlaces(place, keys) };
  for (const p of keys) {
    const h = adminHintsFromPlace(p);
    if (!merged.oblast && h.oblast) merged.oblast = h.oblast;
    if (!merged.raion && h.raion) merged.raion = h.raion;
  }
  return merged;
}

/** Hints for matching admin-1 oblast polygons (ignore district/raion cues). */
export function oblastHints(hints: PlaceAdminHints): PlaceAdminHints {
  return { oblast: hints.oblast };
}

export function scoreNominatimDisplay(displayName: string, hints: PlaceAdminHints): number {
  if (!hints.oblast && !hints.raion) return 0;
  const d = displayName.toLowerCase();
  let score = 0;
  if (hints.oblast) {
    const re = DISPLAY_OBLAST[hints.oblast];
    if (re?.test(d)) score += 10;
    else score -= 15;
  }
  if (hints.raion) {
    const re = DISPLAY_RAION[hints.raion];
    if (re?.test(d)) score += 8;
    else if (hints.raion === 'lietychiv' && /полтав/i.test(d)) score -= 20;
  }
  if (/україн|ukraine/i.test(d)) score += 1;
  return score;
}

export function adminLabelMatchesHints(
  label: string,
  hints: PlaceAdminHints,
  level: 'oblast' | 'raion' = 'oblast'
): boolean {
  const l = label.toLowerCase();
  if (level === 'oblast') {
    if (!hints.oblast) return true;
    const re = DISPLAY_OBLAST[hints.oblast];
    if (re && !re.test(l) && !englishOblastMatch(l, hints.oblast)) return false;
    return true;
  }
  if (!hints.oblast && !hints.raion) return true;
  if (hints.oblast) {
    const re = DISPLAY_OBLAST[hints.oblast];
    if (re && !re.test(l) && !englishOblastMatch(l, hints.oblast)) return false;
  }
  if (hints.raion) {
    const re = DISPLAY_RAION[hints.raion];
    if (re && !re.test(l)) return false;
  }
  return true;
}

function englishOblastMatch(label: string, oblastId: string): boolean {
  const map: Record<string, string> = {
    khmelnytskyi: 'khmelnytskyi',
    poltava: 'poltava',
  };
  const en = map[oblastId];
  return en ? label.includes(en) : false;
}

export function geocodeQueryWithHints(place: string, hints: PlaceAdminHints): string {
  const base = geocodeQueryForPlaceRaw(place);
  const stem = villageStem(place);
  if (!stem || (hints.oblast == null && hints.raion == null)) return base;
  const parts: string[] = [stem];
  if (hints.raion === 'lietychiv') parts.push('Летичівський район');
  if (hints.raion === 'kremenchuk') parts.push('Кременчуцький район');
  if (hints.raion === 'starosyniava') parts.push('Старосинявський район');
  if (hints.oblast === 'khmelnytskyi') parts.push('Хмельницька область');
  if (hints.oblast === 'poltava') parts.push('Полтавська область');
  parts.push('Україна');
  return parts.join(', ');
}

const NON_UA_GEOCODE =
  /^рф\b|\(\?ростов\)|ростов|росі[яї]|россия|архангельск|архангельськ|санкт-петербург|петербург|ленінград|ленинград|пискар|england|russia/i;

export function isNonUkraineGeocodePlace(place: string): boolean {
  return NON_UA_GEOCODE.test(place.trim());
}

function geocodeQueryForPlaceRaw(place: string): string {
  const p = place.trim();
  if (!p) return p;
  if (NON_UA_GEOCODE.test(p)) {
    return p.replace(/\s+/g, ' ');
  }
  if (/[а-яіїєґ]/i.test(p) && !/україн/i.test(p)) {
    return `${p}, Україна`;
  }
  return p;
}
