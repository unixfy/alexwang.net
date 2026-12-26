// Directus's Live Preview: the page's own address with ?preview=<id>&version=<key>&secret=<secret>.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeCms } from '../helpers/cms.js';
import { fixtures } from '../helpers/fixtures.js';

const env = vi.hoisted(() => /** @type {Record<string, string | undefined>} */ ({}));
vi.mock('$app/env/private', () => ({
	get TURNSTILE_SECRET_KEY() {
		return undefined;
	},
	get DIRECTUS_COMMENTS_TOKEN() {
		return env.token;
	},
	get PREVIEW_SECRET() {
		return env.secret;
	}
}));
vi.mock('$app/env/public', () => ({ TURNSTILE_SITE_KEY: undefined }));

import * as post from '../../src/routes/blog/[slug]/+page.server.js';
import * as project from '../../src/routes/project/[project]/+page.server.js';
import * as cmsPage from '../../src/routes/[slug]/+page.server.js';

const DRAFT = {
	id: 'p1',
	slug: 'unpublished',
	title: 'Not out yet',
	content: { blocks: [{ type: 'paragraph', data: { text: 'Secret words' } }] },
	date_published: null,
	redirect_url: 'https://example.com/elsewhere'
};

/** @type {{ url: URL, auth: string | null }[]} */
let calls;
/** Rows by collection, as only the service account may read them; `versions` are what is saved in "draft". */
/** @type {Record<string, any[]>} */
let rows;
/** @type {Record<string, any[]>} */
let versions;
/** @type {typeof globalThis.fetch} */
let fetch;

beforeEach(() => {
	env.token = 'service-token';
	env.secret = 'dummy-secret';
	calls = [];
	rows = { posts: [DRAFT], projects: [], pages: [] };
	versions = {};
	const open = fakeCms(fixtures());
	fetch = /** @type {any} */ (
		async (/** @type {any} */ input, /** @type {any} */ init) => {
			const url = new URL(String(input));
			const auth = new Headers(init?.headers).get('authorization');
			calls.push({ url, auth });
			if (!auth) return open(input, init);
			const collection = /** @type {string} */ (url.pathname.split('/').pop());
			const id = JSON.parse(url.searchParams.get('filter') ?? '{}').id._eq;
			const from = url.searchParams.has('version') ? versions : rows;
			return Response.json({ data: (from[collection] ?? []).filter((r) => r.id === id) });
		}
	);
});

/** Run a load as a preview; returns its data and the headers it set. */
async function preview(/** @type {any} */ route, /** @type {string} */ query, params = {}) {
	/** @type {Record<string, string>} */
	const headers = {};
	const data = await route.load({
		fetch,
		params,
		url: new URL(`https://alexwang.net/x?${query}`),
		setHeaders: (/** @type {any} */ h) => Object.assign(headers, h)
	});
	return { data, headers };
}

describe('preview', () => {
	test('a draft post is rendered, unindexed and unkept, and its redirect is not followed', async () => {
		const { data, headers } = await preview(post, 'preview=p1&secret=dummy-secret', { slug: 'x' });
		expect(data.title).toBe('Not out yet');
		expect(data.body).toContain('Secret words');
		expect(data.robots).toBe('noindex');
		expect(headers).toEqual({
			'cache-control': 'private, no-store',
			'referrer-policy': 'no-referrer'
		});
	});

	test('the service token is used for the item alone and never reaches the page', async () => {
		const { data } = await preview(post, 'preview=p1&secret=dummy-secret', { slug: 'x' });
		expect(calls.filter((c) => c.auth).map((c) => [c.url.pathname, c.auth])).toEqual([
			['/items/posts', 'Bearer service-token']
		]);
		expect(calls.length).toBeGreaterThan(1);
		expect(JSON.stringify(data)).not.toMatch(/service-token|dummy-secret/);
	});

	test('a saved version is shown, or the item itself when it has none', async () => {
		versions.posts = [{ ...DRAFT, title: 'Edited' }];
		const query = 'preview=p1&version=draft&secret=dummy-secret';
		expect((await preview(post, query)).data.title).toBe('Edited');
		expect(calls[0].url.searchParams.get('version')).toBe('draft');

		versions.posts = [];
		expect((await preview(post, query)).data.title).toBe('Not out yet');
	});

	test.each(['', 'main', 'published'])('version "%s" is the item itself', async (version) => {
		await preview(post, `preview=p1&version=${version}&secret=dummy-secret`);
		expect(calls.some((c) => c.url.searchParams.has('version'))).toBe(false);
	});

	test.each([
		['a wrong secret', 'preview=p1&secret=nope', {}],
		['no secret', 'preview=p1', {}],
		['no secret configured', 'preview=p1&secret=', { secret: undefined }],
		['no service account', 'preview=p1&secret=dummy-secret', { token: undefined }]
	])('%s is refused before the CMS is asked', async (_, query, change) => {
		Object.assign(env, change);
		for (const route of [post, project, cmsPage])
			await expect(preview(route, query)).rejects.toMatchObject({ status: 403 });
		expect(calls).toEqual([]);
	});

	test('an unknown item is a 404', async () => {
		await expect(preview(post, 'preview=zz&secret=dummy-secret')).rejects.toMatchObject({
			status: 404
		});
	});

	test('draft projects and pages', async () => {
		rows.projects = [{ id: 'a', slug: 'new', title: 'New project', content_html: '<p>Soon</p>' }];
		rows.pages = [{ id: 'b', slug: 'uses', title: 'Uses', content_html: '<p>Things</p>' }];
		const a = await preview(project, 'preview=a&secret=dummy-secret', { project: 'new' });
		expect(a.data).toMatchObject({ title: 'New project', index: -1, robots: 'noindex' });
		const b = await preview(cmsPage, 'preview=b&secret=dummy-secret', { slug: 'uses' });
		expect(b.data).toMatchObject({ title: 'Uses', next: null, robots: 'noindex' });
	});

	test('an ordinary visit never uses the service account', async () => {
		await preview(post, 'secret=dummy-secret', { slug: 'post-1' });
		expect(calls.every((c) => c.auth === null)).toBe(true);
		const filter = /** @type {string} */ (calls[0].url.searchParams.get('filter'));
		expect(filter).toContain('"status":{"_eq":"published"}');
	});
});
