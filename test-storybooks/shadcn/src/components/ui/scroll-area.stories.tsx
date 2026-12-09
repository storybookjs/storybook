import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import Image from "next/image"

import preview from "#.storybook/preview"

/** Augments native scroll functionality for custom, cross-browser styling. */
const meta = preview.meta({
  title: "Components/Scroll Area",
  component: ScrollArea,
})

export const Demo = meta.story(() => (
  <ScrollArea className="h-72 w-48 rounded-md border">
    <div className="p-4">
      <h4 className="mb-4 text-sm leading-none font-medium">Tags</h4>
      <div className="text-sm">v1.2.0-beta.50</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.49</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.48</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.47</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.46</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.45</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.44</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.43</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.42</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.41</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.40</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.39</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.38</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.37</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.36</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.35</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.34</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.33</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.32</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.31</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.30</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.29</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.28</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.27</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.26</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.25</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.24</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.23</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.22</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.21</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.20</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.19</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.18</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.17</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.16</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.15</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.14</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.13</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.12</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.11</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.10</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.9</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.8</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.7</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.6</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.5</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.4</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.3</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.2</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.1</div>
      <Separator className="my-2" />
    </div>
  </ScrollArea>
))

/** Use `ScrollBar` with `orientation="horizontal"` for horizontal scrolling. */
export const HorizontalDemo = meta.story(() => (
  <ScrollArea className="w-96 rounded-md border whitespace-nowrap">
    <div className="flex w-max space-x-4 p-4">
      <figure className="shrink-0">
        <div className="overflow-hidden rounded-md">
          <Image
            src="https://images.unsplash.com/photo-1465869185982-5a1a7522cbcb?auto=format&fit=crop&w=300&q=80"
            alt="Photo by Ornella Binni"
            className="aspect-[3/4] h-fit w-fit object-cover"
            width={300}
            height={400}
          />
        </div>
        <figcaption className="pt-2 text-xs text-muted-foreground">
          Photo by{" "}
          <span className="font-semibold text-foreground">Ornella Binni</span>
        </figcaption>
      </figure>
      <figure className="shrink-0">
        <div className="overflow-hidden rounded-md">
          <Image
            src="https://images.unsplash.com/photo-1548516173-3cabfa4607e9?auto=format&fit=crop&w=300&q=80"
            alt="Photo by Tom Byrom"
            className="aspect-[3/4] h-fit w-fit object-cover"
            width={300}
            height={400}
          />
        </div>
        <figcaption className="pt-2 text-xs text-muted-foreground">
          Photo by{" "}
          <span className="font-semibold text-foreground">Tom Byrom</span>
        </figcaption>
      </figure>
      <figure className="shrink-0">
        <div className="overflow-hidden rounded-md">
          <Image
            src="https://images.unsplash.com/photo-1494337480532-3725c85fd2ab?auto=format&fit=crop&w=300&q=80"
            alt="Photo by Vladimir Malyavko"
            className="aspect-[3/4] h-fit w-fit object-cover"
            width={300}
            height={400}
          />
        </div>
        <figcaption className="pt-2 text-xs text-muted-foreground">
          Photo by{" "}
          <span className="font-semibold text-foreground">
            Vladimir Malyavko
          </span>
        </figcaption>
      </figure>
    </div>
    <ScrollBar orientation="horizontal" />
  </ScrollArea>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <ScrollArea className="h-72 w-48 rounded-md border" dir="rtl">
    <div className="p-4">
      <h4 className="mb-4 text-sm leading-none font-medium">العلامات</h4>
      <div className="text-sm">v1.2.0-beta.50</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.49</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.48</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.47</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.46</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.45</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.44</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.43</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.42</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.41</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.40</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.39</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.38</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.37</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.36</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.35</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.34</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.33</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.32</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.31</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.30</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.29</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.28</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.27</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.26</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.25</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.24</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.23</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.22</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.21</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.20</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.19</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.18</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.17</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.16</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.15</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.14</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.13</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.12</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.11</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.10</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.9</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.8</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.7</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.6</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.5</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.4</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.3</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.2</div>
      <Separator className="my-2" />
      <div className="text-sm">v1.2.0-beta.1</div>
      <Separator className="my-2" />
    </div>
  </ScrollArea>
))
