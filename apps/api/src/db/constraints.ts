/** Имя нарушенного ограничения Postgres; Drizzle кладет ошибку драйвера в `cause`. */
function violatedConstraint(err: unknown): string | undefined {
  const cause = err instanceof Error ? err.cause : undefined
  if (!(cause instanceof Error) || !('constraint_name' in cause)) return undefined
  return typeof cause.constraint_name === 'string' ? cause.constraint_name : undefined
}

/** Предварительный SELECT не видит строку, которую параллельный запрос вставит или удалит
 * следом, поэтому последнее слово за ограничением базы: его нарушение здесь становится
 * доменной ошибкой, а не 500. */
export async function mapConstraints<T>(
  query: PromiseLike<T>,
  errors: Record<string, () => Error>,
): Promise<T> {
  try {
    return await query
  } catch (err) {
    const constraint = violatedConstraint(err)
    const toError = constraint === undefined ? undefined : errors[constraint]
    throw toError ? toError() : err
  }
}
