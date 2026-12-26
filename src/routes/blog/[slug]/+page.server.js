import { TURNSTILE_SECRET_KEY, DIRECTUS_COMMENTS_TOKEN } from '$app/env/private';
import { TURNSTILE_SITE_KEY } from '$app/env/public';
import { createDirectus, rest, staticToken, readItems, createItem } from '@directus/sdk';
import { fail } from '@sveltejs/kit';
import getDirectusInstance, { describe } from '#lib/directus.js';
import { error, redirect } from '@sveltejs/kit';
import { ORIGIN, visible, categoriesOf, asset, readingMinutes } from '#lib/blog.js';
import { PERSON, crumbs } from '#lib/ld.js';
import { CMS } from '#lib/url.js';
import { render } from '#lib/editorjs.js';
import { excerpt } from '#lib/excerpt.js';
import { previewed } from '#lib/preview.server.js';

const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** What a post's page reads of it. */
const FIELDS = [
	'title',
	'slug',
	'excerpt',
	'content',
	'date_published',
	'featured_image',
	'comments_enabled',
	'redirect_url',
	'seo_description',
	'seo_noindex',
	'seo_nofollow',
	'seo_noarchive',
	'categories.is_primary',
	'categories.categories_id.name',
	'categories.categories_id.slug',
	'tags.tags_id.name',
	'tags.tags_id.slug'
];

// The whole page is loaded here, not in a universal load: the post's body is read and rendered on the
// server, and a universal load would send the CMS's copy of it to the browser as well.
export async function load({ fetch, params, url, setHeaders }) {
	const directus = getDirectusInstance(fetch);

	const preview = await previewed({ fetch, url, setHeaders }, 'posts', FIELDS);
	const [post] = /** @type {any[]} */ (
		preview
			? [preview]
			: await directus.request(
					readItems('posts', {
						fields: FIELDS,
						filter: { _and: [visible(), { slug: { _eq: params.slug } }] },
						limit: 1
					})
				)
	);
	if (!post) error(404, 'Post not found');

	// a stub that stands in for something published elsewhere
	if (post.redirect_url && !preview) redirect(307, post.redirect_url, { external: true });

	const when = post.date_published;
	const neighbour = (/** @type {'older' | 'newer'} */ which) =>
		directus
			.request(
				readItems('posts', {
					fields: ['title', 'slug', 'date_published', 'featured_image'],
					filter: {
						_and: [
							visible(),
							{ slug: { _neq: post.slug } },
							{ date_published: { [which === 'older' ? '_lte' : '_gte']: when } }
						]
					},
					sort: [which === 'older' ? '-date_published' : 'date_published'],
					limit: 1
				})
			)
			.then((rows) => rows[0] ?? null)
			.catch(() => null);

	const [older, newer, comments] = await Promise.all([
		neighbour('older'),
		neighbour('newer'),
		post.comments_enabled
			? directus
					.request(
						readItems('comments', {
							fields: ['id', 'parent', 'author_name', 'content', 'date_created'],
							filter: {
								_and: [{ status: { _eq: 'published' } }, { post: { slug: { _eq: post.slug } } }]
							},
							sort: ['date_created'],
							limit: -1
						})
					)
					.catch((/** @type {unknown} */ err) => {
						console.error(`Directus comments unavailable: ${describe(err)}`);
						return null;
					})
			: []
	]);

	const body = render(post.content);
	const robots = [
		(post.seo_noindex || preview) && 'noindex',
		post.seo_nofollow && 'nofollow',
		post.seo_noarchive && 'noarchive'
	]
		.filter(Boolean)
		.join(', ');

	const categories = categoriesOf(post);
	const tags = (post.tags ?? []).map((/** @type {any} */ t) => t.tags_id).filter(Boolean);
	const description = post.seo_description || excerpt(post.excerpt, 200) || excerpt(body.html, 200);
	const image = asset(post.featured_image, 1200);

	const { content, ...rest } = post;
	return {
		post: {
			...rest,
			categories,
			tags
		},
		body: body.html,
		headings: body.headings,
		minutes: readingMinutes(body.words),
		words: body.words,
		older,
		newer,
		comments,
		// without all three settings nobody can post, so the form is replaced by a note
		turnstileSiteKey:
			TURNSTILE_SITE_KEY && TURNSTILE_SECRET_KEY && DIRECTUS_COMMENTS_TOKEN
				? TURNSTILE_SITE_KEY
				: '',
		title: post.title,
		description,
		image,
		ogType: 'article',
		robots: robots || undefined,
		ld: [
			{
				'@type': 'BlogPosting',
				headline: post.title,
				description,
				image: image ? [image] : undefined,
				datePublished: post.date_published,
				url: `${ORIGIN}/blog/${post.slug}`,
				mainEntityOfPage: `${ORIGIN}/blog/${post.slug}`,
				articleSection: categories[0]?.name,
				keywords: tags.map((/** @type {any} */ t) => t.name).join(', ') || undefined,
				wordCount: body.words,
				inLanguage: 'en',
				author: PERSON,
				publisher: PERSON
			},
			crumbs([
				['Home', '/'],
				['Blog', '/blog'],
				.../** @type {[string, string][]} */ (
					categories.slice(0, 1).map((c) => [c.name, `/blog/category/${c.slug}`])
				),
				[post.title, `/blog/${post.slug}`]
			])
		]
	};
}

