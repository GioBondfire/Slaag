import { identitySchema } from "@slaag/db";

/** Better Auth's models by the names its configuration uses; the tables are ours (packages/db). */
export const providerTables = {
  signInProfile: identitySchema.signInProfile,
  signInMethod: identitySchema.signInMethod,
  signIn: identitySchema.signIn,
  verification: identitySchema.verification,
  rateLimit: identitySchema.rateLimit,
};
