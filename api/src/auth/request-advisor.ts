// Adds the field AuthGuard sets on the express request. Imported for its types by the files that use it.
declare module 'express-serve-static-core' {
  interface Request {
    /** Id of the signed-in advisor, set by AuthGuard for a request with a valid session. */
    advisorId?: string;
  }
}

export {};
