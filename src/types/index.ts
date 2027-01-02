export type PersonId = string;
export type LinkId = string;

export type Gender = 'male' | 'female';

export interface Person {
  id: PersonId;
  firstName: string;
  lastName: string;
  /** Name suffix such as Jr or III */
  nameSuffix?: string;
  birthDate?: string;
  deathDate?: string;
  notes?: string;
  gender?: Gender;
  /** Data URL of a locally stored photo */
  photoDataUrl?: string;
  /** GEDCOM INDI xref (e.g. I30) when imported from a GED file */
  gedcomXref?: string;
}

export interface ParentChildLink {
  id: LinkId;
  parentId: PersonId;
  childId: PersonId;
}

export interface Partnership {
  id: LinkId;
  aId: PersonId;
  bId: PersonId;
}

/** A dated fact imported from GEDCOM (birth, marriage, burial, etc.) */
export interface FamilyEvent {
  id: string;
  /** GEDCOM event tag, e.g. BIRT, DEAT, MARR, BURI */
  type: string;
  date?: string;
  place?: string;
  /** WGS84 from GEDCOM LATI/LONG when present */
  lat?: number;
  lng?: number;
  /** EVEN type, occupation title, or other level-1 value */
  description?: string;
  personIds: PersonId[];
}

/** Normalized tree — persons by id; relationships in separate lists */
export interface TreeState {
  persons: Record<PersonId, Person>;
  parentChild: ParentChildLink[];
  partnerships: Partnership[];
  events: FamilyEvent[];
}

export const emptyTree = (): TreeState => ({
  persons: {},
  parentChild: [],
  partnerships: [],
  events: [],
});
