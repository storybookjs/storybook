import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

import preview from "#.storybook/preview"

/** A vertically stacked set of interactive headings that each reveal a section of content. */
const meta = preview.meta({
  title: "Components/Accordion",
  component: Accordion,
})

export const Demo = meta.story(() => (
  <Accordion defaultValue={["shipping"]} className="max-w-lg">
    <AccordionItem value="shipping">
      <AccordionTrigger>What are your shipping options?</AccordionTrigger>
      <AccordionContent>
        We offer standard (5-7 days), express (2-3 days), and overnight
        shipping. Free shipping on international orders.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="returns">
      <AccordionTrigger>What is your return policy?</AccordionTrigger>
      <AccordionContent>
        Returns accepted within 30 days. Items must be unused and in original
        packaging. Refunds processed within 5-7 business days.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="support">
      <AccordionTrigger>How can I contact customer support?</AccordionTrigger>
      <AccordionContent>
        Reach us via email, live chat, or phone. We respond within 24 hours
        during business days.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))

/** A basic accordion that shows one item at a time. The first item is open by default. */
export const Basic = meta.story(() => (
  <Accordion defaultValue={["item-1"]} className="max-w-lg">
    <AccordionItem value="item-1">
      <AccordionTrigger>How do I reset my password?</AccordionTrigger>
      <AccordionContent>
        Click on &apos;Forgot Password&apos; on the login page, enter your email
        address, and we&apos;ll send you a link to reset your password. The link
        will expire in 24 hours.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-2">
      <AccordionTrigger>Can I change my subscription plan?</AccordionTrigger>
      <AccordionContent>
        Yes, you can upgrade or downgrade your plan at any time from your
        account settings. Changes will be reflected in your next billing cycle.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-3">
      <AccordionTrigger>What payment methods do you accept?</AccordionTrigger>
      <AccordionContent>
        We accept all major credit cards, PayPal, and bank transfers. All
        payments are processed securely through our payment partners.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))

/** Use the `multiple` prop to allow multiple items to be open at the same time. */
export const Multiple = meta.story(() => (
  <Accordion multiple className="max-w-lg" defaultValue={["notifications"]}>
    <AccordionItem value="notifications">
      <AccordionTrigger>Notification Settings</AccordionTrigger>
      <AccordionContent>
        Manage how you receive notifications. You can enable email alerts for
        updates or push notifications for mobile devices.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="privacy">
      <AccordionTrigger>Privacy & Security</AccordionTrigger>
      <AccordionContent>
        Control your privacy settings and security preferences. Enable
        two-factor authentication, manage connected devices, review active
        sessions, and configure data sharing preferences. You can also download
        your data or delete your account.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="billing">
      <AccordionTrigger>Billing & Subscription</AccordionTrigger>
      <AccordionContent>
        View your current plan, payment history, and upcoming invoices. Update
        your payment method, change your subscription tier, or cancel your
        subscription.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))

/** Use the `disabled` prop on `AccordionItem` to disable individual items. */
export const Disabled = meta.story(() => (
  <Accordion className="w-full">
    <AccordionItem value="item-1">
      <AccordionTrigger>Can I access my account history?</AccordionTrigger>
      <AccordionContent>
        Yes, you can view your complete account history including all
        transactions, plan changes, and support tickets in the Account History
        section of your dashboard.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-2" disabled>
      <AccordionTrigger>Premium feature information</AccordionTrigger>
      <AccordionContent>
        This section contains information about premium features. Upgrade your
        plan to access this content.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-3">
      <AccordionTrigger>How do I update my email address?</AccordionTrigger>
      <AccordionContent>
        You can update your email address in your account settings. You&apos;ll
        receive a verification email at your new address to confirm the change.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))

/** Add `border` to the `Accordion` and `border-b last:border-b-0` to the `AccordionItem` to add borders to the items. */
export const Borders = meta.story(() => (
  <Accordion className="max-w-lg rounded-lg border" defaultValue={["billing"]}>
    <AccordionItem value="billing" className="border-b px-4 last:border-b-0">
      <AccordionTrigger>How does billing work?</AccordionTrigger>
      <AccordionContent>
        We offer monthly and annual subscription plans. Billing is charged at
        the beginning of each cycle, and you can cancel anytime. All plans
        include automatic backups, 24/7 support, and unlimited team members.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="security" className="border-b px-4 last:border-b-0">
      <AccordionTrigger>Is my data secure?</AccordionTrigger>
      <AccordionContent>
        Yes. We use end-to-end encryption, SOC 2 Type II compliance, and regular
        third-party security audits. All data is encrypted at rest and in
        transit using industry-standard protocols.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem
      value="integration"
      className="border-b px-4 last:border-b-0"
    >
      <AccordionTrigger>What integrations do you support?</AccordionTrigger>
      <AccordionContent>
        We integrate with 500+ popular tools including Slack, Zapier,
        Salesforce, HubSpot, and more. You can also build custom integrations
        using our REST API and webhooks.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))

/** Wrap the `Accordion` in a `Card` component. */
export const AccordionCard = meta.story(() => (
  <Card className="w-full max-w-sm">
    <CardHeader>
      <CardTitle>Subscription & Billing</CardTitle>
      <CardDescription>
        Common questions about your account, plans, payments and cancellations.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <Accordion defaultValue={["plans"]}>
        <AccordionItem value="plans">
          <AccordionTrigger>
            What subscription plans do you offer?
          </AccordionTrigger>
          <AccordionContent>
            We offer three subscription tiers: Starter ($9/month), Professional
            ($29/month), and Enterprise ($99/month). Each plan includes
            increasing storage limits, API access, priority support, and team
            collaboration features.
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="billing">
          <AccordionTrigger>How does billing work?</AccordionTrigger>
          <AccordionContent>
            Billing occurs automatically at the start of each billing cycle. We
            accept all major credit cards, PayPal, and ACH transfers for
            enterprise customers. You&apos;ll receive an invoice via email after
            each payment.
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="cancel">
          <AccordionTrigger>How do I cancel my subscription?</AccordionTrigger>
          <AccordionContent>
            You can cancel your subscription anytime from your account settings.
            There are no cancellation fees or penalties. Your access will
            continue until the end of your current billing period.
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </CardContent>
  </Card>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Accordion defaultValue={["item-1"]} className="max-w-md">
    <AccordionItem value="item-1">
      <AccordionTrigger>كيف يمكنني إعادة تعيين كلمة المرور؟</AccordionTrigger>
      <AccordionContent>
        انقر على &apos;نسيت كلمة المرور&apos; في صفحة تسجيل الدخول، أدخل عنوان
        بريدك الإلكتروني، وسنرسل لك رابطًا لإعادة تعيين كلمة المرور. سينتهي
        صلاحية الرابط خلال 24 ساعة.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-2">
      <AccordionTrigger>
        هل يمكنني تغيير خطة الاشتراك الخاصة بي؟
      </AccordionTrigger>
      <AccordionContent>
        نعم، يمكنك ترقية أو تخفيض خطتك في أي وقت من إعدادات حسابك. ستظهر
        التغييرات في دورة الفوترة التالية.
      </AccordionContent>
    </AccordionItem>
    <AccordionItem value="item-3">
      <AccordionTrigger>ما هي طرق الدفع التي تقبلونها؟</AccordionTrigger>
      <AccordionContent>
        نقبل جميع بطاقات الائتمان الرئيسية و PayPal والتحويلات المصرفية. تتم
        معالجة جميع المدفوعات بأمان من خلال شركاء الدفع لدينا.
      </AccordionContent>
    </AccordionItem>
  </Accordion>
))
