import argon2 from "argon2";

/**
 * Argon2id parameters follow the current OWASP minimum recommendation
 * (19 MiB memory, 2 iterations, 1 degree of parallelism).
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * Non-secret dummy hash used to keep invalid-user login timing close to a real
 * verification. This value is intentionally public and can never authenticate.
 */
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$giR08LB3ghEDGXcqBruQwA$mmEnJgAA0f072yXVrsjqkCDO2LBt0CL4AhxqPDntomg";

export const hashPassword = (password: string): Promise<string> => argon2.hash(password, ARGON2_OPTIONS);

export const verifyPassword = async (passwordHash: string | undefined, password: string): Promise<boolean> => {
  if (!passwordHash) {
    // Perform equivalent work so callers do not leak account existence by timing.
    await verifyDummyPassword(password);
    return false;
  }

  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    // Malformed/unknown hash must fail closed.
    return false;
  }
};

export const verifyDummyPassword = async (password: string): Promise<void> => {
  try {
    await argon2.verify(DUMMY_PASSWORD_HASH, password);
  } catch {
    // Intentionally ignored: this path only exists for timing equalization.
  }
};
