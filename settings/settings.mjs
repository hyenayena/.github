#!/usr/bin/env node
// The GitHub settings of every public hyenayena repository: branch and tag rules, merge methods, security features.
//   node settings/settings.mjs [<repo>...]           prints what differs; changes nothing
//   node settings/settings.mjs --apply [<repo>...]   changes it
// Needs gh signed in as an admin of the repositories (Yena's account).
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const OWNER = 'hyenayena';
const GITHUB_ACTIONS = 15368; // the app whose checks count; a status somebody else sets does not

/** Is everything in want also in have? Lists have to match whole, in any order. */
export function covers(have, want) {
	if (Array.isArray(want)) return Array.isArray(have) && have.length === want.length && want.every(w => have.some(h => covers(h, w)));
	if (want && typeof want === 'object') return Boolean(have) && typeof have === 'object' && Object.entries(want).every(([k, v]) => covers(have[k], v));
	return have === want;
}

/** The rules of a repository. develop: has it that branch; check: the name of the check its ci.yml ends with, if it ran. */
export function rulesets({develop, check}) {
	const branch = (name, rules) => ({name, target: 'branch', enforcement: 'active', bypass_actors: [], conditions: {ref_name: {include: [`refs/heads/${name}`], exclude: []}}, rules});
	const main = [
		{type: 'deletion'},
		{type: 'non_fast_forward'},
		{
			type: 'pull_request',
			parameters: {
				// develop lives on, so it is merged: squashed, its commits would come back in the next pull request as conflicts.
				allowed_merge_methods: [develop ? 'merge' : 'squash'],
				// One person works here, and nobody can approve their own pull request.
				required_approving_review_count: 0,
				dismiss_stale_reviews_on_push: false,
				require_code_owner_review: false,
				require_last_push_approval: false,
				required_review_thread_resolution: true,
			},
		},
	];
	if (check) {
		main.push({
			type: 'required_status_checks',
			parameters: {
				// The merge commits of main are not in develop, so there it could never be up to date; nothing else reaches main.
				strict_required_status_checks_policy: !develop,
				required_status_checks: [{context: check, integration_id: GITHUB_ACTIONS}],
			},
		});
	}
	return [
		branch('main', main),
		...(develop ? [branch('develop', [{type: 'deletion'}, {type: 'non_fast_forward'}])] : []),
		{name: 'release tags', target: 'tag', enforcement: 'active', bypass_actors: [], conditions: {ref_name: {include: ['refs/tags/v*'], exclude: []}}, rules: [{type: 'deletion'}, {type: 'non_fast_forward'}, {type: 'update'}]},
	];
}

/** The settings of the repository itself. The text of a pull request stays out of the commits. */
export const REPOSITORY = {
	allow_squash_merge: true,
	allow_merge_commit: true,
	allow_rebase_merge: false,
	squash_merge_commit_title: 'PR_TITLE',
	squash_merge_commit_message: 'BLANK',
	merge_commit_title: 'PR_TITLE',
	merge_commit_message: 'BLANK',
	security_and_analysis: {secret_scanning: {status: 'enabled'}, secret_scanning_push_protection: {status: 'enabled'}},
};
const WORKFLOW = {default_workflow_permissions: 'read', can_approve_pull_request_reviews: false};

function gh(method, url, body) {
	try {
		const out = execFileSync('gh', ['api', '-X', method, url, ...(body ? ['--input', '-'] : [])], {input: body && JSON.stringify(body), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024});
		return out ? JSON.parse(out) : {};
	} catch (err) {
		if (method === 'GET' && /HTTP 404/.test(err.stderr ?? '')) return undefined;
		throw new Error(`${method} ${url}: ${(err.stderr || err.message).trim()}`);
	}
}

/** The check a pull request has to pass, once it has run on GitHub under that name: a name that never comes would close main. */
function requiredCheck(repo, branches) {
	for (const branch of branches) {
		const names = new Set((gh('GET', `repos/${OWNER}/${repo}/commits/${branch}/check-runs?per_page=100&app_id=${GITHUB_ACTIONS}`)?.check_runs ?? []).map(c => c.name));
		for (const name of ['check', 'check / check']) if (names.has(name)) return name;
	}
	return undefined;
}

function setUp(repo, apply) {
	const base = `repos/${OWNER}/${repo}`;
	const step = (text, done, method, url, body) => {
		if (done) return;
		console.log(`  ${apply ? 'set' : 'would set'}: ${text}`);
		if (apply) gh(method, url, body);
	};
	console.log(repo);
	const branches = gh('GET', `${base}/branches?per_page=100`).map(b => b.name);
	if (!branches.includes('main')) return console.log('  no main branch, left alone');
	const develop = branches.includes('develop');
	const check = requiredCheck(repo, develop ? ['develop', 'main'] : ['main']);
	if (!check) console.log('  no CI check has run yet: none is required; run this again after the first one');

	const now = gh('GET', base);
	step('merge methods, commit texts, secret scanning with push protection', covers(now, REPOSITORY), 'PATCH', base, REPOSITORY);
	step('read-only token for workflows', covers(gh('GET', `${base}/actions/permissions/workflow`), WORKFLOW), 'PUT', `${base}/actions/permissions/workflow`, WORKFLOW);
	step('alerts about vulnerable packages', gh('GET', `${base}/vulnerability-alerts`), 'PUT', `${base}/vulnerability-alerts`);
	step('private reports of vulnerabilities', gh('GET', `${base}/private-vulnerability-reporting`)?.enabled, 'PUT', `${base}/private-vulnerability-reporting`);
	step('releases that cannot be changed', gh('GET', `${base}/immutable-releases`)?.enabled, 'PUT', `${base}/immutable-releases`);

	const existing = gh('GET', `${base}/rulesets?per_page=100`);
	for (const want of rulesets({develop, check})) {
		const id = existing.find(r => r.name === want.name && r.target === want.target)?.id;
		const have = id && gh('GET', `${base}/rulesets/${id}`);
		step(`rules of ${want.name}${want.name === 'main' && check ? `, with the check "${check}"` : ''}`, have && covers(have, want), id ? 'PUT' : 'POST', `${base}/rulesets${id ? `/${id}` : ''}`, want);
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	const apply = args.includes('--apply');
	const unknown = args.find(a => a.startsWith('-') && a !== '--apply');
	if (unknown) {
		console.error(`Unknown option ${unknown}. Usage: settings.mjs [--apply] [<repo>...]`);
		process.exit(2);
	}
	const named = args.filter(a => !a.startsWith('-'));
	const repos = named.length ? named : gh('GET', `users/${OWNER}/repos?per_page=100&type=owner`).filter(r => !r.private && !r.archived && !r.fork).map(r => r.name).sort();
	let failed = false;
	for (const repo of repos) {
		try {
			setUp(repo, apply);
		} catch (err) {
			failed = true;
			console.error(`  ${err.message}`);
		}
	}
	if (!apply) console.log('\nNothing was changed. To change it: --apply');
	process.exit(failed ? 1 : 0);
}
