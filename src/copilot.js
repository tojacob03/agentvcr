// GitHub Copilot CLI: ~/.copilot/session-state/<session id>/events.jsonl (COPILOT_HOME
// moves ~/.copilot). Each line is one session event {type, data, id, parentId,
// timestamp}, the same events the Copilot SDK streams (see session-events.d.ts in
// @github/copilot-sdk). Events marked ephemeral, such as title changes and per-call
// usage, are never written to disk, so the title falls back to the first prompt.

import { truncate, firstLine, computeStats, cleanPrompt } from './session.js';
import { toolEvent } from './claude.js';
import { patch } from './codex.js';

export function parseCopilot(raw, { thinking = false } = {}) {
  const meta = { agent: 'Copilot CLI', title: '', cwd: '', branch: '', model: '', version: '' };
  const events = [];
  const tools = new Map(); // toolCallId -> tool event
  const outTokens = { messages: 0 };
  const shutdown = { in: 0, out: 0, seen: false };
  let title = '';

  const addTool = (call, ts) => {
    if (!call?.toolCallId || tools.has(call.toolCallId)) return tools.get(call?.toolCallId);
    if (call.parentToolCallId || HIDDEN.has(call.toolName ?? call.name)) { tools.set(call.toolCallId, null); return null; }
    const ev = copilotTool(call, meta.cwd, ts);
    tools.set(call.toolCallId, ev);
    events.push(ev);
    return ev;
  };

  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    const d = e?.data || {};
    const ts = e.timestamp || null;
    switch (e?.type) {
      case 'session.start':
      case 'session.resume':
        if (d.copilotVersion) meta.version = d.copilotVersion;
        if (d.selectedModel && !meta.model) meta.model = d.selectedModel;
        context(meta, d.context);
        break;
      case 'session.context_changed':
        context(meta, d);
        break;
      case 'session.model_change':
        if (d.newModel && !meta.model) meta.model = d.newModel;
        break;
      case 'session.title_changed':
        if (d.title) title = d.title;
        break;
      case 'user.message': {
        if (d.parentAgentTaskId) break;
        const text = cleanPrompt(d.content || '');
        if (text) events.push({ type: 'prompt', text, ts });
        break;
      }
      case 'assistant.reasoning':
        if (thinking && d.content?.trim() && !e.agentId) events.push({ type: 'thinking', text: d.content, ts });
        break;
      case 'assistant.message': {
        if (d.parentToolCallId || e.agentId) break;
        if (d.model && !meta.model) meta.model = d.model;
        outTokens.messages += d.outputTokens || 0;
        if (thinking && d.reasoningText?.trim()) events.push({ type: 'thinking', text: d.reasoningText, ts });
        if (d.content?.trim()) events.push({ type: 'text', text: d.content, ts });
        for (const r of d.toolRequests || []) addTool({ ...r, toolName: r.name }, ts);
        break;
      }
      case 'tool.execution_start': {
        const ev = addTool(d, ts);
        // The request in assistant.message names the call; the start carries the time it ran.
        if (ev && ts) ev.ts = ts;
        break;
      }
      case 'tool.execution_complete': {
        const ev = tools.get(d.toolCallId);
        if (!ev) break;
        ev.end = ts;
        ev.error = d.success === false;
        const out = d.success === false ? d.error?.message || resultText(d.result) : resultText(d.result);
        ev.output = ev.kind === 'read' ? truncate(out, 30, 3000) : truncate(out);
        break;
      }
      case 'abort':
        events.push({ type: 'note', text: 'Interrupted by user', ts });
        break;
      case 'session.compaction_complete':
        if (d.success) events.push({ type: 'note', text: 'Context compacted', ts });
        break;
      case 'session.error':
        if (d.message) events.push({ type: 'note', text: firstLine(d.message, 120), ts });
        break;
      case 'session.shutdown':
        // One per run of the CLI; a resumed session writes another.
        shutdown.seen = true;
        for (const m of Object.values(d.modelMetrics || {})) {
          shutdown.in += m?.usage?.inputTokens || 0;
          shutdown.out += m?.usage?.outputTokens || 0;
        }
        break;
    }
  }

  meta.title = firstLine(title || events.find((e) => e.type === 'prompt')?.text || 'Untitled session', 80);
  const tokens = shutdown.seen ? { in: shutdown.in, out: shutdown.out || outTokens.messages } : { in: 0, out: outTokens.messages };
  const stamps = events.flatMap((e) => [e.ts, e.end]).filter(Boolean).sort();
  return { ...meta, startedAt: stamps[0] || null, endedAt: stamps.at(-1) || null, events, stats: { ...computeStats(events), tokens } };
}

