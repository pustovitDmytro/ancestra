/**
 * Minimal GEDCOM 5.5 subset parser and exporter.
 */

import { createId } from '@/lib/id';
import { isGedcomEventTag } from '@/lib/familyEvents';
import type { FamilyEvent, Person, TreeState } from '@/types';
import { emptyTree } from '@/types';
import { decodeAnsel } from './ansel';

interface GedLine {
  level: number;
  tag: string;
  value: string;
  pointer?: string;
}

type ParsedEvent = {
  type: string;
  date?: string;
  place?: string;
  description?: string;
  lat?: number;
  lng?: number;
};

function parseGedcomCoord(tag: 'LATI' | 'LONG', value: string): number | undefined {
  const v = value.trim().replace(',', '.');
  const m = v.match(/^([NSWE])?\s*(-?\d+(?:\.\d+)?)/i);
  if (!m) return undefined;
  const num = Number(m[2]);
  if (!Number.isFinite(num)) return undefined;
  const hemi = m[1]?.toUpperCase();
  if (tag === 'LATI') {
    if (hemi === 'S') return -Math.abs(num);
    return Math.abs(num);
  }
  if (hemi === 'W') return -Math.abs(num);
  return Math.abs(num);
}

/** A physical line split into its structure and the offset where the value starts */
interface Token {
  level: number;
  tag: string;
  pointer?: string;
  valueStart: number;
}

/** GEDCOM: `0 @I1@ INDI` or `1 NAME John /Doe/`; the value keeps its spaces for CONC */
function tokenize(line: string): Token | null {
  const m = line.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)/);
  if (!m) return null;
  const end = m[0].length;
  return {
    level: Number(m[1]),
    pointer: m[2],
    tag: m[3]!,
    valueStart: line[end] === ' ' ? end + 1 : end,
  };
}

const LINE_BREAK = /\r\n|\r|\n/;

/** Join CONC/CONT onto the line they continue, then trim the whole value */
function mergeLines<V>(
  tokens: Array<{ token: Token; value: V }>,
  concat: (a: V, b: V) => V,
  newline: V,
  finish: (v: V) => string
): GedLine[] {
  const merged: Array<{ token: Token; value: V }> = [];
  for (const item of tokens) {
    const { tag } = item.token;
    const target = merged[merged.length - 1];
    if ((tag === 'CONC' || tag === 'CONT') && target && target.token.level < item.token.level) {
      target.value = concat(
        tag === 'CONT' ? concat(target.value, newline) : target.value,
        item.value
      );
      continue;
    }
    merged.push({ token: item.token, value: item.value });
  }
  return merged.map(({ token, value }) => ({
    level: token.level,
    tag: token.tag,
    pointer: token.pointer,
    value: finish(value).trim(),
  }));
}

function linesFromText(text: string): GedLine[] {
  const tokens: Array<{ token: Token; value: string }> = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(LINE_BREAK)) {
    const token = tokenize(raw);
    if (token) tokens.push({ token, value: raw.slice(token.valueStart) });
  }
  return mergeLines(
    tokens,
    (a, b) => a + b,
    '\n',
    (v) => v
  );
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** Pick a decoder from the header's CHAR (and its VERS, which some writers use for the code page) */
function decoderFor(header: string, bytes: Uint8Array): (b: Uint8Array) => string {
  const charMatch = header.match(/^\s*1\s+CHAR\s+(\S+)(?:[^\n\r]*[\r\n]+\s*2\s+VERS\s+(\S+))?/m);
  const charset = charMatch?.[1]?.toUpperCase() ?? '';
  const version = charMatch?.[2] ?? '';
  const text = (label: string) => {
    const d = new TextDecoder(label);
    return (b: Uint8Array) => d.decode(b);
  };
  if (charset === 'ANSEL') return decodeAnsel;
  if (charset === 'UNICODE') return text('utf-16le');
  if (/1251/.test(charset) || (charset === 'ANSI' && /1251/.test(version)))
    return text('windows-1251');
  if (charset === 'ANSI' || /1252|LATIN/.test(charset)) return text('windows-1252');
  if (charset === 'UTF-8' || charset === 'UTF8' || charset === 'ASCII') return text('utf-8');
  if (charset) {
    try {
      return text(charset.toLowerCase());
    } catch {
      return text('utf-8');
    }
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text('utf-8');
  } catch {
    return text('windows-1252');
  }
}

