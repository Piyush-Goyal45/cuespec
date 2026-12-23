/** Route param shapes (kept out of handler files per the types-in-types.ts rule). */
export interface SectionParams {
  id: string;
}

export interface ErrorBody {
  error: string;
  message: string;
  statusCode: number;
}
