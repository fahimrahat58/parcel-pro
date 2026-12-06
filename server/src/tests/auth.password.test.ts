import { describe, expect, it } from "vitest";
import { hashPassword, verifyDummyPassword, verifyPassword } from "../utils/password";

describe("P3-D password hashing (Argon2id)", () => {
  it("hashes with Argon2id and verifies the original password", async () => {
    const password = "CorrectHorseBatteryStaple1";
    const hash = await hashPassword(password);

    expect(hash).not.toBe(password);
    expect(hash.startsWith("$argon2id$")).toBe(true);
    await expect(verifyPassword(hash, password)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("CorrectHorseBatteryStaple1");
    await expect(verifyPassword(hash, "WrongPassword1")).resolves.toBe(false);
  });

  it("fails closed for missing or malformed hashes", async () => {
    await expect(verifyPassword(undefined, "anything")).resolves.toBe(false);
    await expect(verifyPassword("not-a-valid-argon2-hash", "anything")).resolves.toBe(false);
  });

  it("performs dummy verification without throwing", async () => {
    await expect(verifyDummyPassword("anything")).resolves.toBeUndefined();
  });
});
