import { collections } from '#lib/cms.js';
import { error } from '@sveltejs/kit';
import { byRecency } from '#lib/date.js';
import { asset } from '#lib/blog.js';
import { excerpt } from '#lib/excerpt.js';
import { crumbs } from '#lib/ld.js';
import { previewed } from '#lib/preview.server.js';

const FIELDS = ['title', 'slug', 'content_html', 'image', 'start_date', 'end_date', 'url'];

export async function load({ fetch, params, url, setHeaders }) {
	const preview = await previewed({ fetch, url, setHeaders }, 'projects', FIELDS);
	const { project: found, all: line } = await collections(fetch, {
		project: {
			collection: 'projects',
			fields: FIELDS,
			filter: { slug: { _eq: params.project } },
			limit: 1,
			required: true
		},
		// the whole line, so the page knows its neighbours
		all: {
			collection: 'projects',
			fields: ['slug', 'title', 'start_date', 'end_date', 'image'],
			limit: -1
		}
	});

	const project = preview ?? found[0];
	if (!project) {
		error(404, 'Page not found in CMS');
	}

	// most recent first
	const all = line.sort(byRecency);
	const at = all.findIndex((p) => p.slug === project.slug);

	return {
		project,
		route: all.map(({ slug, title }) => ({ slug, title })),
		index: at,
		total: all.length,
		prev: at > 0 ? all[at - 1] : null,
		next: at >= 0 && at < all.length - 1 ? all[at + 1] : null,
		title: project.title,
		description: excerpt(project.content_html, 160),
		image: asset(project.image, 1200),
		robots: preview ? 'noindex' : undefined,
		ld: [
			crumbs([
				['Home', '/'],
				['Projects', '/projects'],
				[project.title, `/project/${project.slug}`]
			])
		]
	};
}
