import { z } from 'zod';

// Roles definition
export enum UserRole {
  SALESPERSON = 'SALESPERSON',
  PURCHASER = 'PURCHASER',
  SUPERVISOR = 'SUPERVISOR',
  TOP_MANAGEMENT = 'TOP_MANAGEMENT',
  ADMIN = 'ADMIN',
}

// Validation schemas
export const LoginSchema = z.object({
  username: z.string().min(3, { message: 'Username must be at least 3 characters' }),
  password: z.string().min(6, { message: 'Password must be at least 6 characters' }),
});

export const RegisterSchema = z.object({
  username: z.string().min(3, { message: 'Username must be at least 3 characters' }),
  password: z.string().min(6, { message: 'Password must be at least 6 characters' }),
  role: z.nativeEnum(UserRole),
  baseSalary: z.number().nonnegative().default(30000),
  supervisorId: z.string().optional().nullable(),
});

export const ExpenseClaimSchema = z.object({
  amount: z.number().positive({ message: 'Amount must be greater than 0' }),
  category: z.string().min(1, { message: 'Category is required' }),
  description: z.string().optional(),
  receiptUrl: z.string().optional().nullable(),
});

export const LedgerEntrySchema = z.object({
  brand: z.string().min(1, { message: 'Brand is required' }),
  sku: z.string().min(1, { message: 'SKU is required' }),
  quantity: z.number().int().positive({ message: 'Quantity must be positive' }),
  price: z.number().positive({ message: 'Price must be positive' }),
  type: z.enum(['PRIMARY', 'SECONDARY']).default('PRIMARY'),
  date: z.string().or(z.date()).optional(),
});

export const AttendanceSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
});

// TypeScript interfaces based on schemas
export type LoginInput = z.infer<typeof LoginSchema>;
export type RegisterInput = z.infer<typeof RegisterSchema>;
export type ExpenseClaimInput = z.infer<typeof ExpenseClaimSchema>;
export type LedgerEntryInput = z.infer<typeof LedgerEntrySchema>;
export type AttendanceInput = z.infer<typeof AttendanceSchema>;

export interface UserDTO {
  id: string;
  username: string;
  role: UserRole;
  baseSalary: number;
  supervisorId?: string | null;
}
