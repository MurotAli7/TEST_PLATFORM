require('dotenv').config();

const express = require('express');
const fs = require('fs');
const path = require('path');
const shortid = require('shortid');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const { Low } = require('lowdb');
const { JSONFile } = require('lowdb/node');

const app = express();

const PORT = process.env.PORT || 3000;
const MONGO_URL = process.env.MONGO_URL || '';
const IS_VERCEL = !!process.env.VERCEL;
const JWT_SECRET = process.env.JWT_SECRET || 'changeme';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'murotaliM51A';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'db.json');

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(rateLimit({ windowMs: 60 * 1000, max: 300 }));

mongoose.set('strictQuery', false);

let useMongo = false;
let Test = null;
let Attempt = null;
let db = null;

function toMillis(value) {
  if (!value) return Date.now();
  if (value instanceof Date) return value.getTime();
  return value;
}

async function initDb() {
  if (MONGO_URL) {
    try {
      await mongoose.connect(MONGO_URL, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 5000
      });
      useMongo = true;
      console.log('Connected to MongoDB');

      const TestSchema = new mongoose.Schema({
        id: { type: String, index: true, unique: true },
        title: { type: String, required: true },
        status: { type: String, default: 'draft', index: true },
        questions: { type: Array, default: [] },
        timeLimitSeconds: { type: Number, default: 0 },
        shuffleOptions: { type: Boolean, default: false },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now }
      }, { strict: false });

      const AttemptSchema = new mongoose.Schema({
        id: { type: String, index: true, unique: true },
        testId: { type: String, index: true },
        testTitle: String,
        userName: { type: String, index: true },
        answers: Object,
        score: Number,
        correctCount: Number,
        total: Number,
        durationSeconds: Number,
        details: Array,
        createdAt: { type: Date, default: Date.now }
      }, { strict: false });

      Test = mongoose.models.Test || mongoose.model('Test', TestSchema);
      Attempt = mongoose.models.Attempt || mongoose.model('Attempt', AttemptSchema);
      return;
    } catch (err) {
      if (IS_VERCEL) {
        throw new Error(`MongoDB connection failed on Vercel: ${err.message || err}`);
      }
      console.warn('MongoDB unavailable, falling back to local JSON storage:', err.message || err);
    }
  } else if (IS_VERCEL) {
    throw new Error('MONGO_URL is required on Vercel');
  } else {
    console.warn('MONGO_URL not set; using local db.json storage');
  }

  useMongo = false;
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const adapter = new JSONFile(DATA_FILE);
  db = new Low(adapter);
  await db.read();
  db.data = db.data || { tests: [], attempts: [] };
  db.data.tests = db.data.tests || [];
  db.data.attempts = db.data.attempts || [];
  await db.write();
}

async function getTests({ includeAll = false } = {}) {
  if (useMongo) {
    const query = includeAll ? {} : { status: 'published' };
    return Test.find(query).sort({ createdAt: -1 }).lean();
  }

  await db.read();
  const tests = db.data.tests || [];
  const filtered = includeAll ? tests : tests.filter(t => t.status === 'published');
  return [...filtered].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

async function getTestById(id) {
  if (useMongo) return Test.findOne({ id }).lean();
  await db.read();
  return (db.data.tests || []).find(t => t.id === id);
}

async function createTest(payload) {
  const now = Date.now();
  const testData = {
    id: shortid.generate(),
    title: payload.title,
    status: payload.status || 'draft',
    questions: payload.questions,
    timeLimitSeconds: payload.timeLimitSeconds || 0,
    shuffleOptions: !!payload.shuffleOptions,
    createdAt: now,
    updatedAt: now
  };

  if (useMongo) {
    const test = new Test(testData);
    await test.save();
    return test.toObject();
  }

  await db.read();
  db.data.tests.push(testData);
  await db.write();
  return testData;
}

async function updateTest(id, updates) {
  const payload = { ...updates, updatedAt: Date.now() };

  if (useMongo) {
    const test = await Test.findOneAndUpdate({ id }, payload, { new: true });
    return test ? test.toObject() : null;
  }

  await db.read();
  const idx = db.data.tests.findIndex(t => t.id === id);
  if (idx === -1) return null;
  db.data.tests[idx] = { ...db.data.tests[idx], ...payload };
  await db.write();
  return db.data.tests[idx];
}

async function saveAttempt(attempt) {
  const payload = { id: shortid.generate(), createdAt: Date.now(), ...attempt };

  if (useMongo) {
    const doc = new Attempt(payload);
    await doc.save();
    return doc.toObject();
  }

  await db.read();
  db.data.attempts.push(payload);
  await db.write();
  return payload;
}

async function getAttempts({ testId, userName } = {}) {
  if (useMongo) {
    const query = {};
    if (testId) query.testId = testId;
    if (userName) query.userName = userName;
    return Attempt.find(query).sort({ createdAt: -1 }).lean();
  }

  await db.read();
  return (db.data.attempts || [])
    .filter(a => (!testId || a.testId === testId) && (!userName || a.userName === userName))
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

async function attachTestTitles(attempts) {
  const ids = [...new Set(attempts.map(a => a.testId).filter(Boolean))];
  if (!ids.length) return attempts;

  let tests = [];
  if (useMongo) {
    tests = await Test.find({ id: { $in: ids } }, { id: 1, title: 1 }).lean();
  } else {
    await db.read();
    tests = (db.data.tests || []).filter(test => ids.includes(test.id));
  }

  const titleById = new Map(tests.map(test => [test.id, test.title]));
  return attempts.map(attempt => ({
    ...attempt,
    testTitle: attempt.testTitle || titleById.get(attempt.testId) || attempt.testId
  }));
}

function requireAdmin(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'missing token' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload && payload.sub === 'admin') return next();
    return res.status(403).json({ error: 'forbidden' });
  } catch (err) {
    return res.status(401).json({ error: 'invalid token' });
  }
}

