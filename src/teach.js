// Teaches the agents one command: how to call another agent into the room. It is a small skill file in the folder of each tool.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'pixel-crew.js')
const h = os.homedir
const PLACES = {
  claude: () => process.env.CLAUDE_CONFIG_DIR || path.join(h(), '.claude'),
  codex: () => process.env.CODEX_HOME || path.join(h(), '.codex'),
  gemini: () => path.join(process.env.GEMINI_CLI_HOME || h(), '.gemini'),
}
const text = () => `---
name: pixel-crew
description: Use when the user asks to create or call another agent (Claude, Codex, Gemini or Antigravity) or to hand this work over to one.
---

Run this once, with claude, codex, gemini or antigravity:

    node "${BIN}" invite codex "What the new agent should do"

The whole conversation and the list of changed files are attached by themselves, so do not repeat them. In the text write in a few sentences only what the new agent should do and what is not clear from the conversation.

The command only asks. The user lets the new agent in on the page of Pixel Crew. Say that in one sentence and stop: do not wait for the new agent, do not check on it, and do not do its work yourself.
`
const files = () => Object.values(PLACES).map(f => f()).filter(d => fs.existsSync(d)).map(d => path.join(d, 'skills', 'pixel-crew', 'SKILL.md'))
const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }

export const taught = () => { const all = files(), now = text(); return all.length > 0 && all.every(f => read(f) === now) }
export function teach() { for (const f of files()) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text()) } return files() }
export function forget() { for (const f of files()) if (read(f)?.includes('name: pixel-crew')) fs.rmSync(path.dirname(f), { recursive: true }) }
