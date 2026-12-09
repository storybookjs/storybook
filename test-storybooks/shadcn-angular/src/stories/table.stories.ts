import { SlicePipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMoreHorizontal } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTableContainer, HlmTableImports } from '@spartan-ng/helm/table';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Apply responsive styles to a native HTML table. */
const meta = preview.meta({
	title: 'Components/Table',
	component: HlmTableContainer,
	decorators: [
		moduleMetadata({
			imports: [HlmTableImports, SlicePipe, HlmButtonImports, HlmDropdownMenuImports, NgIcon],
			providers: [provideIcons({ lucideMoreHorizontal })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="w-full">
				<div hlmTableContainer>
					<table hlmTable>
						<caption hlmTableCaption>A list of your recent invoices.</caption>
						<thead hlmTableHeader>
							<tr hlmTableRow>
								<th hlmTableHead class="w-[100px]">Invoice</th>
								<th hlmTableHead>Status</th>
								<th hlmTableHead>Method</th>
								<th hlmTableHead class="text-right">Amount</th>
							</tr>
						</thead>
						<tbody hlmTableBody>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV001</td>
								<td hlmTableCell>Paid</td>
								<td hlmTableCell>Credit Card</td>
								<td hlmTableCell class="text-right">$250.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV002</td>
								<td hlmTableCell>Pending</td>
								<td hlmTableCell>PayPal</td>
								<td hlmTableCell class="text-right">$150.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV003</td>
								<td hlmTableCell>Unpaid</td>
								<td hlmTableCell>Bank Transfer</td>
								<td hlmTableCell class="text-right">$350.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV004</td>
								<td hlmTableCell>Paid</td>
								<td hlmTableCell>Credit Card</td>
								<td hlmTableCell class="text-right">$450.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV005</td>
								<td hlmTableCell>Paid</td>
								<td hlmTableCell>PayPal</td>
								<td hlmTableCell class="text-right">$550.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV006</td>
								<td hlmTableCell>Pending</td>
								<td hlmTableCell>Bank Transfer</td>
								<td hlmTableCell class="text-right">$200.00</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">INV007</td>
								<td hlmTableCell>Unpaid</td>
								<td hlmTableCell>Credit Card</td>
								<td hlmTableCell class="text-right">$300.00</td>
							</tr>
						</tbody>
						<tfoot hlmTableFooter>
							<tr hlmTableRow>
								<td hlmTableCell [attr.colSpan]="3">Total</td>
								<td hlmTableCell class="text-right">$2,500.00</td>
							</tr>
						</tfoot>
					</table>
				</div>
			</div>
		`,
	}),
});

/** Use `<tfoot hlmTableFooter>` to add a footer to the table. */
export const Footer = meta.story({
	render: () => ({
		props: {
			_invoices: [
					{
						invoice: 'INV001',
						paymentStatus: 'Paid',
						totalAmount: '$250.00',
						paymentMethod: 'Credit Card',
					},
					{
						invoice: 'INV002',
						paymentStatus: 'Pending',
						totalAmount: '$150.00',
						paymentMethod: 'PayPal',
					},
					{
						invoice: 'INV003',
						paymentStatus: 'Unpaid',
						totalAmount: '$350.00',
						paymentMethod: 'Bank Transfer',
					},
					{
						invoice: 'INV004',
						paymentStatus: 'Paid',
						totalAmount: '$450.00',
						paymentMethod: 'Credit Card',
					},
					{
						invoice: 'INV005',
						paymentStatus: 'Paid',
						totalAmount: '$550.00',
						paymentMethod: 'PayPal',
					},
					{
						invoice: 'INV006',
						paymentStatus: 'Pending',
						totalAmount: '$200.00',
						paymentMethod: 'Bank Transfer',
					},
					{
						invoice: 'INV007',
						paymentStatus: 'Unpaid',
						totalAmount: '$300.00',
						paymentMethod: 'Credit Card',
					},
				],
		},
		template: `
			<div class="w-full">
				<div hlmTableContainer>
					<table hlmTable>
						<caption hlmTableCaption>A list of your recent invoices.</caption>
						<thead hlmTableHeader>
							<tr hlmTableRow>
								<th hlmTableHead class="w-[100px]">Invoice</th>
								<th hlmTableHead>Status</th>
								<th hlmTableHead>Method</th>
								<th hlmTableHead class="text-right">Amount</th>
							</tr>
						</thead>
						<tbody hlmTableBody>
							@for (invoice of _invoices | slice: 0 : 3; track invoice.invoice) {
								<tr hlmTableRow>
									<td hlmTableCell class="font-medium">{{ invoice.invoice }}</td>
									<td hlmTableCell>{{ invoice.paymentStatus }}</td>
									<td hlmTableCell>{{ invoice.paymentMethod }}</td>
									<td hlmTableCell class="text-right">{{ invoice.totalAmount }}</td>
								</tr>
							}
						</tbody>
						<tfoot hlmTableFooter>
							<tr hlmTableRow>
								<td hlmTableCell [attr.colSpan]="3">Total</td>
								<td hlmTableCell class="text-right">$2,500.00</td>
							</tr>
						</tfoot>
					</table>
				</div>
			</div>
		`,
	}),
});

/** A table showing actions for each row using a `Dropdown` component. */
export const Actions = meta.story({
	render: () => ({
		template: `
			<div class="w-full">
				<div hlmTableContainer>
					<table hlmTable>
						<thead hlmTableHeader>
							<tr hlmTableRow>
								<th hlmTableHead>Product</th>
								<th hlmTableHead>Price</th>
								<th hlmTableHead class="text-right">Actions</th>
							</tr>
						</thead>
						<tbody hlmTableBody>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">Wireless Mouse</td>
								<td hlmTableCell>$29.99</td>
								<td hlmTableCell class="text-right">
									<button hlmBtn variant="ghost" size="icon-sm" [hlmDropdownMenuTrigger]="menu" align="end">
										<ng-icon name="lucideMoreHorizontal" />
										<span class="sr-only">Open menu</span>
									</button>
								</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">Mechanical Keyboard</td>
								<td hlmTableCell>$129.99</td>
								<td hlmTableCell class="text-right">
									<button hlmBtn variant="ghost" size="icon-sm" [hlmDropdownMenuTrigger]="menu" align="end">
										<ng-icon name="lucideMoreHorizontal" />
										<span class="sr-only">Open menu</span>
									</button>
								</td>
							</tr>
							<tr hlmTableRow>
								<td hlmTableCell class="font-medium">USB-C Hub</td>
								<td hlmTableCell>$49.99</td>
								<td hlmTableCell class="text-right">
									<button hlmBtn variant="ghost" size="icon-sm" [hlmDropdownMenuTrigger]="menu" align="end">
										<ng-icon name="lucideMoreHorizontal" />
										<span class="sr-only">Open menu</span>
									</button>
								</td>
							</tr>
						</tbody>
					</table>
				</div>

				<ng-template #menu>
					<hlm-dropdown-menu>
						<button hlmDropdownMenuItem>Edit</button>
						<button hlmDropdownMenuItem>Duplicate</button>
						<hlm-dropdown-menu-separator />
						<button hlmDropdownMenuItem variant="destructive">Delete</button>
					</hlm-dropdown-menu>
				</ng-template>
			</div>
		`,
	}),
});
