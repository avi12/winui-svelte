interface Entry<T> {
  value: T;
  bytes: number;
}

/**
 * Keeps GPU objects for reuse within a budget of bytes: the least recently used
 * are closed to make room.
 */
export class BoundedCache<T extends { close(): void }> {
  private readonly budget: number;
  private readonly entries = new Map<string, Entry<T>>();
  private used = 0;

  constructor(budget: number) {
    this.budget = budget;
  }

  /** The object under a key, made now when there is none. One larger than the budget is kept alone. */
  get({ key, bytes, create }: {
    key: string;
    bytes: number;
    create: () => T;
  }) {
    const found = this.entries.get(key);
    const isHit = found !== undefined;
    if (isHit) {
      // A Map keeps insertion order, so putting it back makes it the newest.
      this.entries.delete(key);
      this.entries.set(key, found);
      return found.value;
    }

    for (const [oldest, entry] of this.entries) {
      const isRoom = this.used + bytes <= this.budget;
      if (isRoom) {
        break;
      }

      this.entries.delete(oldest);
      this.used -= entry.bytes;
      entry.value.close();
    }

    const value = create();
    this.entries.set(key, {
      value,
      bytes
    });
    this.used += bytes;
    return value;
  }

  /** Closes everything kept. */
  clear() {
    for (const { value } of this.entries.values()) {
      value.close();
    }

    this.entries.clear();
    this.used = 0;
  }
}