function linesFromBytes(bytes: Uint8Array): GedLine[] {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return linesFromText(new TextDecoder('utf-8').decode(bytes.subarray(3)));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return linesFromText(new TextDecoder('utf-16le').decode(bytes));
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return linesFromText(new TextDecoder('utf-16be').decode(bytes));

  // latin1 maps every byte to one char, so string offsets are byte offsets.
  const latin = new TextDecoder('latin1').decode(bytes);
  const headerEnd = latin.search(/[\r\n]\s*0\s+(?!HEAD)/);
  const decode = decoderFor(latin.slice(0, headerEnd === -1 ? 4096 : headerEnd), bytes);

  // Join continuations as bytes: writers split multibyte characters across CONC lines.
  const tokens: Array<{ token: Token; value: Uint8Array }> = [];
  let offset = 0;
  for (const raw of latin.split(/(\r\n|\r|\n)/)) {
    if (!LINE_BREAK.test(raw)) {
      const token = tokenize(raw);
      if (token)
        tokens.push({
          token,
          value: bytes.subarray(offset + token.valueStart, offset + raw.length),
        });
    }
    offset += raw.length;
  }
  return mergeLines(tokens, concatBytes, new Uint8Array([0x0a]), decode);
}

function parseName(value: string): { first: string; last: string; suffix?: string } {
  const m = value.match(/^([^/]*)\/([^/]*)\/?(.*)$/);
  if (m) {
    const suffix = m[3]!.trim();
    return {
      first: m[1]!.trim(),
      last: m[2]!.trim(),
      ...(suffix ? { suffix } : {}),
    };
  }
  const bits = value.trim().split(/\s+/);
  if (bits.length <= 1) return { first: bits[0] ?? '', last: '' };
  return { first: bits.slice(0, -1).join(' '), last: bits[bits.length - 1] ?? '' };
}

type IndiBlock = {
  xref: string;
  name?: string;
  birth?: string;
  death?: string;
  sex?: string;
  famc: string[];
  fams: string[];
  notes: string[];
  events: ParsedEvent[];
};

type FamBlock = {
  xref: string;
  husband?: string;
  wife?: string;
  children: string[];
  events: ParsedEvent[];
};

function applyEventField(event: ParsedEvent, tag: string, value: string): void {
  if (tag === 'DATE') event.date = value;
  else if (tag === 'PLAC') event.place = value;
  else if (tag === 'TYPE') event.description = value;
  else if (tag === 'LATI') {
    const lat = parseGedcomCoord('LATI', value);
    if (lat != null) event.lat = lat;
  } else if (tag === 'LONG') {
    const lng = parseGedcomCoord('LONG', value);
    if (lng != null) event.lng = lng;
  }
}

