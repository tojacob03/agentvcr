import { parseClaude, parseClaudeSdk } from './claude.js';
import { parseCodex } from './codex.js';
import { parseCursor } from './cursor.js';
import { parseGemini } from './gemini.js';
import { parseOpenCode } from './opencode.js';
import { parseCline } from './cline.js';
import { parseQwen } from './qwen.js';
import { parseAider } from './aider.js';
import { parseCopilot } from './copilot.js';
import { detectAgent } from './detect.js';
import { makeRedactor, deepMap } from './redact.js';

// Parse any supported transcript and optionally mask it. No Node APIs, so the
// same code runs in the CLI and on the website.
export function parseTranscript(raw, { path = '', redact = true, home = '', user = '', secrets = [], thinking = false, sidechains = false, title, cwd = '' } = {}) {
  const agent = detectAgent(path, raw.slice(0, 65536));
  const parsers = {
    codex: () => parseCodex(raw, { thinking }),
    cursor: () => parseCursor(raw),
    gemini: () => parseGemini(raw, { thinking }),
    opencode: () => parseOpenCode(raw),
    cline: () => parseCline(raw, { path, cwd, thinking }),
    qwen: () => parseQwen(raw, { thinking }),
    aider: () => parseAider(raw, { path }),
    copilot: () => parseCopilot(raw, { thinking }),
    claude: () => parseClaude(raw, { thinking, sidechains }),
    'claude-sdk': () => parseClaudeSdk(raw, { thinking, sidechains }),
  };
  let session = parsers[agent]();
  if (title) session.title = title;
  let redactions = 0;
  if (redact) {
    const r = makeRedactor({ home, user, secrets });
    session = deepMap(session, r);
    redactions = r.count;
  }
  return { session, redactions };
}
