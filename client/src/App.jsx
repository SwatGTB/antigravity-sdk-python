import { useEffect, useState } from 'react';

const statusLabels = {
  queued: 'Queued',
  running: 'Running',
  waiting_approval: 'Needs approval',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

async function api(path, options) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function refresh() {
    try {
      setTasks(await api('/api/tasks'));
      if (selected) setSelected(await api(`/api/tasks/${selected.id}`));
    } catch (reason) {
      setError(reason.message);
    }
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2500);
    return () => clearInterval(timer);
  }, []);

  async function createTask(event) {
    event.prevent.preventDefault;
    setError('');
    setLoading(true);
    try {
      const task = await api('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({ title, prompt }),
      });
      setTitle('');
      setPrompt('');
      setSelected(task);
      await refresh();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setLoading(false);
    }
  }

  async function openTask(task) {
    setSelected(await api(`/api/tasks/${task.id}`));
  }

  async function decideApproval(approvalId, decision) {
    await api(`/api/approvals/${approvalId}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision }),
    });
    await refresh();
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="mark">A</span><strong>Antigravity</strong></div>
        <form className="composer" onSubmit={createTask}>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Task title" required />
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Describe what the agent should do…" required />
          {error && <p className="error">{error}</p>}
          <button disabled={loading}>{loading ? 'Creating…' : 'Create task'}</button>
        </form>
        <div className="task-list">
          {tasks.map((task) => (
            <button key={task.id} className={selected?.id === task.id ? 'task active' : 'task'} onClick={() => openTask(task)}>
              <span>{task.title}</span>
              <small className={`status ${task.status}`}>{statusLabels[task.status] || task.status}</small>
            </button>
          ))}
        </div>
      </aside>

      <section className="workspace">
        {!selected ? (
          <div className="empty"><h1>Create your first task</h1><p>Describe a goal and the agent will plan, execute, and record each step.</p></div>
        ) : (
          <>
            <header className="workspace-header">
              <div><p className="eyebrow">Task #{selected.id}</p><h1>{selected.title}</h1></div>
              <span className={`status large ${selected.status}`}>{statusLabels[selected.status] || selected.status}</span>
            </header>
            <article className="prompt"><strong>Instruction</strong><p>{selected.prompt}</p></article>
            <section className="timeline">
              <h2>Execution log</h2>
              {(selected.logs || []).length === 0 && <p className="muted">Waiting for agent activity…</p>}
              {(selected.logs || []).map((log) => (
                <div key={log.id} className="log">
                  <time>{new Date(log.created_at).toLocaleTimeString()}</time>
                  <div><strong>{log.type}</strong><p>{log.message}</p></div>
                </div>
              ))}
            </section>
            {(selected.approvals || []).filter((item) => item.status === 'pending').map((approval) => (
              <aside className="approval" key={approval.id}>
                <div><strong>Approval required</strong><p>{approval.description}</p></div>
                <div className="approval-actions">
                  <button onClick={() => decideApproval(approval.id, 'approved')}>Approve</button>
                  <button className="secondary" onClick={() => decideApproval(approval.id, 'rejected')}>Reject</button>
                </div>
              </aside>
            ))}
          </>
        )}
      </section>
    </main>
  );
}
