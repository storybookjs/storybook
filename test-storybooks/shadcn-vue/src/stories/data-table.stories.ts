import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ArrowUpDown, ChevronDown, MoreHorizontal } from '@lucide/vue';
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createExpandedRowModel,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  FlexRender,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  type RowSelectionState,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/vue-table';
import { createReusableTemplate } from '@vueuse/core';
import { h, ref } from 'vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** Powerful table and datagrids built using TanStack Table. */
const meta = {
  title: 'Components/Data Table',
  component: Table,
} satisfies Meta<typeof Table>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => {
    const [DefineTemplate, ReuseTemplate] = createReusableTemplate<{
      payment: {
        id: string;
      };
      onExpand: () => void;
    }>();

    return {
      components: {
        DefineTemplate,
        ReuseTemplate,
        ChevronDown,
        MoreHorizontal,
        FlexRender,
        Button,
        DropdownMenu,
        DropdownMenuCheckboxItem,
        DropdownMenuContent,
        DropdownMenuItem,
        DropdownMenuLabel,
        DropdownMenuSeparator,
        DropdownMenuTrigger,
        Input,
        Table,
        TableBody,
        TableCell,
        TableHead,
        TableHeader,
        TableRow,
      },
      setup() {
        interface Payment {
          id: string;
          amount: number;
          status: 'pending' | 'processing' | 'success' | 'failed';
          email: string;
        }

        const data: Payment[] = [
          {
            id: 'm5gr84i9',
            amount: 316,
            status: 'success',
            email: 'ken99@yahoo.com',
          },
          {
            id: '3u1reuv4',
            amount: 242,
            status: 'success',
            email: 'Abe45@gmail.com',
          },
          {
            id: 'derv1ws0',
            amount: 837,
            status: 'processing',
            email: 'Monserrat44@gmail.com',
          },
          {
            id: '5kma53ae',
            amount: 874,
            status: 'success',
            email: 'Silas22@gmail.com',
          },
          {
            id: 'bhqecj4p',
            amount: 721,
            status: 'failed',
            email: 'carmella@hotmail.com',
          },
        ];

        // New in v9: declare the features this table uses — anything you don't
        // register is tree-shaken out of the bundle.
        const features = tableFeatures({
          columnFilteringFeature,
          columnVisibilityFeature,
          rowExpandingFeature,
          rowPaginationFeature,
          rowSelectionFeature,
          rowSortingFeature,
          expandedRowModel: createExpandedRowModel(),
          filteredRowModel: createFilteredRowModel(),
          paginatedRowModel: createPaginatedRowModel(),
          sortedRowModel: createSortedRowModel(),
          filterFns: { includesString: filterFn_includesString },
          sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
        });

        const columnHelper = createColumnHelper<typeof features, Payment>();

        const columns = columnHelper.columns([
          columnHelper.display({
            id: 'select',
            header: ({ table }) =>
              h(Checkbox, {
                modelValue:
                  table.getIsAllPageRowsSelected() ||
                  (table.getIsSomePageRowsSelected() && 'indeterminate'),
                'onUpdate:modelValue': (value: boolean | 'indeterminate') =>
                  table.toggleAllPageRowsSelected(!!value),
                ariaLabel: 'Select all',
              }),
            cell: ({ row }) =>
              h(Checkbox, {
                modelValue: row.getIsSelected(),
                'onUpdate:modelValue': (value: boolean | 'indeterminate') =>
                  row.toggleSelected(!!value),
                ariaLabel: 'Select row',
              }),
            enableSorting: false,
            enableHiding: false,
          }),
          columnHelper.accessor('status', {
            header: 'Status',
            cell: ({ row }) => h('div', { class: 'capitalize' }, row.getValue('status')),
          }),
          columnHelper.accessor('email', {
            header: ({ column }) => {
              return h(
                Button,
                {
                  variant: 'ghost',
                  onClick: () => column.toggleSorting(column.getIsSorted() === 'asc'),
                },
                () => ['Email', h(ArrowUpDown, { class: 'ml-2 h-4 w-4' })]
              );
            },
            cell: ({ row }) => h('div', { class: 'lowercase' }, row.getValue('email')),
          }),
          columnHelper.accessor('amount', {
            header: () => h('div', { class: 'text-right' }, 'Amount'),
            cell: ({ row }) => {
              const amount = Number.parseFloat(row.getValue('amount'));

              // Format the amount as a dollar amount
              const formatted = new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
              }).format(amount);

              return h('div', { class: 'text-right font-medium' }, formatted);
            },
          }),
          columnHelper.display({
            id: 'actions',
            enableHiding: false,
            cell: ({ row }) => {
              const payment = row.original;

              return h(ReuseTemplate, {
                payment,
                onExpand: () => row.toggleExpanded(),
              });
            },
          }),
        ]);

        // Keep row selection outside the table so the rest of the app can read or update it.
        const rowSelection = ref<RowSelectionState>({});

        const table = useTable({
          features,
          data,
          columns,
          state: {
            get rowSelection() {
              return rowSelection.value;
            },
          },
          onRowSelectionChange: (updater) => {
            rowSelection.value =
              typeof updater === 'function' ? updater(rowSelection.value) : updater;
          },
        });

        function copy(id: string) {
          navigator.clipboard.writeText(id);
        }

        return { columns, table, copy };
      },
      template: `
      <DefineTemplate v-slot="{ payment }">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="ghost" class="h-8 w-8 p-0">
              <span class="sr-only">Open menu</span>
              <MoreHorizontal class="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Actions</DropdownMenuLabel>
            <DropdownMenuItem @click="copy(payment.id)">
              Copy payment ID
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem>View customer</DropdownMenuItem>
            <DropdownMenuItem>View payment details</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </DefineTemplate>
      <div class="w-full">
        <div class="flex items-center py-4">
          <Input
            class="max-w-sm"
            placeholder="Filter emails..."
            :model-value="table.getColumn('email')?.getFilterValue()"
            @update:model-value=" table.getColumn('email')?.setFilterValue($event)"
          />
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button variant="outline" class="ml-auto">
                Columns <ChevronDown class="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuCheckboxItem
                v-for="column in table.getAllColumns().filter((column) => column.getCanHide())"
                :key="column.id"
                class="capitalize"
                :model-value="column.getIsVisible()"
                @update:model-value="(value) => {
                  column.toggleVisibility(!!value)
                }"
              >
                {{ column.id }}
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div class="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow v-for="headerGroup in table.getHeaderGroups()" :key="headerGroup.id">
                <TableHead v-for="header in headerGroup.headers" :key="header.id">
                  <FlexRender v-if="!header.isPlaceholder" :header="header" />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <template v-if="table.getRowModel().rows?.length">
                <template v-for="row in table.getRowModel().rows" :key="row.id">
                  <TableRow :data-state="row.getIsSelected() && 'selected'">
                    <TableCell v-for="cell in row.getVisibleCells()" :key="cell.id">
                      <FlexRender :cell="cell" />
                    </TableCell>
                  </TableRow>
                  <TableRow v-if="row.getIsExpanded()">
                    <TableCell :colspan="row.getAllCells().length">
                      {{ JSON.stringify(row.original) }}
                    </TableCell>
                  </TableRow>
                </template>
              </template>

              <TableRow v-else>
                <TableCell
                  :colspan="columns.length"
                  class="h-24 text-center"
                >
                  No results.
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <div class="flex items-center justify-end space-x-2 py-4">
          <div class="flex-1 text-sm text-muted-foreground">
            {{ table.getFilteredSelectedRowModel().rows.length }} of
            {{ table.getFilteredRowModel().rows.length }} row(s) selected.
          </div>
          <div class="space-x-2">
            <Button
              variant="outline"
              size="sm"
              :disabled="!table.getCanPreviousPage()"
              @click="table.previousPage()"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              :disabled="!table.getCanNextPage()"
              @click="table.nextPage()"
            >
              Next
            </Button>
          </div>
        </div>
      </div>`,
    };
  },
};
