/** Route param shapes (kept out of handler files per the types-in-types.ts rule). */
export interface SectionParams {
  id: string;
}

/** The canvas a section is on; needed when two canvases have a section with the same id. */
export interface SectionQuery {
  canvas?: string;
}

export interface ErrorBody {
  error: string;
  message: string;
  statusCode: number;
}
