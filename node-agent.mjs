#!/usr/bin/env node
/**
 * Approval-first task agent example.
 * It can only create a note under ./agent-data/notes; it never runs shell
 * commands or writes to user-selected paths.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('Set GEMINI_API_KEY before running this example.');
  process.exit(1);
}

const task = process.argv.slice(2).join(' ').trim();
if (!task) {
  console.error('Usage: npm run agent -- "Describe a task"');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });
const result = await ai.models.generateContent({
  model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  contents: [
    'You are a task-planning assistant. Return a JSON object only, with keys '
      + '"action", "title", "content", and "summary". Choose action "write_note" '
      + 'only when creating a useful note is a reasonable way to help with the task; '
      + 'otherwise choose "answer_only". Never suggest shell commands, code execution, '
      + 'deleting files, or accessing secrets. Keep title under 80 characters and '
      + 'content under 5000 characters.\nUser task: ' + task,
  ],
  config: {
    responseMimeType: 'application/json',
    maxOutputTokens: 1200,
  },
});

let plan;
try {
  plan = JSON.parse(result.text ?? '');
} catch {
  console.error('The model did not return valid JSON. Please retry.');
  process.exit(1);
}

if (!plan || !['write_note', 'answer_only'].includes(plan.action)
    || typeof plan.summary !== 'string') {
  console.error('The model returned a plan that does not match the allowed format.');
  process.exit(1);
}

console.log(`\nPlan: ${plan.summary}`);
if (plan.action === 'answer_only') {
  console.log('\nNo local action was requested.');
  process.exit(0);
}
if (typeof plan.title !== 'string' || typeof plan.content !== 'string'
    || plan.title.length > 80 || plan.content.length > 5000) {
  console.error('The proposed note is invalid or too long.');
  process.exit(1);
}

const rl = createInterface({ input: stdin, output: stdout });
try {
  const answer = await rl.question('Create this note in ./agent-data/notes? [y/N] ');
  if (!['y', 'yes'].includes(answer.trim().toLowerCase())) {
    console.log('Cancelled; no changes were made.');
    process.exitCode = 0;
  } else {
    const safeName = plan.title
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'task-note';
    const notesDir = path.resolve('agent-data', 'notes');
    await mkdir(notesDir, { recursive: true });
    const filePath = path.join(notesDir, `${safeName}.md`);
    await writeFile(filePath, `# ${plan.title}\n\n${plan.content}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    });
    console.log(`Created ${path.relative(process.cwd(), filePath)}`);
  }
} finally {
  rl.close();
}
