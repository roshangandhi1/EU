import { PGlite } from "@electric-sql/pglite";
import { ensureReadonlyRole, readonlyUrl } from "@eu/db/readonly";
import { describe, expect, it } from "vitest";

describe("claude_readonly role", () => {
  it("can read but never write, and re-running only updates it", async () => {
    const pg = new PGlite();
    await pg.query("create table pupils (id int, village text)");
    await pg.query("insert into pupils values (1, 'Kiabukwa')");
    await ensureReadonlyRole(pg, "pa'ss\"word-1");
    await ensureReadonlyRole(pg, "second-password"); // idempotent: ALTER on the second run
    await pg.query("create table later (id int)"); // tables added by later migrations are readable too

    await pg.query("set role claude_readonly");
    expect((await pg.query("select village from pupils")).rows).toEqual([{ village: "Kiabukwa" }]);
    expect((await pg.query("select count(*)::int as n from later")).rows).toEqual([{ n: 0 }]);
    await expect(pg.query("insert into pupils values (2, 'x')")).rejects.toThrow();
    await expect(pg.query("delete from pupils")).rejects.toThrow();
    await expect(pg.query("drop table pupils")).rejects.toThrow();
    await expect(pg.query("create table hack (id int)")).rejects.toThrow();
  });

  it("swaps only the credentials in the connection string", () => {
    expect(readonlyUrl("postgresql://owner:secret@ep-x-pooler.eu.aws.neon.tech/neondb?sslmode=require", "p@ss/w"))
      .toBe("postgresql://claude_readonly:p%40ss%2Fw@ep-x-pooler.eu.aws.neon.tech/neondb?sslmode=require");
  });
});