function optionalAdmin(req, res, next) {
  req.isAdmin = false;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return next();

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.isAdmin = !!(payload && payload.sub === 'admin');
  } catch (err) {
    req.isAdmin = false;
  }
  next();
}

function normalizeCorrect(correct, optionCount) {
  const raw = Array.isArray(correct) ? correct : [correct];
  const values = raw
    .map(v => Number.parseInt(v, 10))
    .filter(v => Number.isInteger(v) && v >= 0 && v < optionCount);
  return [...new Set(values)];
}

function normalizeQuestion(question, index) {
  const text = String(question.question || '').trim();
  const options = Array.isArray(question.options)
    ? question.options.map(opt => String(opt || '').trim()).filter(Boolean)
    : [];
  const correct = normalizeCorrect(question.correct, options.length);
  const explanation = String(question.explanation || '').trim();

  if (!text) throw new Error(`${index + 1}-savol matni kiritilmagan`);
  if (options.length < 2) throw new Error(`${index + 1}-savolda kamida 2 ta variant bo'lishi kerak`);
  if (correct.length === 0) throw new Error(`${index + 1}-savolda to'g'ri javob belgilanmagan`);

  return { question: text, options, correct, explanation };
}

function normalizeQuestions(questions) {
  if (!Array.isArray(questions)) throw new Error('questions array bo\'lishi kerak');
  const normalized = questions.map(normalizeQuestion);
  if (!normalized.length) throw new Error('kamida bitta savol kerak');
  if (normalized.length > 200) throw new Error('bitta testda 200 tagacha savol bo\'lishi mumkin');
  return normalized;
}

function normalizeTestPayload(payload, { partial = false } = {}) {
  const out = {};

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'title')) {
    const title = String(payload.title || '').trim();
    if (!title) throw new Error('test nomi kerak');
    out.title = title.slice(0, 180);
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'questions')) {
    out.questions = normalizeQuestions(payload.questions);
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'timeLimitSeconds')) {
    const seconds = Number.parseInt(payload.timeLimitSeconds, 10);
    out.timeLimitSeconds = Number.isInteger(seconds) && seconds > 0 ? Math.min(seconds, 24 * 60 * 60) : 0;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'shuffleOptions')) {
    out.shuffleOptions = !!payload.shuffleOptions;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(payload, 'status')) {
    const status = payload.status || 'draft';
    if (!['draft', 'published', 'archived'].includes(status)) throw new Error('status noto\'g\'ri');
    out.status = status;
  }

  return out;
}

function testSummary(test, { includeStatus = false } = {}) {
  return {
    id: test.id,
    title: test.title,
    status: includeStatus ? test.status : undefined,
    questionCount: Array.isArray(test.questions) ? test.questions.length : 0,
    timeLimitSeconds: test.timeLimitSeconds || 0,
    shuffleOptions: !!test.shuffleOptions,
    createdAt: toMillis(test.createdAt),
    updatedAt: toMillis(test.updatedAt)
  };
}

function adminTestView(test) {
  return {
    id: test.id,
    title: test.title,
    status: test.status,
    questions: test.questions || [],
    timeLimitSeconds: test.timeLimitSeconds || 0,
    shuffleOptions: !!test.shuffleOptions,
    createdAt: toMillis(test.createdAt),
    updatedAt: toMillis(test.updatedAt)
  };
}

