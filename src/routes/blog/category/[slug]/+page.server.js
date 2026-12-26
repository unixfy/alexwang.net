import { error } from '@sveltejs/kit';
import { archive } from '#lib/blog.js';
import { crumbs } from '#lib/ld.js';

export async function load({ fetch, params, url }) {
	const { found, ...data } = await archive(
		fetch,
		url,
		{ category: params.slug },
		{
			found: {
				collection: 'categories',
				fields: ['name', 'slug', 'description'],
				filter: { slug: { _eq: params.slug } },
				limit: 1
			}
		}
	);
	if (!found?.length) error(404, 'Category not found');

	return {
		...data,
		category: found[0],
		title: `${found[0].name} posts${data.page > 1 ? `, page ${data.page}` : ''}`,
		description: found[0].description || `Posts filed under ${found[0].name}.`,
		ld: [
			crumbs([
				['Home', '/'],
				['Blog', '/blog'],
				[found[0].name, `/blog/category/${found[0].slug}`]
			])
		]
	};
}
