import { describe, expect, test, vi } from 'vitest';
import { readItems } from '@directus/sdk';
import getDirectusInstance, { describe as line } from '#lib/directus.js';

describe('describe', () => {
	test('joins the messages of an SDK error', () => {
		expect(line({ errors: [{ message: 'a' }, { message: 'b' }], response: {} })).toBe('a; b');
		expect(line({ errors: ['plain', null] })).toBe('plain; ');
	});
	test('uses an Error message or the value as text', () => {
		expect(line(new Error('boom'))).toBe('boom');
		expect(line('text')).toBe('text');
		expect(line(undefined)).toBe('undefined');
		expect(line({ errors: 'not an array' })).toBe('[object Object]');
	});
});

describe('getDirectusInstance', () => {
	test('every read reaches the CMS, as the SDK makes it', async () => {
		const f = vi.fn(async (/** @type {any} */ _url, /** @type {any} */ _init) =>
			Response.json({ data: [{ slug: 'a' }] })
		);
		const directus = getDirectusInstance(/** @type {any} */ (f));
		for (let i = 0; i < 2; i++)
			expect(await directus.request(readItems('posts', { fields: ['slug'] }))).toEqual([
				{ slug: 'a' }
			]);
		expect(f).toHaveBeenCalledTimes(2);
		// Directus's own cache is left to do its work
		const [url, init] = f.mock.calls[0];
		expect(String(url)).toBe('https://cms.alexwang.net/items/posts?fields=slug');
		expect(new Headers(init.headers).has('cache-control')).toBe(false);
	});

	test('works without a fetch', () => {
		expect(getDirectusInstance().url.href).toBe('https://cms.alexwang.net/');
	});
});
