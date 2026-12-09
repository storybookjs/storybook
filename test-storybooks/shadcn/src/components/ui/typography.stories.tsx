import preview from "#.storybook/preview"

/**
 * Styles for headings, paragraphs, lists, etc.
 *
 * We do not ship any typography styles by default. This page is an example of how you can use utility classes to style your text.
 */
const meta = preview.meta({ title: "Components/Typography" })

export const Demo = meta.story(() => (
  <div>
    <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight text-balance">
      Taxing Laughter: The Joke Tax Chronicles
    </h1>
    <p className="text-xl leading-7 text-muted-foreground [&:not(:first-child)]:mt-6">
      Once upon a time, in a far-off land, there was a very lazy king who spent
      all day lounging on his throne. One day, his advisors came to him with a
      problem: the kingdom was running out of money.
    </p>
    <h2 className="mt-10 scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight transition-colors first:mt-0">
      The King&apos;s Plan
    </h2>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      The king thought long and hard, and finally came up with{" "}
      <a
        href="#"
        className="font-medium text-primary underline underline-offset-4"
      >
        a brilliant plan
      </a>
      : he would tax the jokes in the kingdom.
    </p>
    <blockquote className="mt-6 border-l-2 pl-6 italic">
      &quot;After all,&quot; he said, &quot;everyone enjoys a good joke, so
      it&apos;s only fair that they should pay for the privilege.&quot;
    </blockquote>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      The Joke Tax
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      The king&apos;s subjects were not amused. They grumbled and complained,
      but the king was firm:
    </p>
    <ul className="my-6 ml-6 list-disc [&>li]:mt-2">
      <li>1st level of puns: 5 gold coins</li>
      <li>2nd level of jokes: 10 gold coins</li>
      <li>3rd level of one-liners : 20 gold coins</li>
    </ul>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      As a result, people stopped telling jokes, and the kingdom fell into a
      gloom. But there was one person who refused to let the king&apos;s
      foolishness get him down: a court jester named Jokester.
    </p>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      Jokester&apos;s Revolt
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      Jokester began sneaking into the castle in the middle of the night and
      leaving jokes all over the place: under the king&apos;s pillow, in his
      soup, even in the royal toilet. The king was furious, but he couldn&apos;t
      seem to stop Jokester.
    </p>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      And then, one day, the people of the kingdom discovered that the jokes
      left by Jokester were so funny that they couldn&apos;t help but laugh. And
      once they started laughing, they couldn&apos;t stop.
    </p>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      The People&apos;s Rebellion
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      The people of the kingdom, feeling uplifted by the laughter, started to
      tell jokes and puns again, and soon the entire kingdom was in on the joke.
    </p>
    <div className="my-6 w-full overflow-y-auto">
      <table className="w-full">
        <thead>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <th className="border px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right">
              King&apos;s Treasury
            </th>
            <th className="border px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right">
              People&apos;s happiness
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Empty
            </td>
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Overflowing
            </td>
          </tr>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Modest
            </td>
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Satisfied
            </td>
          </tr>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Full
            </td>
            <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
              Ecstatic
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      The king, seeing how much happier his subjects were, realized the error of
      his ways and repealed the joke tax. Jokester was declared a hero, and the
      kingdom lived happily ever after.
    </p>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      The moral of the story is: never underestimate the power of a good laugh
      and always be careful of bad ideas.
    </p>
  </div>
))

export const TypographyH1 = meta.story(() => (
  <h1 className="scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance">
    Taxing Laughter: The Joke Tax Chronicles
  </h1>
))

export const TypographyH2 = meta.story(() => (
  <h2 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0">
    The People of the Kingdom
  </h2>
))

export const TypographyH3 = meta.story(() => (
  <h3 className="scroll-m-20 text-2xl font-semibold tracking-tight">
    The Joke Tax
  </h3>
))

export const TypographyH4 = meta.story(() => (
  <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
    People stopped telling jokes
  </h4>
))

export const P = meta.story(() => (
  <p className="leading-7 [&:not(:first-child)]:mt-6">
    The king, seeing how much happier his subjects were, realized the error of
    his ways and repealed the joke tax.
  </p>
))

export const Blockquote = meta.story(() => (
  <blockquote className="mt-6 border-l-2 pl-6 italic">
    &quot;After all,&quot; he said, &quot;everyone enjoys a good joke, so
    it&apos;s only fair that they should pay for the privilege.&quot;
  </blockquote>
))

export const Table = meta.story(() => (
  <div className="my-6 w-full overflow-y-auto">
    <table className="w-full">
      <thead>
        <tr className="m-0 border-t p-0 even:bg-muted">
          <th className="border px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right">
            King&apos;s Treasury
          </th>
          <th className="border px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right">
            People&apos;s happiness
          </th>
        </tr>
      </thead>
      <tbody>
        <tr className="m-0 border-t p-0 even:bg-muted">
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Empty
          </td>
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Overflowing
          </td>
        </tr>
        <tr className="m-0 border-t p-0 even:bg-muted">
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Modest
          </td>
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Satisfied
          </td>
        </tr>
        <tr className="m-0 border-t p-0 even:bg-muted">
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Full
          </td>
          <td className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right">
            Ecstatic
          </td>
        </tr>
      </tbody>
    </table>
  </div>
))

