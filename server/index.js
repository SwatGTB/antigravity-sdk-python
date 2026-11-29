import express from 'express';
import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const app = express();
const port = Number(process.env.PORT || 3001);
const dataDir = path.resolve(process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'app.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

app.use(express.json({ limit: '1mb' }));

db.exec(`
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  result TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS task_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
`);

const insertLog = db.prepare('INSERT INTO task_logs(task_id,type,message) VALUES (?, ?, ?)');
const updateTask = db.prepare("UPDATE tasks SET status=?, result=?, updated_at=CURRENT_TIMESTAMP WHERE id=?");

function addLog(taskId, type, message) {
  insertLog.run(taskId, type, message);
}

async function runTask(task) {
  db.prepare("UPDATE tasks SET status='running',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(task.id);
  addLog(task.id, 'planning', 'The agent is preparing an execution plan.');

  if (!process.env.GEMINI_API_KEY) {
    db.prepare("UPDATE tasks SET status='waiting_approval',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(task.id);
    db.prepare('INSERT INTO approvals(task_id,description) VALUES (?,?)').run(task.id, 'Run the local demo action for this task');
    addLog(task.id, 'note', 'No GEMINI_API_KEY is configured. The task is paused and awaiting approval.');
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: `Create a concise plan for this task. Then give a clear final result. Task: ${task.prompt}`,
      config: { maxOutputTokens: 1500 },
    });
    const text = response.text || '';
    updateTask.run('completed', text, task.id);
    addLog(task.id, 'completed', text);
  } catch (error) {
    updateTask.run('failed', null, task.id);
    addLog(task.id, 'error', error instanceof Error ? error.message : 'Unknown agent error');
  }
}

app.get('/api/health', (_request, response) => response.json({ ok: true }));

app.get('/api/tasks', (_request, response) => {
  const tasks = db.prepare('SELECT id,title,prompt,status,result,created_at,updated_at FROM tasks ORDER BY id DESC').all();
  response.json(tasks);
});

app.post('/api/tasks', async (request, response) => {
  const title = String(request.body.title || '').trim().slice(0, 120);
  const prompt = String(request.body.prompt || '').trim().slice(0, 10000);
  if (!title || !prompt) return response.status(400).json({ error: 'Title and prompt are required' });
  const result = db.prepare('INSERT INTO tasks(title,prompt,status) VALUES (?, ?, \'queued\')').run(title, prompt);
  const task = db.prepare('SELECT * FROM tasks WHERE id=?').get(result.lastInsertRowid);
  addLog(task.id, 'created', 'Task created and queued.');
  response.status(201).json(task);
  queueMicrotask(() => runTask(task));
});

app.get('/api/tasks/:id', (request, response) => {
  const task = db.prepare('SELECT * FROM tasks WHERE id=?').get(request.params.id);
  if (!task) return response.status(404).json({ error: 'Task not found' });
  task.logs = db.prepare('SELECT * FROM task_logs WHERE task_id=? ORDER BY id ASC').all(task.id);
  task.approvals = db.prepare('SELECT * FROM approvals WHERE task_id=? ORDER BY id ASC').all(task.id);
  response.json(task);
});

app.patch('/api/approvals/:id', (request, response) => {
  const decision = request.body.decision;
  if (!['approved', 'rejected'].includes(decision)) return response.status(400).json({ error: 'Invalid decision' });
  const approval = db.prepare('SELECT * FROM approvals WHERE id=?').get(request.params.id);
  if (!approval) return response.status(404).json({ error: 'Approval not found' });
  db.prepare('UPDATE approvals SET status=? WHERE id=?').run(decision, approval.id);
  if (decision === 'approved') {
    db.prepare("UPDATE tasks SET status='completed',result='Demo approval completed.',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(approval.task_id);
    addLog(approval.task_id, 'approved', 'The approval was accepted and the demo action completed.');
  } else {
    db.prepare("UPDATE tasks SET status='cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(approval.task_id);
    addLog(approval.task_id, 'rejected', 'The approval was rejected and the task was cancelled.');
  }
  response.json({ ok: true });
});

const distDir = path.resolve('dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*splat', (_request, response) => response.sendFile(path.join(distDir, 'index.html')));
}

app.listen(port, () => console.log(`Antigravity Task App listening on http://127.0.0.1:${port}`));
