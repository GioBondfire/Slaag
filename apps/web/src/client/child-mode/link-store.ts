/** What this browser keeps for one linked child (I64): nothing here belongs to a sibling. */
export interface StoredLink {
  linkId: string;
  childId: string;
  keys: CryptoKeyPair;
}

export interface LinkStore {
  installationId(): Promise<string>;
  links(): Promise<StoredLink[]>;
  /** Keeps a new link. What was still to be deleted for this child is theirs again. */
  save(link: StoredLink): Promise<void>;
  /** Drops a refused link and, in the same step, notes that its child's data must go. */
  removeRefused(link: StoredLink): Promise<void>;

  /** The key of a redemption on its way, by code: kept until answered, so a lost answer can be asked for again (I58). */
  pendingKeys(code: string): Promise<CryptoKeyPair | undefined>;
  setPendingKeys(code: string, keys: CryptoKeyPair | undefined): Promise<void>;

  /** Children whose local data the server said to delete, until that has worked (I57). */
  cleanups(): Promise<string[]>;
  setCleanup(childId: string, needed: boolean): Promise<void>;
}

type Stores = { links: IDBObjectStore; pending: IDBObjectStore; cleanups: IDBObjectStore; values: IDBObjectStore };
const STORES = ["links", "pending", "cleanups", "values"] as const;

/** In IndexedDB, which can hold a private key the page itself can't read. */
export class IndexedDbLinkStore implements LinkStore {
  private db: Promise<IDBDatabase> | undefined;

  /** One transaction over everything, so that steps that belong together happen together or not at all. */
  private async run<T>(mode: IDBTransactionMode, work: (s: Stores) => IDBRequest<T> | undefined): Promise<T> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("slaag-child-links", 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("links", { keyPath: "linkId" });
        for (const name of ["pending", "cleanups", "values"]) open.result.createObjectStore(name);
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    }).catch((err) => {
      this.db = undefined; // the next call tries again
      throw err;
    });
    const tx = (await this.db).transaction(STORES, mode);
    const request = work({ links: tx.objectStore("links"), pending: tx.objectStore("pending"), cleanups: tx.objectStore("cleanups"), values: tx.objectStore("values") });
    return new Promise((resolve, reject) => {
      // Wait for the commit: a key must be safely stored before its public half is sent.
      tx.oncomplete = () => resolve(request?.result as T);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  private change = (work: (s: Stores) => void): Promise<void> =>
    this.run<void>("readwrite", (s) => {
      work(s);
      return undefined;
    });

  async installationId(): Promise<string> {
    const read = () => this.run<string | undefined>("readonly", (s) => s.values.get("installationId"));
    const known = await read();
    if (known) return known;
    // Two tabs at once: only the first `add` wins, and both read that one back.
    await this.change((s) => s.values.add(crypto.randomUUID(), "installationId")).catch(() => undefined);
    return (await read()) as string;
  }

  links = () => this.run<StoredLink[]>("readonly", (s) => s.links.getAll());
  save = (link: StoredLink) =>
    this.change((s) => {
      s.links.put(link);
      s.cleanups.delete(link.childId);
    });
  removeRefused = (link: StoredLink) =>
    this.change((s) => {
      s.links.delete(link.linkId);
      s.cleanups.put(true, link.childId);
    });

  pendingKeys = (code: string) => this.run<CryptoKeyPair | undefined>("readonly", (s) => s.pending.get(code));
  setPendingKeys = (code: string, keys: CryptoKeyPair | undefined) => this.change((s) => (keys ? s.pending.put(keys, code) : s.pending.delete(code)));

  cleanups = async () => (await this.run("readonly", (s) => s.cleanups.getAllKeys())).map(String);
  setCleanup = (childId: string, needed: boolean) => this.change((s) => (needed ? s.cleanups.put(true, childId) : s.cleanups.delete(childId)));
}