function publicTestView(test) {
  return {
    id: test.id,
    title: test.title,
    timeLimitSeconds: test.timeLimitSeconds || 0,
    shuffleOptions: !!test.shuffleOptions,
    questions: (test.questions || []).map(q => ({
      question: q.question,
      options: Array.isArray(q.options) ? q.options : [],
      multiple: Array.isArray(q.correct) && q.correct.length > 1
    }))
  };
}

function gradeAnswers(test, answers) {
  const questions = test.questions || [];
  let correctCount = 0;
  const details = questions.map((question, index) => {
    const correct = normalizeCorrect(question.correct, question.options.length).sort((a, b) => a - b);
    const given = normalizeCorrect(answers[index], question.options.length).sort((a, b) => a - b);
    const ok = correct.length === given.length && correct.every((value, i) => value === given[i]);
    if (ok) correctCount++;
    return {
      index,
      ok,
      correct,
      given,
      explanation: question.explanation || ''
    };
  });

  const total = questions.length;
  const score = total ? Math.round((correctCount / total) * 100) : 0;
  return { total, correctCount, score, details };
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: useMongo ? 'mongo' : 'json' });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = jwt.sign({ sub: 'admin' }, JWT_SECRET, { expiresIn: '12h' });
    return res.json({ ok: true, token });
  }
  return res.status(401).json({ error: 'invalid credentials' });
});

app.get('/api/tests', optionalAdmin, async (req, res) => {
  const tests = await getTests({ includeAll: req.isAdmin });
  res.json({ tests: tests.map(test => testSummary(test, { includeStatus: req.isAdmin })) });
});

app.post('/api/tests', requireAdmin, async (req, res) => {
  try {
    const payload = normalizeTestPayload(req.body || {});
    const test = await createTest(payload);
    res.json({ ok: true, test: adminTestView(test) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/tests/:id', optionalAdmin, async (req, res) => {
  const test = await getTestById(req.params.id);
  if (!test) return res.status(404).json({ error: 'not found' });
  if (!req.isAdmin && test.status !== 'published') return res.status(403).json({ error: 'not published' });
  res.json({ test: req.isAdmin ? adminTestView(test) : publicTestView(test) });
});

app.put('/api/tests/:id', requireAdmin, async (req, res) => {
  try {
    const payload = normalizeTestPayload(req.body || {}, { partial: true });
    const test = await updateTest(req.params.id, payload);
    if (!test) return res.status(404).json({ error: 'not found' });
    res.json({ ok: true, test: adminTestView(test) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/tests/:id/approve', requireAdmin, async (req, res) => {
  const test = await getTestById(req.params.id);
  if (!test) return res.status(404).json({ error: 'not found' });
  if (!Array.isArray(test.questions) || !test.questions.length) {
    return res.status(400).json({ error: 'testda savol yo\'q' });
  }

  const updated = await updateTest(req.params.id, { status: 'published' });
  res.json({ ok: true, test: adminTestView(updated) });
});

app.get('/api/tests/:id/attempts', requireAdmin, async (req, res) => {
  const test = await getTestById(req.params.id);
  if (!test) return res.status(404).json({ error: 'not found' });
  res.json({ attempts: await attachTestTitles(await getAttempts({ testId: req.params.id })) });
});

app.get('/api/attempts', async (req, res) => {
  const userName = String(req.query.userName || '').trim().slice(0, 120);
  if (!userName) return res.status(400).json({ error: 'userName required' });
  res.json({ attempts: await attachTestTitles(await getAttempts({ userName })) });
});

app.post('/api/tests/:id/submit', async (req, res) => {
  const test = await getTestById(req.params.id);
  if (!test) return res.status(404).json({ error: 'not found' });
  if (test.status !== 'published') return res.status(403).json({ error: 'not published' });

  const userName = String((req.body && req.body.userName) || '').trim().slice(0, 120);
  if (!userName) return res.status(400).json({ error: 'userName required' });

  const result = gradeAnswers(test, (req.body && req.body.answers) || {});
  const durationSeconds = Math.max(0, Number.parseInt(req.body.durationSeconds, 10) || 0);

  const attempt = await saveAttempt({
    testId: test.id,
    testTitle: test.title,
    userName,
    answers: req.body.answers || {},
    score: result.score,
    correctCount: result.correctCount,
    total: result.total,
    durationSeconds,
    details: result.details
  });

  res.json({ ...result, attemptId: attempt.id, createdAt: toMillis(attempt.createdAt) });
});

initDb()
  .then(() => {
    if (require.main === module) {
      app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
    }
  })
  .catch(err => {
    console.error('Failed to initialize application', err);
    process.exit(1);
  });

module.exports = app;
