import { z } from "zod";
import type { FieldErrors, FieldValues, Resolver } from "react-hook-form";

type FieldErrorMap = Record<string, { type: string; message: string }>;

/**
 * Minimal React Hook Form resolver backed by Zod. The project intentionally
 * avoids an extra resolver dependency; forms here use flat field names, so
 * dot-joined issue paths map directly to registered inputs.
 */
export function zodFormResolver<TFieldValues extends FieldValues>(
  schema: z.ZodType<TFieldValues>,
): Resolver<TFieldValues> {
  return async (values) => {
    const result = schema.safeParse(values);
    if (result.success) {
      return { values: result.data, errors: {} };
    }

    const errors: FieldErrorMap = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join(".") || "root";
      if (!errors[path]) {
        errors[path] = { type: issue.code, message: issue.message };
      }
    }

    return {
      values: {},
      errors: errors as FieldErrors<TFieldValues>,
    };
  };
}
