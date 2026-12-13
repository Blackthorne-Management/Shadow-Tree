// Tree wears the member's Shadow theme: read-only lookup of Shadow's profiles.theme.
import { beforeAll, describe, expect, it } from 'vitest';
import { bootDb, type Db } from './db.ts';

let t: Db;
beforeAll(async () => { t = await bootDb(); }, 60_000);

const themeOf = async (u: string) => (await t.as<{ v: string }>(u, `select tree.my_shadow_theme() as v`))[0]!.v;

describe('Shadow theme', () => {
  it('falls back to Washi when Shadow has no theme column', async () => {
    const u = await t.user();
    expect(await themeOf(u)).toBe('washi');
  });

  it("returns the member's own Shadow theme, and Washi when theirs is unset", async () => {
    await t.db.exec(`create table if not exists public.profiles (id uuid primary key, theme text)`);
    const a = await t.user();
    const b = await t.user();
    await t.sql(`insert into public.profiles (id, theme) values ($1, 'night'), ($2, null)`, [a, b]);
    expect(await themeOf(a)).toBe('night');
    expect(await themeOf(b)).toBe('washi');
  });

  it('is not callable without signing in', async () => {
    await expect(t.db.query(`set role anon; select tree.my_shadow_theme();`)).rejects.toThrow();
    await t.db.exec('reset role');
  });
});