export const List = meta.story(() => (
  <ul className="my-6 ml-6 list-disc [&>li]:mt-2">
    <li>1st level of puns: 5 gold coins</li>
    <li>2nd level of jokes: 10 gold coins</li>
    <li>3rd level of one-liners : 20 gold coins</li>
  </ul>
))

export const InlineCode = meta.story(() => (
  <code className="relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold">
    @radix-ui/react-alert-dialog
  </code>
))

export const Lead = meta.story(() => (
  <p className="text-xl text-muted-foreground">
    A modal dialog that interrupts the user with important content and expects a
    response.
  </p>
))

export const Large = meta.story(() => (
  <div className="text-lg font-semibold">Are you absolutely sure?</div>
))

export const Small = meta.story(() => (
  <small className="text-sm leading-none font-medium">Email address</small>
))

export const Muted = meta.story(() => (
  <p className="text-sm text-muted-foreground">Enter your email address.</p>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div dir="rtl">
    <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight text-balance">
      فرض الضرائب على الضحك: سجلات ضريبة النكتة
    </h1>
    <p className="text-xl leading-7 text-muted-foreground [&:not(:first-child)]:mt-6">
      في قديم الزمان، في أرض بعيدة، كان هناك ملك كسول جداً يقضي يومه كله مستلقياً
      على عرشه. في أحد الأيام، جاءه مستشاروه بمشكلة: المملكة كانت تنفد من المال.
    </p>
    <h2 className="mt-10 scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight transition-colors first:mt-0">
      خطة الملك
    </h2>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      فكر الملك طويلاً وبجد، وأخيراً توصل إلى{" "}
      <a
        href="#"
        className="font-medium text-primary underline underline-offset-4"
      >
        خطة عبقرية
      </a>
      : سيفرض ضريبة على النكات في المملكة.
    </p>
    <blockquote className="mt-6 border-s-2 ps-6 italic">
      &quot;في النهاية،&quot; قال، &quot;الجميع يستمتع بنكتة جيدة، لذا من العدل
      أن يدفعوا مقابل هذا الامتياز.&quot;
    </blockquote>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      ضريبة النكتة
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      لم يكن رعايا الملك سعداء. تذمروا واشتكوا، لكن الملك كان حازماً:
    </p>
    <ul className="my-6 ms-6 list-disc [&>li]:mt-2">
      <li>المستوى الأول من التورية: 5 قطع ذهبية</li>
      <li>المستوى الثاني من النكات: 10 قطع ذهبية</li>
      <li>المستوى الثالث من النكات القصيرة: 20 قطعة ذهبية</li>
    </ul>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      نتيجة لذلك، توقف الناس عن رواية النكات، وغرقت المملكة في الكآبة. لكن كان
      هناك شخص واحد رفض أن تحبطه حماقة الملك: مهرج البلاط المسمى المازح.
    </p>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      ثورة المازح
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      بدأ المازح يتسلل إلى القلعة في منتصف الليل ويترك النكات في كل مكان: تحت
      وسادة الملك، في حسائه، حتى في المرحاض الملكي. كان الملك غاضباً، لكنه لم
      يستطع إيقاف المازح.
    </p>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      وبعد ذلك، في يوم من الأيام، اكتشف سكان المملكة أن النكات التي تركها المازح
      كانت مضحكة جداً لدرجة أنهم لم يستطيعوا منع أنفسهم من الضحك. وبمجرد أن بدأوا
      بالضحك، لم يستطيعوا التوقف.
    </p>
    <h3 className="mt-8 scroll-m-20 text-2xl font-semibold tracking-tight">
      ثورة الشعب
    </h3>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      شعر سكان المملكة بالبهجة من الضحك، وبدأوا في رواية النكات والتورية مرة
      أخرى، وسرعان ما أصبحت المملكة بأكملها جزءاً من النكتة.
    </p>
    <div className="my-6 w-full overflow-y-auto">
      <table className="w-full">
        <thead>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <th className="border px-4 py-2 text-start font-bold">
              خزينة الملك
            </th>
            <th className="border px-4 py-2 text-start font-bold">
              سعادة الشعب
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-start">فارغة</td>
            <td className="border px-4 py-2 text-start">فائضة</td>
          </tr>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-start">متواضعة</td>
            <td className="border px-4 py-2 text-start">راضٍ</td>
          </tr>
          <tr className="m-0 border-t p-0 even:bg-muted">
            <td className="border px-4 py-2 text-start">ممتلئة</td>
            <td className="border px-4 py-2 text-start">منتشٍ</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      الملك، عندما رأى مدى سعادة رعاياه، أدرك خطأ طرقه وألغى ضريبة النكتة. أُعلن
      المازح بطلاً، وعاشت المملكة في سعادة دائمة.
    </p>
    <p className="leading-7 [&:not(:first-child)]:mt-6">
      مغزى القصة هو: لا تستهن أبداً بقوة الضحك الجيد وكن دائماً حذراً من الأفكار
      السيئة.
    </p>
  </div>
))
