import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { MoreHorizontalIcon } from "lucide-react"

import preview from "#.storybook/preview"

/** A responsive table component. */
const meta = preview.meta({ title: "Components/Table", component: Table })

export const Demo = meta.story(() => (
  <Table>
    <TableCaption>A list of your recent invoices.</TableCaption>
    <TableHeader>
      <TableRow>
        <TableHead className="w-[100px]">Invoice</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Method</TableHead>
        <TableHead className="text-right">Amount</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow>
        <TableCell className="font-medium">INV001</TableCell>
        <TableCell>Paid</TableCell>
        <TableCell>Credit Card</TableCell>
        <TableCell className="text-right">$250.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV002</TableCell>
        <TableCell>Pending</TableCell>
        <TableCell>PayPal</TableCell>
        <TableCell className="text-right">$150.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV003</TableCell>
        <TableCell>Unpaid</TableCell>
        <TableCell>Bank Transfer</TableCell>
        <TableCell className="text-right">$350.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV004</TableCell>
        <TableCell>Paid</TableCell>
        <TableCell>Credit Card</TableCell>
        <TableCell className="text-right">$450.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV005</TableCell>
        <TableCell>Paid</TableCell>
        <TableCell>PayPal</TableCell>
        <TableCell className="text-right">$550.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV006</TableCell>
        <TableCell>Pending</TableCell>
        <TableCell>Bank Transfer</TableCell>
        <TableCell className="text-right">$200.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV007</TableCell>
        <TableCell>Unpaid</TableCell>
        <TableCell>Credit Card</TableCell>
        <TableCell className="text-right">$300.00</TableCell>
      </TableRow>
    </TableBody>
    <TableFooter>
      <TableRow>
        <TableCell colSpan={3}>Total</TableCell>
        <TableCell className="text-right">$2,500.00</TableCell>
      </TableRow>
    </TableFooter>
  </Table>
))

/** Use the `<TableFooter />` component to add a footer to the table. */
export const Footer = meta.story(() => (
  <Table>
    <TableCaption>A list of your recent invoices.</TableCaption>
    <TableHeader>
      <TableRow>
        <TableHead className="w-[100px]">Invoice</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Method</TableHead>
        <TableHead className="text-right">Amount</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow>
        <TableCell className="font-medium">INV001</TableCell>
        <TableCell>Paid</TableCell>
        <TableCell>Credit Card</TableCell>
        <TableCell className="text-right">$250.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV002</TableCell>
        <TableCell>Pending</TableCell>
        <TableCell>PayPal</TableCell>
        <TableCell className="text-right">$150.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV003</TableCell>
        <TableCell>Unpaid</TableCell>
        <TableCell>Bank Transfer</TableCell>
        <TableCell className="text-right">$350.00</TableCell>
      </TableRow>
    </TableBody>
    <TableFooter>
      <TableRow>
        <TableCell colSpan={3}>Total</TableCell>
        <TableCell className="text-right">$2,500.00</TableCell>
      </TableRow>
    </TableFooter>
  </Table>
))

/** A table showing actions for each row using a `<DropdownMenu />` component. */
export const Actions = meta.story(() => (
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead>Product</TableHead>
        <TableHead>Price</TableHead>
        <TableHead className="text-right">Actions</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow>
        <TableCell className="font-medium">Wireless Mouse</TableCell>
        <TableCell>$29.99</TableCell>
        <TableCell className="text-right">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="size-8" />}
            >
              <MoreHorizontalIcon />
              <span className="sr-only">Open menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Edit</DropdownMenuItem>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">Mechanical Keyboard</TableCell>
        <TableCell>$129.99</TableCell>
        <TableCell className="text-right">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="size-8" />}
            >
              <MoreHorizontalIcon />
              <span className="sr-only">Open menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Edit</DropdownMenuItem>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">USB-C Hub</TableCell>
        <TableCell>$49.99</TableCell>
        <TableCell className="text-right">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" className="size-8" />}
            >
              <MoreHorizontalIcon />
              <span className="sr-only">Open menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Edit</DropdownMenuItem>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Table dir="rtl">
    <TableCaption>قائمة بفواتيرك الأخيرة.</TableCaption>
    <TableHeader>
      <TableRow>
        <TableHead className="w-[100px]">الفاتورة</TableHead>
        <TableHead>الحالة</TableHead>
        <TableHead>الطريقة</TableHead>
        <TableHead className="text-right">المبلغ</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow>
        <TableCell className="font-medium">INV001</TableCell>
        <TableCell>مدفوع</TableCell>
        <TableCell>بطاقة ائتمانية</TableCell>
        <TableCell className="text-right">$250.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV002</TableCell>
        <TableCell>قيد الانتظار</TableCell>
        <TableCell>PayPal</TableCell>
        <TableCell className="text-right">$150.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV003</TableCell>
        <TableCell>غير مدفوع</TableCell>
        <TableCell>تحويل بنكي</TableCell>
        <TableCell className="text-right">$350.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV004</TableCell>
        <TableCell>مدفوع</TableCell>
        <TableCell>بطاقة ائتمانية</TableCell>
        <TableCell className="text-right">$450.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV005</TableCell>
        <TableCell>مدفوع</TableCell>
        <TableCell>PayPal</TableCell>
        <TableCell className="text-right">$550.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV006</TableCell>
        <TableCell>قيد الانتظار</TableCell>
        <TableCell>تحويل بنكي</TableCell>
        <TableCell className="text-right">$200.00</TableCell>
      </TableRow>
      <TableRow>
        <TableCell className="font-medium">INV007</TableCell>
        <TableCell>غير مدفوع</TableCell>
        <TableCell>بطاقة ائتمانية</TableCell>
        <TableCell className="text-right">$300.00</TableCell>
      </TableRow>
    </TableBody>
    <TableFooter>
      <TableRow>
        <TableCell colSpan={3}>المجموع</TableCell>
        <TableCell className="text-right">$2,500.00</TableCell>
      </TableRow>
    </TableFooter>
  </Table>
))
