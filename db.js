const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');

const DEFAULT_DATA = {
  users: [],
  transactions: [],
  goals: []
};

function ensureFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_DATA, null, 2));
  }
}

function readData() {
  ensureFile();
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  return JSON.parse(raw);
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function nextId(items) {
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// Keeps everything in data.json. Used when running the app with `npm start`.
// netlify/blob-store.mjs offers the same functions for the live site.
// `kind` is 'transactions' or 'goals'.
const fileStore = {
  async findUser(username) {
    return readData().users.find(u => sameName(u.username, username)) || null;
  },

  // Returns null when the username is taken.
  async createUser({ username, passwordHash }) {
    const data = readData();
    if (data.users.some(u => sameName(u.username, username))) return null;
    const user = { id: nextId(data.users), username, passwordHash };
    data.users.push(user);
    writeData(data);
    return user;
  },

  async list(kind, userId) {
    return readData()[kind].filter(item => item.userId === userId);
  },

  async get(kind, userId, id) {
    return readData()[kind].find(item => item.id === id && item.userId === userId) || null;
  },

  async add(kind, userId, fields) {
    const data = readData();
    const item = { id: nextId(data[kind]), userId, ...fields };
    data[kind].push(item);
    writeData(data);
    return item;
  },

  // Returns the updated item, or null when it does not exist.
  async update(kind, userId, id, changes) {
    const data = readData();
    const item = data[kind].find(i => i.id === id && i.userId === userId);
    if (!item) return null;
    Object.assign(item, changes);
    writeData(data);
    return item;
  },

  // Returns false when there was nothing to delete.
  async remove(kind, userId, id) {
    const data = readData();
    const index = data[kind].findIndex(i => i.id === id && i.userId === userId);
    if (index === -1) return false;
    data[kind].splice(index, 1);
    writeData(data);
    return true;
  }
};

module.exports = { fileStore };
