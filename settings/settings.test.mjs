import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chmodSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {covers, rulesets} from './settings.mjs';

test('covers ignores what GitHub adds and sees what differs', () => {
	const [main] = rulesets({develop: true, check: 'check'});
	const have = structuredClone(main);
	have.id = 1;
	have.rules.reverse();
	have.rules.find(r => r.type === 'pull_request').parameters.required_reviewers = [];
	assert.ok(covers(have, main));
	have.rules.push({type: 'creation'});
	assert.ok(!covers(have, main));
	assert.ok(!covers({...main, enforcement: 'disabled'}, main));
	assert.ok(!covers({...main, bypass_actors: [{actor_id: 5}]}, main));
});

test('main takes develop by merge and other branches by squash', () => {
	const rule = (o, type) => rulesets(o)[0].rules.find(r => r.type === type)?.parameters;
	assert.deepEqual(rule({develop: true}, 'pull_request').allowed_merge_methods, ['merge']);
	assert.deepEqual(rule({develop: false}, 'pull_request').allowed_merge_methods, ['squash']);
	assert.equal(rule({develop: true}, 'required_status_checks'), undefined);
	assert.equal(rule({develop: false, check: 'check'}, 'required_status_checks').strict_required_status_checks_policy, true);
});

test('a run without --apply only reads; with it a second run has nothing left to do', () => {
	const dir = mkdtempSync(path.join(tmpdir(), 'settings-'));
	const log = path.join(dir, 'log');
	const state = path.join(dir, 'state.json');
	writeFileSync(state, JSON.stringify({'repos/hyenayena/pin': {name: 'pin'}, 'repos/hyenayena/pin/rulesets': []}));
	writeFileSync(path.join(dir, 'gh'), `#!${process.execPath}
const fs = require('node:fs');
const [, , method, full] = process.argv.slice(2);
const url = full.split('?')[0];
const state = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8'));
const input = process.argv.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : {enabled: true};
fs.appendFileSync(${JSON.stringify(log)}, method + ' ' + url + '\\n');
if (method === 'GET') {
	if (url.endsWith('/branches')) return console.log('[{"name":"main"},{"name":"develop"}]');
	if (url.endsWith('/check-runs')) return console.log('{"check_runs":[{"name":"check / check"}]}');
	if (!(url in state)) { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
	return console.log(JSON.stringify(state[url]));
}
if (method === 'POST') { const id = state[url].length + 1; state[url].push({...input, id}); state[url + '/' + id] = {...input, id}; }
else state[url] = {...state[url], ...input};
fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(state));
`);
	chmodSync(path.join(dir, 'gh'), 0o755);
	const run = (...args) => {
		writeFileSync(log, '');
		const out = execFileSync(process.execPath, [path.join(import.meta.dirname, 'settings.mjs'), ...args, 'pin'], {encoding: 'utf8', env: {...process.env, PATH: `${dir}:${process.env.PATH}`}});
		return {out, writes: readFileSync(log, 'utf8').split('\n').filter(l => l && !l.startsWith('GET'))};
	};
	const dry = run();
	assert.deepEqual(dry.writes, []);
	assert.match(dry.out, /would set: rules of main, with the check "check \/ check"/);
	assert.equal(run('--apply').writes.length, 8);
	const again = run('--apply');
	assert.deepEqual(again.writes, []);
	assert.equal(again.out, 'pin\n');
});