function readBlocks(lines: GedLine[]): {
  indi: IndiBlock[];
  fam: FamBlock[];
  notes: Map<string, string>;
} {
  const indi: IndiBlock[] = [];
  const fam: FamBlock[] = [];
  const notes = new Map<string, string>();
  let i = 0;
  while (i < lines.length) {
    const L = lines[i];
    if (L.level !== 0) {
      i++;
      continue;
    }
    if (L.tag === 'NOTE' && L.pointer) {
      notes.set(L.pointer, L.value);
      i++;
      continue;
    }
    if (L.tag === 'INDI' && L.pointer) {
      const block: IndiBlock = { xref: L.pointer, famc: [], fams: [], notes: [], events: [] };
      i++;
      let pending: ParsedEvent | null = null;
      while (i < lines.length && lines[i].level > 0) {
        const ln = lines[i];
        if (ln.level === 1) {
          pending = null;
          if (ln.tag === 'NAME') block.name ??= ln.value;
          else if (ln.tag === 'SEX') block.sex = ln.value;
          else if (ln.tag === 'FAMC' && ln.value.startsWith('@')) block.famc.push(ln.value);
          else if (ln.tag === 'FAMS' && ln.value.startsWith('@')) block.fams.push(ln.value);
          else if (ln.tag === 'NOTE' && ln.value) block.notes.push(ln.value);
          else if (isGedcomEventTag(ln.tag)) {
            const raw = ln.value?.trim();
            pending = {
              type: ln.tag,
              description: raw && raw !== 'Y' && raw !== 'N' ? raw : undefined,
            };
            block.events.push(pending);
          }
        } else if (pending && ln.level === 2) {
          applyEventField(pending, ln.tag, ln.value);
          if (ln.tag === 'DATE' && ln.value) {
            if (pending.type === 'BIRT') block.birth ??= ln.value;
            else if (pending.type === 'DEAT') block.death ??= ln.value;
          }
        } else if (pending && ln.level === 3) {
          applyEventField(pending, ln.tag, ln.value);
        }
        i++;
      }
      indi.push(block);
      continue;
    }
    if (L.tag === 'FAM' && L.pointer) {
      const block: FamBlock = { xref: L.pointer, children: [], events: [] };
      i++;
      let pending: ParsedEvent | null = null;
      while (i < lines.length && lines[i].level > 0) {
        const ln = lines[i];
        if (ln.level === 1) {
          if (ln.tag === 'HUSB' && ln.value.startsWith('@')) block.husband = ln.value;
          else if (ln.tag === 'WIFE' && ln.value.startsWith('@')) block.wife = ln.value;
          else if (ln.tag === 'CHIL' && ln.value.startsWith('@')) block.children.push(ln.value);
          else if (isGedcomEventTag(ln.tag)) {
            const raw = ln.value?.trim();
            pending = {
              type: ln.tag,
              description: raw && raw !== 'Y' && raw !== 'N' ? raw : undefined,
            };
            block.events.push(pending);
          } else {
            pending = null;
          }
        } else if (pending && ln.level === 2) {
          applyEventField(pending, ln.tag, ln.value);
        } else if (pending && ln.level === 3) {
          applyEventField(pending, ln.tag, ln.value);
        }
        i++;
      }
      fam.push(block);
      continue;
    }
    i++;
  }
  return { indi, fam, notes };
}

function xrefKey(x: string): string {
  return x.replace(/^@|@$/g, '');
}

