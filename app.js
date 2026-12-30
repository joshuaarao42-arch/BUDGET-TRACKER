const express = require('express');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { hashPassword, checkPassword, signToken, requireAuth } = require('./auth');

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

// Builds the API. `store` says where the data is kept: see db.js for a local
// file and netlify/blob-store.mjs for the live site.
function createApp(store) {
  const app = express();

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

  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const { username, password } = req.body;

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const user = await store.createUser({
      username: username.trim(),
      passwordHash: hashPassword(password)
    });
    if (!user) {
      return res.status(409).json({ error: 'That username is already taken' });
    }

    const token = signToken(user);
    res.status(201).json({ token, user: { id: user.id, username: user.username } });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { username, password } = req.body;
    if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = await store.findUser(username.trim());
    if (!user || !checkPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Incorrect username or password' });
    }

    const token = signToken(user);
    res.json({ token, user: { id: user.id, username: user.username } });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ id: req.userId, username: req.username });
  });

  app.get('/api/transactions', requireAuth, async (req, res) => {
    res.json(await store.list('transactions', req.userId));
  });

  app.post('/api/transactions', requireAuth, async (req, res) => {
    const error = validateTransaction(req.body);
    if (error) return res.status(400).json({ error });

    const transaction = await store.add('transactions', req.userId, {
      type: req.body.type,
      amount: req.body.amount,
      description: req.body.description,
      category: req.body.category,
      date: req.body.date
    });
    res.status(201).json(transaction);
  });

  app.delete('/api/transactions/:id', requireAuth, async (req, res) => {
    const removed = await store.remove('transactions', req.userId, Number(req.params.id));
    if (!removed) return res.status(404).json({ error: 'Transaction not found' });
    res.status(204).send();
  });

  app.get('/api/goals', requireAuth, async (req, res) => {
    res.json(await store.list('goals', req.userId));
  });

  app.post('/api/goals', requireAuth, async (req, res) => {
    const error = validateGoal(req.body);
    if (error) return res.status(400).json({ error });

    const goal = await store.add('goals', req.userId, {
      name: req.body.name,
      target: req.body.target,
      current: req.body.current || 0,
      color: req.body.color || '#6366f1',
      date: req.body.date || null
    });
    res.status(201).json(goal);
  });

  app.put('/api/goals/:id', requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    const goal = await store.get('goals', req.userId, id);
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

    const changes = {};
    if (name != null) changes.name = name;
    if (target != null) changes.target = target;
    if (current != null) changes.current = current;
    if (color) changes.color = color;
    if (date !== undefined) changes.date = date;

    const updated = await store.update('goals', req.userId, id, changes);
    if (!updated) return res.status(404).json({ error: 'Goal not found' });
    res.json(updated);
  });

  app.delete('/api/goals/:id', requireAuth, async (req, res) => {
    const removed = await store.remove('goals', req.userId, Number(req.params.id));
    if (!removed) return res.status(404).json({ error: 'Goal not found' });
    res.status(204).send();
  });

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  // Answer with JSON, and never send a stack trace to the browser.
  app.use('/api', (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : 'Invalid request' });
  });

  return app;
}

module.exports = { createApp };
