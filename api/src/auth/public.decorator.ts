import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:isPublic';

/** Lets an operation (or every operation of a resolver class) run without a session. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