/** Parse GEDCOM text, or raw file bytes so the header's CHAR decides the encoding */
export function parseGedcom(input: string | Uint8Array | ArrayBuffer): TreeState {
  const lines =
    typeof input === 'string'
      ? linesFromText(input)
      : linesFromBytes(input instanceof Uint8Array ? input : new Uint8Array(input));
  const { indi, fam, notes } = readBlocks(lines);

  const tree = emptyTree();
  const xrefToId = new Map<string, string>();

  for (const ib of indi) {
    const k = xrefKey(ib.xref);
    const id = createId('p');
    xrefToId.set(k, id);
    const { first, last, suffix } = ib.name
      ? parseName(ib.name)
      : { first: '', last: '', suffix: undefined };
    const sex = ib.sex?.trim().toUpperCase();
    const noteText = ib.notes
      .map((n) => (/^@[^@]+@$/.test(n) ? (notes.get(n) ?? '') : n))
      .filter(Boolean)
      .join('\n\n');
    const person: Person = {
      id,
      gedcomXref: k,
      firstName: first,
      lastName: last,
      birthDate: ib.birth,
      deathDate: ib.death,
      gender: sex === 'M' ? 'male' : sex === 'F' ? 'female' : undefined,
    };
    if (suffix) person.nameSuffix = suffix;
    if (noteText) person.notes = noteText;
    tree.persons[id] = person;
  }

  const linked = new Set<string>();
  const linkParent = (parentId: string, childId: string) => {
    const key = `${parentId}|${childId}`;
    if (linked.has(key) || parentId === childId) return;
    linked.add(key);
    tree.parentChild.push({ id: createId('pc'), parentId, childId });
  };

  for (const fb of fam) {
    const hk = fb.husband ? xrefKey(fb.husband) : '';
    const wk = fb.wife ? xrefKey(fb.wife) : '';
    const hid = hk ? xrefToId.get(hk) : undefined;
    const wid = wk ? xrefToId.get(wk) : undefined;
    if (hid && wid) {
      const exists = tree.partnerships.some(
        (p) => (p.aId === hid && p.bId === wid) || (p.aId === wid && p.bId === hid)
      );
      if (!exists) {
        tree.partnerships.push({ id: createId('ps'), aId: hid, bId: wid });
      }
    }
    for (const ch of fb.children) {
      const ck = xrefKey(ch);
      const cid = xrefToId.get(ck);
      if (!cid) continue;
      for (const pid of [hid, wid]) {
        if (pid) linkParent(pid, cid);
      }
    }
  }

  const famByXref = new Map(fam.map((f) => [xrefKey(f.xref), f]));
  for (const ib of indi) {
    const cid = xrefToId.get(xrefKey(ib.xref));
    if (!cid) continue;
    for (const famc of ib.famc) {
      const famBlock = famByXref.get(xrefKey(famc));
      if (!famBlock) continue;
      for (const parentXref of [famBlock.husband, famBlock.wife]) {
        const pid = parentXref ? xrefToId.get(xrefKey(parentXref)) : undefined;
        if (pid) linkParent(pid, cid);
      }
    }
  }

  for (const ib of indi) {
    const pid = xrefToId.get(xrefKey(ib.xref));
    if (!pid) continue;
    for (const ev of ib.events) {
      tree.events.push({
        id: createId('ev'),
        type: ev.type,
        date: ev.date,
        place: ev.place,
        description: ev.description,
        lat: ev.lat,
        lng: ev.lng,
        personIds: [pid],
      });
    }
  }

  for (const fb of fam) {
    const personIds: string[] = [];
    if (fb.husband) {
      const id = xrefToId.get(xrefKey(fb.husband));
      if (id) personIds.push(id);
    }
    if (fb.wife) {
      const id = xrefToId.get(xrefKey(fb.wife));
      if (id) personIds.push(id);
    }
    for (const ev of fb.events) {
      tree.events.push({
        id: createId('ev'),
        type: ev.type,
        date: ev.date,
        place: ev.place,
        description: ev.description,
        lat: ev.lat,
        lng: ev.lng,
        personIds,
      });
    }
  }

  return tree;
}

let gedcomSerial = 1;
function nextIndiXref(): string {
  return `@I${gedcomSerial++}@`;
}
function nextFamXref(): string {
  return `@F${gedcomSerial++}@`;
}

/** Tags that only make sense on a FAM record */
const FAMILY_EVENT_TAGS = new Set(['ANUL', 'DIV', 'DIVF', 'ENGA', 'MARB', 'MARC', 'MARR']);
/** Tags whose level-1 value is the event's descriptor rather than `Y` */
const VALUE_EVENT_TAGS = new Set(['CAST', 'EDUC', 'OCCU', 'RELI']);

/** GEDCOM values are single-line */
function oneLine(value?: string): string {
  return value?.replace(/\s*[\r\n]+\s*/g, ' ').trim() ?? '';
}

