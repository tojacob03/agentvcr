# Changelog

## Unreleased

- [Stats page](https://tojacob03.github.io/agentvcr/stats/): npm downloads per day, people cloning the repo, stars and repositories using the Action, collected once a day by a workflow into `stats.json` on the `stats` branch. GitHub keeps clone counts for 14 days only; the workflow keeps them for good.
- Plugin: an icon for the plugin directory, and `/agentvcr:replay` no longer pre-approves `npx` through `allowed-tools`, so Claude Code asks before running it, as the directory requires.
- `/agentvcr:replay` runs the CLI version it was released with (`agentvcr-cli@0.8.0`) instead of `@latest`, so the code a reviewer approved is the code that runs. A test keeps the plugin version, the pinned CLI version and `package.json` in step.
- A [privacy policy](https://tojacob03.github.io/agentvcr/privacy/) for the CLI, plugin, Action and website, linked from the site, the README and the plugin manifest, which now also sets its display name, documentation and support links.

## 0.8.0

- GitHub Copilot CLI support ([#2](https://github.com/tojacob03/agentvcr/issues/2)), read from the session event schema in `@github/copilot-sdk` and the tool definitions in the CLI itself: `~/.copilot/session-state/<id>/events.jsonl` (or `$COPILOT_HOME`), matched to your project by the working folder in `session.start`. Prompts, answers, shell commands with output, edits and new files as diffs (`edit`, `create`, `str_replace_editor`, `apply_patch`), searches, todos, subagent tasks, MCP calls and token usage. A session id finds it even though every file is named `events.jsonl`.

## 0.7.1

- Masking catches secrets in any format: the exact values of secret-looking environment variables (`KEY`, `TOKEN`, `SECRET`, `PASSWORD`, …) and of a `.env` / `.env.local` in the folder you run agentvcr from are masked as `[env:NAME]` before the patterns run. Values under eight characters and paths are skipped. Suggested in a comment on the launch post ([#6](https://github.com/tojacob03/agentvcr/issues/6)).
- Security: the share viewer plays gists anyone can write, and counts from the replay data went into the page unchecked, so a crafted gist could run script on the viewer's site. The player now turns every count into a number before drawing; a smoke test plays such a replay. Replays the CLI writes were not affected, since it computes those counts itself.

## 0.7.0

- Aider support, read from aider's own source: the last run in `.aider.chat.history.md`, with edits as diffs (search/replace blocks and udiff), blocks that failed to apply marked, commands, commits and token usage. The website accepts the file too.
- The summary says "An Aider session" and "An OpenCode session" instead of "A …".
- `--subagents` reads the subagent transcripts newer Claude Code keeps in `<session>/subagents/` and merges them in by time; a subagent's task no longer shows as if you had typed it.

## 0.6.0

- Qwen Code support, read from its source: `~/.qwen/projects/*/chats/*.jsonl`, following the `parentUuid` chain from the last record so rewound turns stay out, as Qwen Code does when it resumes. Edits and writes use the before/after content Qwen Code records, so diffs are exact.
- Cline support, read from Cline's own source: SDK sessions in `~/.cline/data/sessions` (working directory from the manifest next to them) and tasks from before the SDK (`ui_messages.json`), which is also the format of Roo Code and older Kilo Code tasks. Commands with output, edits as diffs (search/replace blocks, patches, unified diffs), searches, MCP calls and token usage. `agentvcr last` finds them per project, and the website plays a dropped file.
- Kilo Code's CLI is built on OpenCode: `kilo export <id> > session.json` plays as an OpenCode session.

## 0.5.0

- Clips: `-o clip.mp4` or `-o clip.gif` records the replay with your installed Chrome and ffmpeg (frame by frame on a controlled clock, so it is smooth on any machine).
- Runs of three or more closed calls of the same tool fold into one row ("Read 11 files", "cursor-ide-browser, 8 times") that counts up during playback and opens on click; deep links into a run open it. MCP calls group by server.
- A browser smoke test (`npm run smoke`) checks the player, the share viewer and the landing page in headless Chrome, in CI too.
- [How agentvcr works](https://tojacob03.github.io/agentvcr/how-it-works/): the formats and their quirks, the masking rules, sharing without a server and how the player stays fast.

## 0.4.0

- The GitHub Action's pull request comment now includes the transcript, folded, so reviewers see how the change came about without downloading anything. Long runs are cut to fit GitHub's comment limit.
- Markdown export: `-o session.md` writes a transcript with each tool call folded into a `<details>` block, ready for pull requests, issues and docs.

## 0.3.1

- Skipping to the end, reading the whole transcript or opening a deep link late in a long session no longer blocks the page: 11 ms instead of 4.9 s for a session with 5,000 tool calls.
- Published on npm as `agentvcr-cli` (`agentvcr` was blocked as too similar to an existing package). The installed command is still `agentvcr`.

## 0.3.0

- GitHub Action: `uses: tojacob03/agentvcr@v0` replays the agent run of a job, uploads it as an artifact and comments on the pull request.
- OpenCode support via `opencode export`, current and older formats.
- Claude Code SDK output (`claude -p` JSON and claude-code-action's execution file).
- Chapters for sessions with several prompts; tokens in and out in the summary.
- `--json` output for scripts and CI; `&embed` for iframes in blog posts.
- More secret patterns: Hugging Face, OpenRouter, Groq, Replicate, Supabase, SendGrid, Mapbox, Slack and Discord webhooks.

## 0.2.0

- `--share`: upload the masked replay as a secret gist and get a link to the hosted player.
- Cursor and Gemini CLI support.
- Claude Code plugin with `/agentvcr:replay`.
- Website with an in-browser player: drop a transcript and it plays, nothing uploaded.
- The player looks like a VCR: blue-screen summary with a diffstat, a waveform of the session, a counter of real working time, direct 1×/2×/4×/8× speed buttons.

## 0.1.0

- First release: Claude Code and Codex sessions to one self-contained HTML replay with local secret masking.
