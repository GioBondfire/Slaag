/** What this browser keeps for one linked child (I64): nothing here belongs to a sibling. */
export interface StoredLink {
  linkId: string;
  childId: string;
  keys: CryptoKeyPair;
}

/** A redemption on its way: kept until answered, so a lost answer can be asked for again (I58). */
export interface PendingRedemption {
  code: string;
  keys: CryptoKeyPair;
}

export interface LinkStore {
  installationId(): Promise<string>;
  links(): Promise<StoredLink[]>;
  save(link: StoredLink): Promise<void>;
  remove(linkId: string): Promise<void>;
  pending(): Promise<PendingRedemption | undefined>;
  setPending(p: PendingRedemption | undefined): Promise<void>;
}

/** In IndexedDB, which can hold a private key the page itself can't read. */
export class IndexedDbLinkStore implements LinkStore {
  private db: Promise<IDBDatabase> | undefined;

  private async run<T>(store: "links" | "values", mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    this.db ??= new Promise((resolve, reject) => {
      const open = indexedDB.open("slaag-child-links", 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("links", { keyPath: "linkId" });
        open.result.createObjectStore("values");
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = (await this.db).transaction(store, mode);
    const request = work(tx.objectStore(store));
    return new Promise((resolve, reject) => {
      // Wait for the commit: a key must be safely stored before its public half is sent.
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  async installationId(): Promise<string> {
    const known = await this.run<string | undefined>("values", "readonly", (s) => s.get("installationId"));
    if (known) return known;
    // Two tabs at once: only the first `add` wins, and both read that one back.
    await this.run("values", "readwrite", (s) => s.add(crypto.randomUUID(), "installationId")).catch(() => undefined);
    return this.run<string>("values", "readonly", (s) => s.get("installationId"));
  }
  links = () => this.run<StoredLink[]>("links", "readonly", (s) => s.getAll());
  save = async (link: StoredLink) => void (await this.run("links", "readwrite", (s) => s.put(link)));
  remove = async (linkId: string) => void (await this.run("links", "readwrite", (s) => s.delete(linkId)));
  pending = () => this.run<PendingRedemption | undefined>("values", "readonly", (s) => s.get("pending"));
  setPending = async (p: PendingRedemption | undefined) => void (await this.run<unknown>("values", "readwrite", (s) => (p ? s.put(p, "pending") : s.delete("pending")) as IDBRequest<unknown>));
}
