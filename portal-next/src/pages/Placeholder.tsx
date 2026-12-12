export const Placeholder = ({ title, from }: { title: string; from: string }) => (
	<section className="py-8">
		<h1 className="font-surtexpanded text-3xl">{title}</h1>
		<p className="text-foreground/60 mt-4 max-w-xl">
			This page is being built on the new portal ({from}). The current portal stays live as the fallback.
		</p>
	</section>
)
