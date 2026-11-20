import { ValueTransformer } from 'typeorm';

/**
 * Postgres `numeric` columns keep money exact (no floating-point drift in storage),
 * but the `pg` driver returns them as strings. This converts them to numbers
 * when reading and leaves them alone when writing.
 */
export const numericTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | null) => (value === null || value === undefined ? value : Number(value)),
};
