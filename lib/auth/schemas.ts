import { z } from "zod";

import { passwordSchema } from "@/lib/auth/password-rules";

export const registerSchema = z.object({
  email: z.email().max(191),
  password: passwordSchema,
  firstName: z.string().max(80).optional(),
  lastName: z.string().max(80).optional(),
  role: z.enum(["teacher", "parent"]),
});

export const loginSchema = z.object({
  email: z.email().max(191),
  password: z.string().min(8).max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
