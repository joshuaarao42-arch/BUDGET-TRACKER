const path = require('path');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { readData, writeData } = require('./db');
const { hashPassword, checkPassword, signToken, requireAuth } = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
// Requests without a JSON body should fail validation, not crash the handler.
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                   // 10 attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' }
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,                  // 300 requests per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' }
});
app.use('/api', apiLimiter);

// Only these files are public. Serving the whole folder would also expose
// data.json (password hashes) and the server source code.
for (const file of ['index.html', 'style.css', 'script.js']) {
  app.get(`/${file}`, (req, res) => res.sendFile(path.join(__dirname, file)));
}

function nextId(items) {
  return items.length ? Math.max(...items.map(i => i.id)) + 1 : 1;
}

// Accepts real calendar dates written as YYYY-MM-DD.
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date) && date.toISOString().startsWith(value);
}

function validateTransaction(body) {
  const { type, amount, description, category, date } = body;
  if (!['income', 'expense'].includes(type)) return 'type must be "income" or "expense"';
  if (!Number.isFinite(amount) || amount <= 0) return 'amount must be a positive number';
  if (!description || typeof description !== 'string') return 'description is required';
  if (!category || typeof category !== 'string') return 'category is required';
  if (!isValidDate(date)) return 'date must be a valid YYYY-MM-DD date';
  return null;
}

function validateGoal(body) {
  const { name, target } = body;
  if (!name || typeof name !== 'string') return 'name is required';
  if (!Number.isFinite(target) || target <= 0) return 'target must be a positive number';
  if (body.current !== undefined && (!Number.isFinite(body.current) || body.current < 0)) {
    return 'current must be zero or a positive number';
  }
  if (body.color && !/^#[0-9a-f]{6}$/i.test(body.color)) return 'color must look like #6366f1';
  if (body.date && !isValidDate(body.date)) return 'date must be a valid YYYY-MM-DD date';
  return null;
}

app.post('/api/auth/register', authLimiter, (req, res) => {
  const { username, password } = req.body;

  if (!username || typeof username !== 'string' || username.trim().length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters' });
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const data = readData();
  const cleanUsername = username.trim();
  const exists = data.users.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'That username is already taken' });
  }

  const user = {
    id: nextId(data.users),
    username: cleanUsername,
    passwordHash: hashPassword(password)
  };
  data.users.push(user);
  writeData(data);

  const token = signToken(user);
  res.status(201).json({ token, user: { id: user.id, username: user.username } });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { username, password } = req.body;
  if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const data = readData();
  const user = data.users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user || !checkPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Incorrect username or password' });
  }

  const token = signToken(user);
  res.json({ token, user: { id: user.id, username: user.username } });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ id: req.userId, username: req.username });
});

app.get('/api/transactions', requireAuth, (req, res) => {
  const data = readData();
  res.json(data.transactions.filter(t => t.userId === req.userId));
});

app.post('/api/transactions', requireAuth, (req, res) => {
  const error = validateTransaction(req.body);
  if (error) return res.status(400).json({ error });

  const data = readData();
  const transaction = {
    id: nextId(data.transactions),
    userId: req.userId,
    type: req.body.type,
    amount: req.body.amount,
    description: req.body.description,
    category: req.body.category,
    date: req.body.date
  };

  data.transactions.push(transaction);
  writeData(data);
  res.status(201).json(transaction);
});

app.delete('/api/transactions/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const target = data.transactions.find(t => t.id === id && t.userId === req.userId);
  if (!target) return res.status(404).json({ error: 'Transaction not found' });

  data.transactions = data.transactions.filter(t => t.id !== id);
  writeData(data);
  res.status(204).send();
});

app.get('/api/goals', requireAuth, (req, res) => {
  const data = readData();
  res.json(data.goals.filter(g => g.userId === req.userId));
});

app.post('/api/goals', requireAuth, (req, res) => {
  const error = validateGoal(req.body);
  if (error) return res.status(400).json({ error });

  const data = readData();
  const goal = {
    id: nextId(data.goals),
    userId: req.userId,
    name: req.body.name,
    target: req.body.target,
    current: req.body.current || 0,
    color: req.body.color || '#6366f1',
    date: req.body.date || null
  };

  data.goals.push(goal);
  writeData(data);
  res.status(201).json(goal);
});

app.put('/api/goals/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const goal = data.goals.find(g => g.id === id && g.userId === req.userId);
  if (!goal) return res.status(404).json({ error: 'Goal not found' });

  const { name, target, current, color, date } = req.body;
  const error = validateGoal({
    name: name ?? goal.name,
    target: target ?? goal.target,
    current: current ?? goal.current,
    color,
    date
  });
  if (error) return res.status(400).json({ error });

  if (name != null) goal.name = name;
  if (target != null) goal.target = target;
  if (current != null) goal.current = current;
  if (color) goal.color = color;
  if (date !== undefined) goal.date = date;

  writeData(data);
  res.json(goal);
});

app.delete('/api/goals/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const target = data.goals.find(g => g.id === id && g.userId === req.userId);
  if (!target) return res.status(404).json({ error: 'Goal not found' });

  data.goals = data.goals.filter(g => g.id !== id);
  writeData(data);
  res.status(204).send();
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Vault API running at http://localhost:${PORT}`);
});
