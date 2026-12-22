import { describe, expect, it } from "vitest";
import { ServerAddress } from "../src/server-address";

const A = "https://a.test";
const B = "https://b.test";

function setup(up: Record<string, boolean | "hang">) {
  const probed: string[] = [];
  const s = new ServerAddress([A, B], {
    timeoutMs: 20,
    probe: async (base) => {
      probed.push(base);
      if (up[base] === "hang") return new Promise<boolean>(() => undefined);
      if (!up[base]) throw new Error("connection reset");
      return true;
    },
  });
  return { s, probed, up };
}

describe("ServerAddress", () => {
  it("uses the first address when it answers, and does not test again", async () => {
    const { s, probed } = setup({ [A]: true, [B]: true });
    expect(await s.get()).toBe(A);
    expect(await s.get()).toBe(A);
    expect(probed).toEqual([A]);
  });

  it("uses the second address when the network cuts the first", async () => {
    const { s } = setup({ [A]: false, [B]: true });
    expect(await s.get()).toBe(B);
    expect(s.current).toBe(B);
  });

  it("does not wait forever on an address that hangs", async () => {
    const { s } = setup({ [A]: "hang", [B]: true });
    expect(await s.get()).toBe(B);
  });

  it("switches after a request fails on the known address", async () => {
    const { s, up } = setup({ [A]: true, [B]: true });
    expect(await s.get()).toBe(A);
    up[A] = false;
    s.failed(A);
    expect(await s.get()).toBe(B);
  });

  it("ignores a late failure of an address no longer in use", async () => {
    const { s, probed } = setup({ [A]: false, [B]: true });
    await s.get();
    s.failed(A);
    expect(await s.get()).toBe(B);
    expect(probed).toEqual([A, B]);
  });

  it("offline: falls back to the first address and tests again next time", async () => {
    const { s, up } = setup({ [A]: false, [B]: false });
    expect(await s.get()).toBe(A);
    up[B] = true;
    expect(await s.get()).toBe(B);
  });

  it("requests made together share one test", async () => {
    const { s, probed } = setup({ [A]: true, [B]: true });
    await Promise.all([s.get(), s.get(), s.get()]);
    expect(probed).toEqual([A]);
  });
});
