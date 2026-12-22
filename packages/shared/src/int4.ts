import { z } from 'zod'

// Потолок типа `integer` в Postgres. Число больше проходит `z.number().int()`, но
// роняет запрос к базе.
export const MAX_INT4 = 2_147_483_647

export const idSchema = z.number().int().positive().max(MAX_INT4)