function context(meta, c) {
  if (!c) return;
  if (c.cwd) meta.cwd = c.cwd;
  if (c.branch) meta.branch = c.branch;
}

// Bookkeeping tools the model calls that say nothing about the work.
const HIDDEN = new Set(['report_intent', 'read_bash', 'stop_bash', 'list_bash', 'read_powershell', 'stop_powershell', 'list_powershell']);

const SHELLS = new Set(['bash', 'powershell', 'shell', 'local_shell']);

// Copilot CLI tool names, translated to Claude Code's so they render the same.
const MAP = {
  view: (a) => ['Read', { file_path: a.path }],
  create: (a) => ['Write', { file_path: a.path, content: a.file_text ?? '' }],
  edit: (a) => ['Edit', { file_path: a.path, old_string: a.old_str ?? '', new_string: a.new_str ?? '' }],
  str_replace: (a) => ['Edit', { file_path: a.path, old_string: a.old_str ?? '', new_string: a.new_str ?? '' }],
  insert: (a) => ['Edit', { file_path: a.path, old_string: '', new_string: a.new_str ?? a.text ?? '' }],
  grep: (a) => ['Grep', { pattern: a.pattern, path: [].concat(a.paths ?? a.path ?? []).join(', ') }],
  rg: (a) => ['Grep', { pattern: a.pattern, path: [].concat(a.paths ?? a.path ?? []).join(', ') }],
  glob: (a) => ['Glob', { pattern: a.pattern, path: a.path }],
  web_fetch: (a) => ['WebFetch', { url: a.url }],
  fetch: (a) => ['WebFetch', { url: a.url }],
  web_search: (a) => ['WebSearch', { query: a.query }],
  task: (a) => ['Task', { description: a.description || a.name || a.agent_type, prompt: a.prompt }],
  update_todo: (a) => ['TodoWrite', { todos: todos(a.todos) }],
};

function copilotTool(call, cwd, ts) {
  let name = call.toolName || call.name || 'tool';
  let args = call.arguments ?? {};
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = { input: args }; } }
  if (name === 'str_replace_editor' && MAP[args.command]) name = args.command;

  let ev;
  if (SHELLS.has(name)) ev = toolEvent('Bash', { command: args.command, description: args.description }, cwd, ts);
  else if (name === 'write_bash' || name === 'write_powershell') ev = toolEvent('Bash', { command: args.input ?? '', description: 'input to a running command' }, cwd, ts);
  else if (name === 'apply_patch') ev = patch({ type: 'tool', name, ts, end: null, output: '', error: false }, args.input ?? args.patch ?? '', cwd);
  else if (MAP[name]) ev = toolEvent(...MAP[name](args), cwd, ts);
  else if (call.mcpServerName) ev = toolEvent(`mcp__${call.mcpServerName}__${call.mcpToolName || name}`, args, cwd, ts);
  else ev = toolEvent(name, args, cwd, ts);
  ev.name = call.toolName || call.name || ev.name;
  return ev;
}

// update_todo takes a Markdown checklist.
function todos(list) {
  if (Array.isArray(list)) return list.map((t) => ({ content: t.content || t.title || t.text || '', status: t.status || 'pending' }));
  return String(list ?? '').split('\n').map((l) => l.match(/^\s*[-*]\s*\[( |x|X|~|-)\]\s*(.+)$/)).filter(Boolean)
    .map(([, mark, text]) => ({ content: text.trim(), status: mark === ' ' ? 'pending' : mark === '~' || mark === '-' ? 'in_progress' : 'completed' }));
}

function resultText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  if (typeof r.content === 'string' && r.content) return r.content;
  if (Array.isArray(r.contents)) return r.contents.map((c) => c?.text || '').join('\n');
  return r.detailedContent || '';
}