function eventLines(event: FamilyEvent): string[] {
  const valued = VALUE_EVENT_TAGS.has(event.type);
  const description = oneLine(event.description);
  const date = oneLine(event.date);
  const place = oneLine(event.place);
  const empty = !date && !place && !description;
  const value = valued ? description : empty ? 'Y' : '';
  const out = [`1 ${event.type}${value ? ` ${value}` : ''}`];
  if (!valued && description) out.push(`2 TYPE ${description}`);
  if (date) out.push(`2 DATE ${date}`);
  if (place) out.push(`2 PLAC ${place}`);
  return out;
}

/** GEDCOM lines stay under 255 characters; long text continues on CONC */
const MAX_VALUE = 200;

/** Cut a long line where neither side has a space at the cut: readers trim CONC values */
function splitLong(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > MAX_VALUE) {
    let cut = MAX_VALUE;
    while (cut > 1 && (rest[cut - 1] === ' ' || rest[cut] === ' ')) cut--;
    if (cut <= 1) cut = MAX_VALUE;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  parts.push(rest);
  return parts;
}

/** Multi-line text as `<level> <tag>` plus CONT for line breaks and CONC for long lines */
function textLines(level: number, tag: string, text: string): string[] {
  const out: string[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, i) => {
    splitLong(line).forEach((part, j) => {
      const head =
        i === 0 && j === 0 ? `${level} ${tag}` : `${level + 1} ${j === 0 ? 'CONT' : 'CONC'}`;
      out.push(part ? `${head} ${part}` : head);
    });
  });
  return out;
}

function nameValue(p: Person): string {
  const suffix = p.nameSuffix?.trim();
  const base = `${p.firstName.trim()} /${p.lastName.trim()}/`.trim();
  return suffix ? `${base} ${suffix}` : base;
}

