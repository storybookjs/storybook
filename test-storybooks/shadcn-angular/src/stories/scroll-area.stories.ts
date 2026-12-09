import { HlmScrollArea, HlmScrollAreaImports } from '@spartan-ng/helm/scroll-area';
import { HlmSeparatorImports } from '@spartan-ng/helm/separator';
import { moduleMetadata } from '@storybook/angular-vite';
import { NgScrollbarModule } from 'ngx-scrollbar';

import preview from '../../.storybook/preview';

/** Augments native scroll functionality for custom, cross-browser styling. */
const meta = preview.meta({
	title: 'Components/Scroll Area',
	component: HlmScrollArea,
	decorators: [
		moduleMetadata({
			imports: [HlmSeparatorImports, HlmScrollAreaImports, NgScrollbarModule],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<ng-scrollbar hlm class="h-72 w-48 border" appearance="compact">
				<div class="p-4" scrollViewport>
					<h4 class="mb-4 text-sm leading-none font-medium">Tags</h4>
					<div class="text-sm">
						v1.2.0-beta.50
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.49
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.48
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.47
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.46
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.45
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.44
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.43
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.42
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.41
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.40
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.39
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.38
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.37
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.36
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.35
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.34
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.33
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.32
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.31
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.30
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.29
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.28
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.27
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.26
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.25
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.24
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.23
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.22
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.21
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.20
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.19
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.18
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.17
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.16
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.15
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.14
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.13
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.12
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.11
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.10
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.9
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.8
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.7
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.6
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.5
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.4
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.3
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.2
						<div hlmSeparator class="my-2"></div>
					</div>
					<div class="text-sm">
						v1.2.0-beta.1
						<div hlmSeparator class="my-2"></div>
					</div>
				</div>
			</ng-scrollbar>
		`,
	}),
});

export const Horizontal = meta.story({
	render: () => ({
		template: `
			<ng-scrollbar hlm class="w-96 border whitespace-nowrap">
				<div class="flex w-max space-x-4 p-4">
					<figure class="shrink-0">
						<div class="overflow-hidden rounded-md">
							<img
								src="https://images.unsplash.com/photo-1465869185982-5a1a7522cbcb?auto=format&amp;fit=crop&amp;w=300&amp;q=80"
								alt="Photo by Ornella Binni"
								class="aspect-[3/4] h-fit w-fit object-cover"
								width="{300}"
								height="{400}"
							/>
						</div>
						<figcaption class="text-muted-foreground pt-2 text-xs">
							Photo by
							<span class="text-foreground font-semibold">
								Ornella Binni
							</span>
						</figcaption>
					</figure>
					<figure class="shrink-0">
						<div class="overflow-hidden rounded-md">
							<img
								src="https://images.unsplash.com/photo-1548516173-3cabfa4607e9?auto=format&amp;fit=crop&amp;w=300&amp;q=80"
								alt="Photo by Tom Byrom"
								class="aspect-[3/4] h-fit w-fit object-cover"
								width="{300}"
								height="{400}"
							/>
						</div>
						<figcaption class="text-muted-foreground pt-2 text-xs">
							Photo by
							<span class="text-foreground font-semibold">
								Tom Byrom
							</span>
						</figcaption>
					</figure>
					<figure class="shrink-0">
						<div class="overflow-hidden rounded-md">
							<img
								src="https://images.unsplash.com/photo-1494337480532-3725c85fd2ab?auto=format&amp;fit=crop&amp;w=300&amp;q=80"
								alt="Photo by Vladimir Malyavko"
								class="aspect-[3/4] h-fit w-fit object-cover"
								width="{300}"
								height="{400}"
							/>
						</div>
						<figcaption class="text-muted-foreground pt-2 text-xs">
							Photo by
							<span class="text-foreground font-semibold">
								Vladimir Malyavko
							</span>
						</figcaption>
					</figure>
				</div>
			</ng-scrollbar>
		`,
	}),
});
