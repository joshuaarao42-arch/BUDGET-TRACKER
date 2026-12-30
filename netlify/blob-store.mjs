import { createHash, randomInt, randomUUID } from 'node:crypto';

const READS_AT_ONCE = 50;

// Netlify has no writable disk, so the live site keeps its data in Netlify Blobs.
// Every record has its own key, so two saves at the same time never overwrite
// each other. Same functions as fileStore in db.js.
//
// `openBlobs` is called for every operation because Netlify hands out new
// access details with each request.
export function createBlobStore(openBlobs) {
  // Hashed so any username makes a valid key, and case does not matter.
  const userKey = username => `users/${createHash('sha256').update(username.toLowerCase()).digest('hex')}`;
  const itemKey = (kind, userId, id) => `${kind}/${userId}/${id}`;
  // Time based, so sorting by id keeps the order things were added.
  const newId = () => Date.now() * 1000 + randomInt(1000);

  return {
    async findUser(username) {
      return openBlobs().get(userKey(username), { type: 'json' });
    },

    async createUser({ username, passwordHash }) {
      const user = { id: randomUUID(), username, passwordHash };
      const { modified } = await openBlobs().setJSON(userKey(username), user, { onlyIfNew: true });
      return modified ? user : null;
    },

    async list(kind, userId) {
      const blobs = openBlobs();
      const { blobs: entries } = await blobs.list({ prefix: `${kind}/${userId}/` });
      const items = [];
      for (let i = 0; i < entries.length; i += READS_AT_ONCE) {
        const group = entries.slice(i, i + READS_AT_ONCE);
        items.push(...await Promise.all(group.map(({ key }) => blobs.get(key, { type: 'json' }))));
      }
      // A record deleted while we were reading comes back as null.
      return items.filter(Boolean).sort((a, b) => a.id - b.id);
    },

    async get(kind, userId, id) {
      return openBlobs().get(itemKey(kind, userId, id), { type: 'json' });
    },

    async add(kind, userId, fields) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const item = { id: newId(), userId, ...fields };
        const { modified } = await openBlobs().setJSON(itemKey(kind, userId, item.id), item, { onlyIfNew: true });
        if (modified) return item;
      }
      throw new Error(`Could not save to ${kind}`);
    },

    async update(kind, userId, id, changes) {
      const blobs = openBlobs();
      const key = itemKey(kind, userId, id);
      for (let attempt = 0; attempt < 5; attempt++) {
        const entry = await blobs.getWithMetadata(key, { type: 'json' });
        if (!entry) return null;
        const item = { ...entry.data, ...changes };
        const { modified } = await blobs.setJSON(key, item, { onlyIfMatch: entry.etag });
        if (modified) return item;
      }
      throw new Error(`Could not update ${kind}`);
    },

    async remove(kind, userId, id) {
      const blobs = openBlobs();
      const key = itemKey(kind, userId, id);
      if (!await blobs.get(key)) return false;
      await blobs.delete(key);
      return true;
    }
  };
}
