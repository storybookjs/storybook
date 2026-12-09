<script module lang="ts">
	import preview from "../../.storybook/preview";

	/** Styles for headings, paragraphs, lists, etc. */
	const { Story } = preview.meta({
		title: "Components/Typography",
	});
</script>

<!-- We do not ship any typography styles by default. This page is an example of how you can use utility classes to style your text. -->
<Story name="Demo" asChild>
	<div>
		<h1 class="scroll-m-20 text-4xl font-extrabold tracking-tight text-balance">
			Taxing Laughter: The Joke Tax Chronicles
		</h1>
		<p class="text-xl leading-7 text-muted-foreground [&:not(:first-child)]:mt-6">
			Once upon a time, in a far-off land, there was a very lazy king who spent all day lounging on
			his throne. One day, his advisors came to him with a problem: the kingdom was running out of
			money.
		</p>
		<h2
			class="mt-10 scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight transition-colors first:mt-0"
		>
			The King&apos;s Plan
		</h2>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			The king thought long and hard, and finally came up with
			<a href="##" class="font-medium text-primary underline underline-offset-4">
				a brilliant plan
			</a>
			: he would tax the jokes in the kingdom.
		</p>
		<blockquote class="mt-6 border-s-2 ps-6 italic">
			&quot;After all,&quot; he said, &quot;everyone enjoys a good joke, so it&apos;s only fair that
			they should pay for the privilege.&quot;
		</blockquote>
		<h3 class="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">The Joke Tax</h3>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			The king&apos;s subjects were not amused. They grumbled and complained, but the king was firm:
		</p>
		<ul class="my-6 ms-6 list-disc [&>li]:mt-2">
			<li>1st level of puns: 5 gold coins</li>
			<li>2nd level of jokes: 10 gold coins</li>
			<li>3rd level of one-liners : 20 gold coins</li>
		</ul>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			As a result, people stopped telling jokes, and the kingdom fell into a gloom. But there was one
			person who refused to let the king&apos;s foolishness get him down: a court jester named
			Jokester.
		</p>
		<h3 class="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">Jokester&apos;s Revolt</h3>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			Jokester began sneaking into the castle in the middle of the night and leaving jokes all over
			the place: under the king&apos;s pillow, in his soup, even in the royal toilet. The king was
			furious, but he couldn&apos;t seem to stop Jokester.
		</p>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			And then, one day, the people of the kingdom discovered that the jokes left by Jokester were so
			funny that they couldn&apos;t help but laugh. And once they started laughing, they couldn&apos;t
			stop.
		</p>
		<h3 class="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
			The People&apos;s Rebellion
		</h3>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			The people of the kingdom, feeling uplifted by the laughter, started to tell jokes and puns
			again, and soon the entire kingdom was in on the joke.
		</p>
		<div class="my-6 w-full overflow-y-auto">
			<table class="w-full">
				<thead>
					<tr class="m-0 border-t p-0 even:bg-muted">
						<th
							class="border px-4 py-2 text-start font-bold [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							King&apos;s Treasury
						</th>
						<th
							class="border px-4 py-2 text-start font-bold [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							People&apos;s happiness
						</th>
					</tr>
				</thead>
				<tbody>
					<tr class="m-0 border-t p-0 even:bg-muted">
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Empty
						</td>
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Overflowing
						</td>
					</tr>
					<tr class="m-0 border-t p-0 even:bg-muted">
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Modest
						</td>
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Satisfied
						</td>
					</tr>
					<tr class="m-0 border-t p-0 even:bg-muted">
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Full
						</td>
						<td
							class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
						>
							Ecstatic
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			The king, seeing how much happier his subjects were, realized the error of his ways and repealed
			the joke tax. Jokester was declared a hero, and the kingdom lived happily ever after.
		</p>
		<p class="leading-7 [&:not(:first-child)]:mt-6">
			The moral of the story is: never underestimate the power of a good laugh and always be careful
			of bad ideas.
		</p>
	</div>
</Story>

<Story name="h1" asChild>
	<h1 class="scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance">
		Taxing Laughter: The Joke Tax Chronicles
	</h1>
</Story>

<Story name="h2" asChild>
	<h2 class="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0">
		The People of the Kingdom
	</h2>
</Story>

<Story name="h3" asChild>
	<h3 class="scroll-m-20 text-2xl font-semibold tracking-tight">The Joke Tax</h3>
</Story>

<Story name="h4" asChild>
	<h4 class="scroll-m-20 text-xl font-semibold tracking-tight">People stopped telling jokes</h4>
</Story>

<Story name="p" asChild>
	<p class="leading-7 [&:not(:first-child)]:mt-6">
		The king, seeing how much happier his subjects were, realized the error of his ways and repealed
		the joke tax.
	</p>
</Story>

<Story name="blockquote" asChild>
	<blockquote class="mt-6 border-s-2 ps-6 italic">
		"After all," he said, "everyone enjoys a good joke, so it's only fair that they should pay for the
		privilege."
	</blockquote>
</Story>

<Story name="table" asChild>
	<div class="my-6 w-full overflow-y-auto">
		<table class="w-full">
			<thead>
				<tr class="m-0 border-t p-0 even:bg-muted">
					<th
						class="border px-4 py-2 text-start font-bold [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						King's Treasury
					</th>
					<th
						class="border px-4 py-2 text-start font-bold [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						People's happiness
					</th>
				</tr>
			</thead>
			<tbody>
				<tr class="m-0 border-t p-0 even:bg-muted">
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Empty
					</td>
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Overflowing
					</td>
				</tr>
				<tr class="m-0 border-t p-0 even:bg-muted">
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Modest
					</td>
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Satisfied
					</td>
				</tr>
				<tr class="m-0 border-t p-0 even:bg-muted">
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Full
					</td>
					<td
						class="border px-4 py-2 text-start [&[align=center]]:text-center [&[align=right]]:text-end"
					>
						Ecstatic
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</Story>

<Story name="list" asChild>
	<ul class="my-6 ms-6 list-disc [&>li]:mt-2">
		<li>1st level of puns: 5 gold coins</li>
		<li>2nd level of jokes: 10 gold coins</li>
		<li>3rd level of one-liners : 20 gold coins</li>
	</ul>
</Story>

<Story name="Inline code" asChild>
	<code class="relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold">
		@lucide/svelte
	</code>
</Story>

<Story name="Lead" asChild>
	<p class="text-xl text-muted-foreground">
		A modal dialog that interrupts the user with important content and expects a response.
	</p>
</Story>

<Story name="Large" asChild>
	<div class="text-lg font-semibold">Are you absolutely sure?</div>
</Story>

<Story name="Small" asChild>
	<small class="text-sm leading-none font-medium">Email address</small>
</Story>

<Story name="Muted" asChild>
	<p class="text-sm text-muted-foreground">Enter your email address.</p>
</Story>
