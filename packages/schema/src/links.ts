import { z } from 'zod';

/**
 * links.json — lines a person drew between cards of DIFFERENT sections. A section's file can only hold lines between its
 * own cards, so these live beside the manifest. They are for reading the map: no test, plan or checker looks at them.
 */
export const linkSchema = z
  .object({
    id: z.string().min(1),
    canvas: z.string().optional(),
    /** "<section>/<card id>" */
    source: z.string().regex(/^[^/]+\/[^/]+$/),
    target: z.string().regex(/^[^/]+\/[^/]+$/),
    label: z.string().optional(),
  })
  .loose();
export const linksSchema = z.object({ links: z.array(linkSchema) }).loose();

export interface Link {
  id: string;
  canvas?: string;
  source: string;
  target: string;
  label?: string;
}

/**
 * The section that holds cards belonging to no section. It has a file like any other, but the canvas draws its cards
 * without a box or a name, and the tools leave it out.
 */
export const LOOSE_SECTION = 'loose-cards';
