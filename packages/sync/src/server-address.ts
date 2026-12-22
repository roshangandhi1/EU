/**
 * Picks the server address that this phone can reach.
 *
 * Some mobile networks cut connections to one address and not another (Airtel and *.vercel.app,
 * December 2026). All addresses lead to the same server. A small GET decides which one to use before
 * anything is sent, so a request that changes data is never repeated on a second address.
 */
export interface AddressOptions {
  /** True when the server itself answered at this address (not a network's own block or login page). */
  probe: (base: string, signal: AbortSignal) => Promise<boolean>;
  timeoutMs?: number;
}

export class ServerAddress {
  private known: string | null = null;
  private finding: Promise<string> | null = null;

  constructor(
    private readonly bases: readonly [string, ...string[]],
    private readonly opts: AddressOptions,
  ) {}

  /** The last address that worked, or the first one: for links, where there is nothing to wait for. */
  get current(): string {
    return this.known ?? this.bases[0];
  }

  /** The address to use now. Tests the addresses only when none is known to work. */
  async get(): Promise<string> {
    if (this.known) return this.known;
    this.finding ??= this.find().finally(() => (this.finding = null));
    return this.finding;
  }

  /** A request to this address got no answer: test again before the next request. */
  failed(base: string): void {
    if (this.known === base) this.known = null;
  }

  private async find(): Promise<string> {
    for (const base of this.bases) {
      if (await this.answers(base)) return (this.known = base);
    }
    // None answered: most likely offline. The request itself then reports that.
    return this.bases[0];
  }

  /** Gives up after timeoutMs even if the probe ignores the signal: a blocked address can hang. */
  private async answers(base: string): Promise<boolean> {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        ctl.abort();
        resolve(false);
      }, this.opts.timeoutMs ?? 10_000);
    });
    try {
      return await Promise.race([this.opts.probe(base, ctl.signal).catch(() => false), late]);
    } finally {
      clearTimeout(timer);
    }
  }
}
