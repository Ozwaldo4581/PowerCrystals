const DATABASE = 'power-crystals';
const OBJECT_STORE = 'profiles';

/** One IndexedDB record contains the complete profile. */
export function createIndexedProfileStorage(indexedDB, key) {
  let opening;

  function connect() {
    if (!indexedDB) return Promise.reject(new Error('This browser does not support IndexedDB.'));
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(OBJECT_STORE);
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Another tab is blocking the saved profile database.'));
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) { database.close(); return; }
        database.onversionchange = () => { database.close(); opening = undefined; };
        resolve(database);
      };
    }).catch(error => { opening = undefined; throw error; });
    return opening;
  }

  async function run(mode, act) {
    let database;
    try { database = await connect(); }
    catch (error) { throw new Error('Saved profile storage is unavailable. Reload the game and try again.', { cause: error }); }
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(OBJECT_STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      const profiles = transaction.objectStore(OBJECT_STORE);
      let result, failure;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? new Error('Browser storage could not save your profile. Try again.', { cause: transaction.error }));
      const request = profiles.get(key);
      request.onsuccess = () => {
        let change;
        try { change = act(request.result); }
        catch (error) { failure = error; transaction.abort(); return; }
        try {
          if (change.write !== undefined) profiles.put(change.write, key);
          result = change.result;
        } catch (error) {
          failure = new Error('Browser storage could not save your profile. Try again.', { cause: error });
          transaction.abort();
        }
      };
    });
  }

  return {
    read: () => run('readonly', result => ({ result })),
    write: operation => run('readwrite', operation),
  };
}
