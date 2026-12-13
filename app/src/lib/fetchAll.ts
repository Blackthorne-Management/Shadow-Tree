// Supabase returns at most 1000 rows per request. fetchAll keeps asking for the
// next page until a short page comes back. `query` must build a fresh, ordered query.
const PAGE = 1000;

interface Page<T> { data: T[] | null; error: { message: string } | null }

export async function fetchAll<T>(query: () => { range: (from: number, to: number) => PromiseLike<Page<T>> }): Promise<Page<T>> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) return { data: all, error: null };
  }
}
