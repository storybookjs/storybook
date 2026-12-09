import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AppWindowIcon, CodeIcon } from "lucide-react"

import preview from "#.storybook/preview"

/** A set of layered sections of content—known as tab panels—that are displayed one at a time. */
const meta = preview.meta({ title: "Components/Tabs", component: Tabs })

export const Demo = meta.story(() => (
  <Tabs defaultValue="overview" className="w-[400px]">
    <TabsList>
      <TabsTrigger value="overview">Overview</TabsTrigger>
      <TabsTrigger value="analytics">Analytics</TabsTrigger>
      <TabsTrigger value="reports">Reports</TabsTrigger>
      <TabsTrigger value="settings">Settings</TabsTrigger>
    </TabsList>
    <TabsContent value="overview">
      <Card>
        <CardHeader>
          <CardTitle>Overview</CardTitle>
          <CardDescription>
            View your key metrics and recent project activity. Track progress
            across all your active projects.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          You have 12 active projects and 3 pending tasks.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="analytics">
      <Card>
        <CardHeader>
          <CardTitle>Analytics</CardTitle>
          <CardDescription>
            Track performance and user engagement metrics. Monitor trends and
            identify growth opportunities.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Page views are up 25% compared to last month.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="reports">
      <Card>
        <CardHeader>
          <CardTitle>Reports</CardTitle>
          <CardDescription>
            Generate and download your detailed reports. Export data in multiple
            formats for analysis.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          You have 5 reports ready and available to export.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="settings">
      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
          <CardDescription>
            Manage your account preferences and options. Customize your
            experience to fit your needs.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Configure notifications, security, and themes.
        </CardContent>
      </Card>
    </TabsContent>
  </Tabs>
))

/** Use the `variant="line"` prop on `TabsList` for a line style. */
export const Line = meta.story(() => (
  <Tabs defaultValue="overview">
    <TabsList variant="line">
      <TabsTrigger value="overview">Overview</TabsTrigger>
      <TabsTrigger value="analytics">Analytics</TabsTrigger>
      <TabsTrigger value="reports">Reports</TabsTrigger>
    </TabsList>
  </Tabs>
))

/** Use `orientation="vertical"` for vertical tabs. */
export const Vertical = meta.story(() => (
  <Tabs defaultValue="account" orientation="vertical">
    <TabsList>
      <TabsTrigger value="account">Account</TabsTrigger>
      <TabsTrigger value="password">Password</TabsTrigger>
      <TabsTrigger value="notifications">Notifications</TabsTrigger>
    </TabsList>
  </Tabs>
))

export const Disabled = meta.story(() => (
  <Tabs defaultValue="home">
    <TabsList>
      <TabsTrigger value="home">Home</TabsTrigger>
      <TabsTrigger value="settings" disabled>
        Disabled
      </TabsTrigger>
    </TabsList>
  </Tabs>
))

export const Icons = meta.story(() => (
  <Tabs defaultValue="preview">
    <TabsList>
      <TabsTrigger value="preview">
        <AppWindowIcon />
        Preview
      </TabsTrigger>
      <TabsTrigger value="code">
        <CodeIcon />
        Code
      </TabsTrigger>
    </TabsList>
  </Tabs>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Tabs defaultValue="overview" className="w-full max-w-sm" dir="rtl">
    <TabsList dir="rtl">
      <TabsTrigger value="overview">نظرة عامة</TabsTrigger>
      <TabsTrigger value="analytics">التحليلات</TabsTrigger>
      <TabsTrigger value="reports">التقارير</TabsTrigger>
      <TabsTrigger value="settings">الإعدادات</TabsTrigger>
    </TabsList>
    <TabsContent value="overview">
      <Card dir="rtl">
        <CardHeader>
          <CardTitle>نظرة عامة</CardTitle>
          <CardDescription>
            عرض مقاييسك الرئيسية وأنشطة المشروع الأخيرة. تتبع التقدم عبر جميع
            مشاريعك النشطة.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          لديك ١٢ مشروعًا نشطًا و٣ مهام معلقة.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="analytics">
      <Card dir="rtl">
        <CardHeader>
          <CardTitle>التحليلات</CardTitle>
          <CardDescription>
            تتبع مقاييس الأداء ومشاركة المستخدمين. راقب الاتجاهات وحدد فرص
            النمو.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          زادت مشاهدات الصفحة بنسبة ٢٥٪ مقارنة بالشهر الماضي.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="reports">
      <Card dir="rtl">
        <CardHeader>
          <CardTitle>التقارير</CardTitle>
          <CardDescription>
            إنشاء وتنزيل تقاريرك التفصيلية. تصدير البيانات بتنسيقات متعددة
            للتحليل.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          لديك ٥ تقارير جاهزة ومتاحة للتصدير.
        </CardContent>
      </Card>
    </TabsContent>
    <TabsContent value="settings">
      <Card dir="rtl">
        <CardHeader>
          <CardTitle>الإعدادات</CardTitle>
          <CardDescription>
            إدارة تفضيلات حسابك وخياراته. تخصيص تجربتك لتناسب احتياجاتك.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          تكوين الإشعارات والأمان والسمات.
        </CardContent>
      </Card>
    </TabsContent>
  </Tabs>
))
