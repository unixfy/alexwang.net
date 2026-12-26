<script>
	import BlogArchive from '#lib/BlogArchive.svelte';

	let { data } = $props();
</script>

<BlogArchive
	{data}
	heading={data.q ? `Search: ${data.q}` : 'Blog'}
	lede={data.q ? null : 'Technology, servers, transportation and travel.'}
	query={data.q}
	trail={data.q ? [{ label: 'Blog', href: '/blog' }, { label: 'Search' }] : []}
/>
