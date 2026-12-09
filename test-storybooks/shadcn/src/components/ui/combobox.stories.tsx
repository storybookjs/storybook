import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroupAddon } from "@/components/ui/input-group"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { GlobeIcon } from "lucide-react"
import * as React from "react"

import preview from "#.storybook/preview"

/** Autocomplete input with a list of suggestions. */
const meta = preview.meta({ title: "Components/Combobox", component: Combobox })

export const Demo = meta.story(() => (
  <Combobox items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}>
    <ComboboxInput placeholder="Select a framework" />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** A simple combobox with a list of frameworks. */
export const Basic = meta.story(() => (
  <Combobox items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}>
    <ComboboxInput placeholder="Select a framework" />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** A combobox with multiple selection using `multiple` and `ComboboxChips`. */
export const Multiple = meta.story(() => {
  const anchor = useComboboxAnchor()

  return (
    <Combobox
      multiple
      autoHighlight
      items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}
      defaultValue={["Next.js"]}
    >
      <ComboboxChips ref={anchor} className="w-full max-w-xs">
        <ComboboxValue>
          {(values) => (
            <React.Fragment>
              {values.map((value: string) => (
                <ComboboxChip key={value}>{value}</ComboboxChip>
              ))}
              <ComboboxChipsInput />
            </React.Fragment>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No items found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
})

/** Use the `showClear` prop to show a clear button. */
export const Clear = meta.story(() => (
  <Combobox
    items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}
    defaultValue="Next.js"
  >
    <ComboboxInput placeholder="Select a framework" showClear />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** Use `ComboboxGroup` and `ComboboxSeparator` to group items. */
export const Groups = meta.story(() => (
  <Combobox
    items={[
      {
        value: "Americas",
        items: [
          "(GMT-5) New York",
          "(GMT-8) Los Angeles",
          "(GMT-6) Chicago",
          "(GMT-5) Toronto",
          "(GMT-8) Vancouver",
          "(GMT-3) São Paulo",
        ],
      },
      {
        value: "Europe",
        items: [
          "(GMT+0) London",
          "(GMT+1) Paris",
          "(GMT+1) Berlin",
          "(GMT+1) Rome",
          "(GMT+1) Madrid",
          "(GMT+1) Amsterdam",
        ],
      },
      {
        value: "Asia/Pacific",
        items: [
          "(GMT+9) Tokyo",
          "(GMT+8) Shanghai",
          "(GMT+8) Singapore",
          "(GMT+4) Dubai",
          "(GMT+11) Sydney",
          "(GMT+9) Seoul",
        ],
      },
    ]}
  >
    <ComboboxInput placeholder="Select a timezone" />
    <ComboboxContent>
      <ComboboxEmpty>No timezones found.</ComboboxEmpty>
      <ComboboxList>
        {(group, index) => (
          <ComboboxGroup key={group.value} items={group.items}>
            <ComboboxLabel>{group.value}</ComboboxLabel>
            <ComboboxCollection>
              {(item) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxCollection>
            {index < 2 && <ComboboxSeparator />}
          </ComboboxGroup>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** You can render a custom component inside `ComboboxItem`. */
export const Custom = meta.story(() => (
  <Combobox
    items={[
      {
        code: "ar",
        value: "argentina",
        label: "Argentina",
        continent: "South America",
      },
      {
        code: "au",
        value: "australia",
        label: "Australia",
        continent: "Oceania",
      },
      {
        code: "br",
        value: "brazil",
        label: "Brazil",
        continent: "South America",
      },
      {
        code: "ca",
        value: "canada",
        label: "Canada",
        continent: "North America",
      },
      { code: "cn", value: "china", label: "China", continent: "Asia" },
      {
        code: "co",
        value: "colombia",
        label: "Colombia",
        continent: "South America",
      },
      { code: "eg", value: "egypt", label: "Egypt", continent: "Africa" },
      { code: "fr", value: "france", label: "France", continent: "Europe" },
      { code: "de", value: "germany", label: "Germany", continent: "Europe" },
      { code: "it", value: "italy", label: "Italy", continent: "Europe" },
      { code: "jp", value: "japan", label: "Japan", continent: "Asia" },
      { code: "ke", value: "kenya", label: "Kenya", continent: "Africa" },
      {
        code: "mx",
        value: "mexico",
        label: "Mexico",
        continent: "North America",
      },
      {
        code: "nz",
        value: "new-zealand",
        label: "New Zealand",
        continent: "Oceania",
      },
      { code: "ng", value: "nigeria", label: "Nigeria", continent: "Africa" },
      {
        code: "za",
        value: "south-africa",
        label: "South Africa",
        continent: "Africa",
      },
      {
        code: "kr",
        value: "south-korea",
        label: "South Korea",
        continent: "Asia",
      },
      {
        code: "gb",
        value: "united-kingdom",
        label: "United Kingdom",
        continent: "Europe",
      },
      {
        code: "us",
        value: "united-states",
        label: "United States",
        continent: "North America",
      },
    ]}
    itemToStringValue={(country: { label: string }) => country.label}
  >
    <ComboboxInput placeholder="Search countries..." />
    <ComboboxContent>
      <ComboboxEmpty>No countries found.</ComboboxEmpty>
      <ComboboxList>
        {(country) => (
          <ComboboxItem key={country.code} value={country}>
            <Item size="xs" className="p-0">
              <ItemContent>
                <ItemTitle className="whitespace-nowrap">
                  {country.label}
                </ItemTitle>
                <ItemDescription>
                  {country.continent} ({country.code})
                </ItemDescription>
              </ItemContent>
            </Item>
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** Use the `aria-invalid` prop to make the combobox invalid. */
export const Invalid = meta.story(() => (
  <Combobox items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}>
    <ComboboxInput placeholder="Select a framework" aria-invalid="true" />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** Use the `disabled` prop to disable the combobox. */
export const Disabled = meta.story(() => (
  <Combobox items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}>
    <ComboboxInput placeholder="Select a framework" disabled />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** Use the `autoHighlight` prop to automatically highlight the first item on filter. */
export const AutoHighlight = meta.story(() => (
  <Combobox
    items={["Next.js", "SvelteKit", "Nuxt.js", "Remix", "Astro"]}
    autoHighlight
  >
    <ComboboxInput placeholder="Select a framework" />
    <ComboboxContent>
      <ComboboxEmpty>No items found.</ComboboxEmpty>
      <ComboboxList>
        {(item) => (
          <ComboboxItem key={item} value={item}>
            {item}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** You can trigger the combobox from a button or any other component by using the `render` prop. Move the `ComboboxInput` inside the `ComboboxContent`. */
export const Popup = meta.story(() => (
  <>
    <Combobox
      items={[
        { code: "", value: "", continent: "", label: "Select country" },
        {
          code: "ar",
          value: "argentina",
          label: "Argentina",
          continent: "South America",
        },
        {
          code: "au",
          value: "australia",
          label: "Australia",
          continent: "Oceania",
        },
        {
          code: "br",
          value: "brazil",
          label: "Brazil",
          continent: "South America",
        },
        {
          code: "ca",
          value: "canada",
          label: "Canada",
          continent: "North America",
        },
        { code: "cn", value: "china", label: "China", continent: "Asia" },
        {
          code: "co",
          value: "colombia",
          label: "Colombia",
          continent: "South America",
        },
        { code: "eg", value: "egypt", label: "Egypt", continent: "Africa" },
        { code: "fr", value: "france", label: "France", continent: "Europe" },
        { code: "de", value: "germany", label: "Germany", continent: "Europe" },
        { code: "it", value: "italy", label: "Italy", continent: "Europe" },
        { code: "jp", value: "japan", label: "Japan", continent: "Asia" },
        { code: "ke", value: "kenya", label: "Kenya", continent: "Africa" },
        {
          code: "mx",
          value: "mexico",
          label: "Mexico",
          continent: "North America",
        },
        {
          code: "nz",
          value: "new-zealand",
          label: "New Zealand",
          continent: "Oceania",
        },
        { code: "ng", value: "nigeria", label: "Nigeria", continent: "Africa" },
        {
          code: "za",
          value: "south-africa",
          label: "South Africa",
          continent: "Africa",
        },
        {
          code: "kr",
          value: "south-korea",
          label: "South Korea",
          continent: "Asia",
        },
        {
          code: "gb",
          value: "united-kingdom",
          label: "United Kingdom",
          continent: "Europe",
        },
        {
          code: "us",
          value: "united-states",
          label: "United States",
          continent: "North America",
        },
      ]}
      defaultValue={{
        code: "",
        value: "",
        continent: "",
        label: "Select country",
      }}
      isItemEqualToValue={(item, value) => item.code === value.code}
    >
      <ComboboxTrigger
        render={
          <Button
            variant="outline"
            className="w-64 justify-between font-normal"
          />
        }
      >
        <ComboboxValue />
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput showTrigger={false} placeholder="Search" />
        <ComboboxEmpty>No items found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.code} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  </>
))

/** You can add an addon to the combobox by using the `InputGroupAddon` component inside the `ComboboxInput`. */
export const InputGroup = meta.story(() => (
  <Combobox
    items={[
      {
        value: "Americas",
        items: [
          "(GMT-5) New York",
          "(GMT-8) Los Angeles",
          "(GMT-6) Chicago",
          "(GMT-5) Toronto",
          "(GMT-8) Vancouver",
          "(GMT-3) São Paulo",
        ],
      },
      {
        value: "Europe",
        items: [
          "(GMT+0) London",
          "(GMT+1) Paris",
          "(GMT+1) Berlin",
          "(GMT+1) Rome",
          "(GMT+1) Madrid",
          "(GMT+1) Amsterdam",
        ],
      },
      {
        value: "Asia/Pacific",
        items: [
          "(GMT+9) Tokyo",
          "(GMT+8) Shanghai",
          "(GMT+8) Singapore",
          "(GMT+4) Dubai",
          "(GMT+11) Sydney",
          "(GMT+9) Seoul",
        ],
      },
    ]}
  >
    <ComboboxInput placeholder="Select a timezone">
      <InputGroupAddon>
        <GlobeIcon />
      </InputGroupAddon>
    </ComboboxInput>
    <ComboboxContent alignOffset={-28} className="w-60">
      <ComboboxEmpty>No timezones found.</ComboboxEmpty>
      <ComboboxList>
        {(group) => (
          <ComboboxGroup key={group.value} items={group.items}>
            <ComboboxLabel>{group.value}</ComboboxLabel>
            <ComboboxCollection>
              {(item) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxGroup>
        )}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => {
  const anchor = useComboboxAnchor()

  return (
    <Field className="mx-auto w-full max-w-xs">
      <FieldLabel>الفئات</FieldLabel>
      <Combobox
        multiple
        autoHighlight
        items={[
          "التكنولوجيا",
          "التصميم",
          "الأعمال",
          "التسويق",
          "التعليم",
          "الصحة",
        ]}
        defaultValue={["التكنولوجيا"]}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(values) => (
              <React.Fragment>
                {values.map((value: string) => (
                  <ComboboxChip key={value}>{value}</ComboboxChip>
                ))}
                <ComboboxChipsInput placeholder="أضف فئات" />
              </React.Fragment>
            )}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor} dir="rtl" data-lang="ar">
          <ComboboxEmpty>لم يتم العثور على فئات.</ComboboxEmpty>
          <ComboboxList>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  )
})