/** Export TreeState to a basic, valid GEDCOM file */
export function exportGedcom(tree: TreeState): string {
  gedcomSerial = 1;
  const idToXref = new Map<string, string>();
  for (const id of Object.keys(tree.persons)) {
    idToXref.set(id, nextIndiXref());
  }

  const pairKey = (a: string, b: string) => [a, b].sort().join('|');
  const famLines = new Map<string, string[]>();
  const famXrefByPair = new Map<string, string>();
  const soloFam = new Map<string, string>();
  const famsOf = new Map<string, string[]>();
  const famcOf = new Map<string, string[]>();
  const addTo = (map: Map<string, string[]>, id: string, fx: string) =>
    map.set(id, [...(map.get(id) ?? []), fx]);

  const openFam = (spouses: string[]): string => {
    const fx = nextFamXref();
    const lines: string[] = [];
    // HUSB/WIFE follow gender; a pair of the same or unknown gender keeps its order.
    const [a, b] = spouses;
    const aWife =
      !!a && tree.persons[a]?.gender === 'female' && (!b || tree.persons[b]?.gender !== 'female');
    const roles = b ? (aWife ? ['WIFE', 'HUSB'] : ['HUSB', 'WIFE']) : [aWife ? 'WIFE' : 'HUSB'];
    const ordered = spouses
      .map((id, i) => ({ id, role: roles[i]! }))
      .sort((x, y) => x.role.localeCompare(y.role));
    for (const { id, role } of ordered) {
      lines.push(`1 ${role} ${idToXref.get(id)}`);
      addTo(famsOf, id, fx);
    }
    famLines.set(fx, lines);
    return fx;
  };

  for (const pr of tree.partnerships) {
    if (!idToXref.has(pr.aId) || !idToXref.has(pr.bId)) continue;
    const fx = openFam([pr.aId, pr.bId]);
    famXrefByPair.set(pairKey(pr.aId, pr.bId), fx);
  }

  /** One-parent FAM: re-import links the child without inventing a partnership */
  const soloFamOf = (personId: string): string => {
    let fx = soloFam.get(personId);
    if (!fx) {
      fx = openFam([personId]);
      soloFam.set(personId, fx);
    }
    return fx;
  };

  const parentsByChild = new Map<string, string[]>();
  for (const pc of tree.parentChild) {
    if (!idToXref.has(pc.parentId) || !idToXref.has(pc.childId)) continue;
    const parents = parentsByChild.get(pc.childId) ?? [];
    if (!parents.includes(pc.parentId)) parents.push(pc.parentId);
    parentsByChild.set(pc.childId, parents);
  }
  for (const [childId, parents] of parentsByChild) {
    const fams = new Set<string>();
    const covered = new Set<string>();
    for (let i = 0; i < parents.length; i++) {
      for (let j = i + 1; j < parents.length; j++) {
        const fx = famXrefByPair.get(pairKey(parents[i]!, parents[j]!));
        if (!fx || covered.has(parents[i]!) || covered.has(parents[j]!)) continue;
        fams.add(fx);
        covered.add(parents[i]!).add(parents[j]!);
      }
    }
    for (const p of parents) if (!covered.has(p)) fams.add(soloFamOf(p));
    for (const fx of fams) {
      famLines.get(fx)!.push(`1 CHIL ${idToXref.get(childId)}`);
      addTo(famcOf, childId, fx);
    }
  }

  const indiEvents = new Map<string, FamilyEvent[]>();
  const addIndiEvent = (personId: string, event: FamilyEvent) =>
    indiEvents.set(personId, [...(indiEvents.get(personId) ?? []), event]);
  for (const event of tree.events ?? []) {
    const ids = event.personIds.filter((id) => idToXref.has(id));
    if (ids.length === 0) continue;
    const pairFam = ids.length === 2 ? famXrefByPair.get(pairKey(ids[0]!, ids[1]!)) : undefined;
    if (pairFam) famLines.get(pairFam)!.push(...eventLines(event));
    else if (FAMILY_EVENT_TAGS.has(event.type)) {
      // Without a partnership a shared FAM would turn into one on re-import.
      for (const id of ids) famLines.get(soloFamOf(id))!.push(...eventLines(event));
    } else {
      for (const id of ids) addIndiEvent(id, event);
    }
  }

  const out: string[] = [
    '0 HEAD',
    '1 GEDC',
    '2 VERS 5.5.1',
    '2 FORM LINEAGE-LINKED',
    '1 CHAR UTF-8',
    '1 SOUR ANCESTRA',
    '1 DEST ANY',
    '1 SUBM @SUBM1@',
    '0 @SUBM1@ SUBM',
    '1 NAME Ancestra',
  ];

  for (const p of Object.values(tree.persons)) {
    const xr = idToXref.get(p.id);
    if (!xr) continue;
    out.push(`0 ${xr} INDI`);
    out.push(`1 NAME ${nameValue(p)}`);
    if (p.gender === 'male') out.push('1 SEX M');
    else if (p.gender === 'female') out.push('1 SEX F');
    const events = indiEvents.get(p.id) ?? [];
    if (p.birthDate && !events.some((e) => e.type === 'BIRT')) {
      out.push('1 BIRT');
      out.push(`2 DATE ${p.birthDate}`);
    }
    if (p.deathDate && !events.some((e) => e.type === 'DEAT')) {
      out.push('1 DEAT');
      out.push(`2 DATE ${p.deathDate}`);
    }
    for (const event of events) out.push(...eventLines(event));
    for (const fx of famcOf.get(p.id) ?? []) out.push(`1 FAMC ${fx}`);
    for (const fx of famsOf.get(p.id) ?? []) out.push(`1 FAMS ${fx}`);
    if (p.notes?.trim()) out.push(...textLines(1, 'NOTE', p.notes.trim()));
  }

  for (const [fx, lines] of famLines) {
    out.push(`0 ${fx} FAM`, ...lines);
  }

  out.push('0 TRLR');
  return out.join('\n');
}