export const actions = {
	// Comments are written here, not by the browser: the captcha is checked first, and only this
	// server holds a token that can create them (always as drafts, awaiting moderation).
	async comment({ request, params, fetch, getClientAddress }) {
		const form = await request.formData();
		// line endings as one character each, and no stray control characters
		const text = (/** @type {string} */ key) =>
			String(form.get(key) ?? '')
				.replace(/\r\n?/g, '\n')
				// eslint-disable-next-line no-control-regex
				.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
				.trim();

		// a bot filled the hidden field: look like it worked
		if (text('website')) return { sent: true };

		const values = {
			author_name: text('name').replace(/\s+/g, ' '),
			author_email: text('email'),
			content: text('content')
		};
		if (
			!values.author_name ||
			!values.content ||
			!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.author_email)
		) {
			return fail(400, { error: 'Please fill in your name, a valid email and a comment.', values });
		}
		if (
			values.author_name.length > 100 ||
			values.author_email.length > 200 ||
			values.content.length > 5000
		) {
			return fail(400, { error: 'That comment is too long.', values });
		}

		if (!TURNSTILE_SECRET_KEY || !DIRECTUS_COMMENTS_TOKEN) {
			console.error(
				'Comments are not configured: TURNSTILE_SECRET_KEY or DIRECTUS_COMMENTS_TOKEN is missing'
			);
			return fail(503, { error: 'Comments can’t be posted right now.', values });
		}

		const token = text('cf-turnstile-response');
		if (!token) {
			return fail(400, {
				error: 'The spam check didn’t run. Reload the page and try again.',
				values
			});
		}
		const check = new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token });
		try {
			check.set('remoteip', getClientAddress());
		} catch {
			// no client address here: the check works without it
		}
		const verdict = await fetch(VERIFY, {
			method: 'POST',
			body: check,
			signal: AbortSignal.timeout(8000)
		})
			.then((res) => res.json())
			.catch(() => null);
		if (!verdict) {
			return fail(503, {
				error: 'The spam check couldn’t be reached. Please try again in a moment.',
				values
			});
		}
		if (!verdict.success) {
			return fail(400, { error: 'The spam check didn’t pass. Please try again.', values });
		}

		try {
			const directus = createDirectus(CMS, { globals: { fetch } })
				.with(staticToken(DIRECTUS_COMMENTS_TOKEN))
				.with(rest());
			const [post] = await directus.request(
				readItems('posts', {
					fields: ['id', 'comments_enabled'],
					filter: { _and: [visible(), { slug: { _eq: params.slug } }] },
					limit: 1
				})
			);
			if (!post?.comments_enabled)
				return fail(404, { error: 'Comments are closed on this post.', values });

			// a reply must answer a comment on this same post
			let parent = null;
			if (text('parent')) {
				const [found] = await directus.request(
					readItems('comments', {
						fields: ['id'],
						filter: { _and: [{ id: { _eq: text('parent') } }, { post: { _eq: post.id } }] },
						limit: 1
					})
				);
				parent = found?.id ?? null;
			}

			await directus.request(
				createItem('comments', { ...values, post: post.id, parent, status: 'draft' })
			);
		} catch (err) {
			console.error('Comment not saved', err instanceof Error ? err.message : err);
			return fail(500, { error: 'That didn’t go through. Please try again in a moment.', values });
		}
		return { sent: true };
	}
};
