import { z } from 'zod';

export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const registerBody = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190).transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(30).optional().nullable(),
  password: z.string().min(8).max(72).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes'),
  role: z.enum(['farmer', 'buyer']),
  farmName: z.string().trim().min(2).max(150).optional()
});
export const loginBody = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes')
});
export const profileBody = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).nullable().optional()
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const farmerProfileBody = z.object({
  farmName: z.string().trim().min(2).max(150),
  district: z.string().trim().min(2).max(100),
  sector: z.string().trim().max(100).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  bio: z.string().trim().max(2000).optional().nullable()
});
export const categoryBody = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable()
});
export const productBody = z.object({
  name: z.string().trim().min(2).max(150),
  categoryId: z.coerce.number().int().positive(),
  description: z.string().trim().max(3000).optional().nullable(),
  price: z.coerce.number().positive().max(999999999)
    .refine((value) => value === Number(value.toFixed(2)), 'Price must have at most 2 decimal places'),
  quantity: z.coerce.number().int().min(0).max(2147483647),
  unit: z.string().trim().min(1).max(30).default('kg'),
  district: z.string().trim().min(2).max(100)
});
export const productQuery = z.object({
  q: z.string().trim().max(150).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  district: z.string().trim().max(100).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).refine((value) => value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice, {
  message: 'minPrice must not exceed maxPrice',
  path: ['minPrice']
});
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
export const orderBody = z.object({
  items: z.array(z.object({
    productId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive().max(2147483647)
  })).min(1).max(50)
}).refine((value) => new Set(value.items.map((item) => item.productId)).size === value.items.length, {
  message: 'Each product may only appear once',
  path: ['items']
});
export const orderStatusBody = z.object({
  status: z.enum(['accepted', 'rejected', 'processing', 'completed'])
});
export const reviewBody = z.object({
  productId: z.coerce.number().int().positive(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional().nullable()
});
export const paymentBody = z.object({
  method: z.enum(['cash', 'mobile_money', 'bank_transfer']),
  reference: z.string().trim().max(190).optional().nullable()
});
export const paymentStatusBody = z.object({
  status: z.enum(['paid', 'failed', 'refunded'])
});
export const userStatusBody = z.object({
  status: z.enum(['active', 'suspended'])
});
