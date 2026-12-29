#!/usr/bin/env node
// Writes the release notes of the commit checked out in the current folder to stdout: the pull requests,
// their summaries, what they added, changed, fixed and secured, and how to update.
//   node notes.mjs <owner/repo> <version>        needs gh with a token that reads the repository
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const SECTIONS = [
	['added', '✨ Added'],
	['changed', '♻️ Changed'],
	['fixed', '🐛 Fixed'],
	['security', '🔒 Security'],
];
const RAW = 'https://raw.githubusercontent.com/hyenayena/.github/main/banners';
// Releases have no picture on top for now: true puts banners/<repository>.png there, or default.png.
const BANNERS = false;
// Lines a tool signs its work with; they never reach a release.
const SIGNATURE = /^\W*(co-authored-by:|claude-session:|(🤖\s*)?generated (with|by) |_?requested by |https:\/\/claude\.ai\/)/iu;

const UPDATING = {
	yena: 'Run `yena update`. The app also looks for a new version once a day.',
	yenapi: 'Run `./yenapi update` on the server.',
	yenadoer: 'In yena run `doer binaries fetch`, then `doer install` prints the line for each machine.',
	yenapin: 'The pin offers the update by itself when it connects to yena.',
};
const updating = repo => UPDATING[repo] ?? `In yena run \`mod update ${repo}\`.`;

/** The template's sections of a pull request: {summary, updating: text; added, changed, fixed, security: string[]}. */
export function parseBody(body) {
	const text = {};
	let at = 'summary';
	let fence = false;
	for (const line of (body ?? '').replaceAll('\r', '').replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) fence = !fence;
		const heading = !fence && /^#{1,3}\s+(.+?)\s*$/.exec(line);
		if (heading) at = heading[1].toLowerCase();
		else if (fence || !(SIGNATURE.test(line) || /^\s*-{3,}\s*$/.test(line))) (text[at] ??= []).push(line);
	}
	const plain = name => (text[name] ?? []).join('\n').trim();
	const items = name => {
		const found = [];
		for (const line of text[name] ?? []) {
			const item = /^[-*]\s*(.*)$/.exec(line);
			if (item) found.push(item[1]);
			else if (found.length && line.trim()) found[found.length - 1] += `\n${line}`;
		}
		return found.map(i => i.trim()).filter(Boolean);
	};
	return {summary: plain('summary'), updating: plain('updating'), ...Object.fromEntries(SECTIONS.map(([s]) => [s, items(s)]))};
}

/** pulls: [{number, title, body}], oldest first; previous: the tag of the release before, if any. */
export function notes({repo, version, date, pulls, previous, banner}) {
	const name = repo.split('/')[1];
	const parsed = pulls.map(p => ({...p, ...parseBody(p.body)}));
	const out = banner ? [`![${name}](${RAW}/${banner}.png)`, ''] : [];
	const links = [];
	if (pulls.length) links.push(`**Pull request${pulls.length > 1 ? 's' : ''} ${pulls.map(p => `#${p.number}`).join(', ')}**`);
	links.push(date);
	if (previous) links.push(`[all changes since ${previous}](https://github.com/${repo}/compare/${previous}...v${version})`);
	out.push(links.join(' · '), '');
	for (const p of parsed) if (p.summary) out.push(p.summary, '');
	for (const [key, title] of SECTIONS) {
		const items = parsed.flatMap(p => p[key].map(text => ({text, number: p.number})));
		// A pull request that names no change is told by its title.
		if (key === 'changed') for (const p of parsed) if (!SECTIONS.some(([s]) => p[s].length)) items.push({text: p.title, number: p.number});
		// A release pull request may repeat a line of the one it brings.
		const seen = new Set();
		const lines = items.filter(i => !seen.has(i.text) && seen.add(i.text)).map(i => `- ${pulls.length > 1 ? i.text.replace(/(\n|$)/, ` (#${i.number})$1`) : i.text}`);
		if (lines.length) out.push(`### ${title}`, '', ...lines, '');
	}
	out.push('### ⬆️ Updating', '', updating(name));
	for (const p of parsed) if (p.updating) out.push('', p.updating);
	return `${out.join('\n')}\n`;
}

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const gh = url => JSON.parse(execFileSync('gh', ['api', url], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));

/** The merged pull requests that brought the commits since the previous release (all of them: the last commit's only). */
function pullsSince(repo, previous) {
	const commits = previous ? git('rev-list', '--reverse', `${previous}..HEAD`).split('\n').filter(Boolean) : [git('rev-parse', 'HEAD')];
	const found = new Map();
	for (const sha of commits) for (const p of gh(`repos/${repo}/commits/${sha}/pulls`)) if (p.merged_at && p.base.repo.full_name === repo) found.set(p.number, p);
	return [...found.values()].sort((a, b) => a.merged_at.localeCompare(b.merged_at));
}

function previousTag(version) {
	const tags = git('tag', '--merged', 'HEAD', '--sort=-v:refname', '--list', 'v*').split('\n');
	return tags.find(t => /^v\d+\.\d+\.\d+$/.test(t) && t !== `v${version}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const [repo, version] = process.argv.slice(2);
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^\d+\.\d+\.\d+$/.test(version ?? '')) {
		console.error('Usage: notes.mjs <owner/repo> <version>');
		process.exit(2);
	}
	const previous = previousTag(version);
	const name = repo.split('/')[1];
	const banner = BANNERS && (existsSync(path.join(import.meta.dirname, '..', 'banners', `${name}.png`)) ? name : 'default');
	const date = new Date().toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'});
	process.stdout.write(notes({repo, version, date, pulls: pullsSince(repo, previous), previous, banner}));
}
