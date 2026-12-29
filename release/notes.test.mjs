import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {notes, parseBody} from './notes.mjs';

const base = {repo: 'hyenayena/pin', version: '0.11.8', date: '29 December 2026', previous: 'v0.11.7', banner: 'pin'};

test('the empty template gives nothing', () => {
	const body = readFileSync(new URL('../PULL_REQUEST_TEMPLATE.md', import.meta.url), 'utf8');
	assert.deepEqual(parseBody(body), {summary: '', updating: '', added: [], changed: [], fixed: [], security: []});
	assert.match(notes({...base, pulls: [{number: 3, title: 'Faster eyes', body}]}), /### ♻️ Changed\n\n- Faster eyes\n/);
	assert.match(notes({...base, pulls: [{number: 3, title: 'Faster eyes', body: null}]}), /- Faster eyes\n/);
});

test('without a banner the notes begin with the pull requests', () => {
	const pulls = [{number: 3, title: 'Faster eyes', body: null}];
	assert.match(notes({...base, pulls, banner: false}), /^\*\*Pull request #3\*\*/);
	assert.match(notes({...base, pulls}), /^!\[pin\]/);
});

test('changes of several pull requests are grouped, each with its number when there are several, a repeated one once', () => {
	const text = notes({...base, pulls: [
		{number: 4, title: 'a', body: '## Fixed\r\n- One line\r\n  and its next\r\n- Two\r\n## Added\r\n* New'},
		{number: 5, title: 'b', body: 'Why it is.\n\n## Fixed\n- Two\n- Three\n\n## Updating\nRestart it.'},
	]});
	assert.match(text, /\*\*Pull requests #4, #5\*\* · 29 December 2026 · \[all changes since v0\.11\.7\]\(https:\/\/github\.com\/hyenayena\/pin\/compare\/v0\.11\.7\.\.\.v0\.11\.8\)\n\nWhy it is\.\n/);
	assert.match(text, /### ✨ Added\n\n- New \(#4\)\n\n### 🐛 Fixed\n\n- One line \(#4\)\n  and its next\n- Two \(#4\)\n- Three \(#5\)\n/);
	assert.match(text, /mod update pin`\.\n\nRestart it\.\n$/);
	assert.ok(!text.includes('Security') && !text.includes('Changed'));
});

test('signatures of tools are left out, changes about them stay', () => {
	const body = '<!-- x -->\n_Requested by **A** · [thread](https://claude.ai/x)_\n\n## Summary\nThe point.\n\n## Changed\n- Claude Code runs at a fixed version\n\n---\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_1\nCo-Authored-By: Claude <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_1';
	const text = notes({...base, pulls: [{number: 6, title: 't', body}]});
	assert.match(text, /The point\.\n\n### ♻️ Changed\n\n- Claude Code runs at a fixed version\n\n### ⬆️/);
	assert.doesNotMatch(text, /generated|co-authored|session|requested|---/i);
});
