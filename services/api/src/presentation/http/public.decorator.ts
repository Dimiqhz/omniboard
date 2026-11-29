import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = Symbol('IS_PUBLIC');

/** Opts a route out of authentication; every route is private unless it carries this marker. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
