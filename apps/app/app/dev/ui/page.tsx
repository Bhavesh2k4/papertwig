import { Alert, AlertDescription, AlertTitle } from "@papertwig/ui/components/alert";
import { Badge } from "@papertwig/ui/components/badge";
import { Button, ButtonArrow } from "@papertwig/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@papertwig/ui/components/card";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { Separator } from "@papertwig/ui/components/separator";
import { Skeleton } from "@papertwig/ui/components/skeleton";
import { Sticker } from "@papertwig/ui/components/sticker";
import { Textarea } from "@papertwig/ui/components/textarea";
import { Accent, Display, Eyebrow, Highlight } from "@papertwig/ui/components/typography";
import { Logo, LogoMark, PlantMark } from "@papertwig/ui/marks";
import { CircleAlertIcon, CircleCheckIcon, Loader2Icon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Interactive } from "./interactive";
import { Scales, Swatches } from "./swatches";
import { LoudSample, ToolAccents } from "./volumes";

// Development only: every component and state in one place (Phase 1 slice 3).
export const metadata: Metadata = { title: "UI kit (dev)", robots: { index: false } };

const variants = [
  "default",
  "highlight",
  "outline",
  "secondary",
  "ghost",
  "destructive",
  "link",
] as const;

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="grid gap-5">
      <div>
        <h2 className="font-display text-h3 font-extrabold">{title}</h2>
        {note ? <p className="mt-1 max-w-prose text-muted-foreground">{note}</p> : null}
      </div>
      {children}
      <Separator className="mt-6" />
    </section>
  );
}

export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto grid max-w-6xl gap-12 px-4 py-10 text-sm sm:px-8">
      <header className="grid gap-6">
        <a href="#top" aria-label="Papertwig home" className="w-fit rounded-md">
          <Logo size={34} />
        </a>
        <div>
          <Eyebrow className="text-muted-foreground">Development only</Eyebrow>
          <Display as="h1" size="display" className="mt-2">
            UI <Highlight>kit</Highlight>
          </Display>
          <p className="mt-4 max-w-prose text-lead">
            One kit, two volumes. The dashboard is quiet; marketing and public pages turn it up.
            Each tool owns one colour family.
          </p>
        </div>
      </header>

      <Section
        id="colours"
        title="Colours"
        note="Neutrals and roles, then the four scales. Each chip shows its best text colour and ratio."
      >
        <Swatches />
        <Scales />
      </Section>

      <Section
        id="tools"
        title="Tool accents (quiet)"
        note='Same components in each column; only data-tool="forms | feedback | testimonials" changes. Main buttons stay ink.'
      >
        <ToolAccents />
      </Section>

      <Section
        id="loud"
        title="Loud volume"
        note="Marketing and public pages: stacked sections, tilt, stickers, display type."
      >
        <LoudSample />
      </Section>

      <Section id="type" title="Type">
        <div className="grid gap-4">
          <Display as="p" size="hero">
            Small <Accent>tools.</Accent>
          </Display>
          <Display as="p" size="display">
            Meet the <Highlight>flock.</Highlight>
          </Display>
          <Display as="p" size="h2">
            Every tool. Every <Accent>plan.</Accent>
          </Display>
          <Display as="p" size="h3">
            Card heading, h3
          </Display>
          <p className="text-lead">Marketing body. Lines stay under 65 characters.</p>
          <p className="font-display text-title font-bold">App page title, 30 (24 on phones)</p>
          <p>Dashboard body, 14/20, Inter.</p>
          <p className="text-muted-foreground">Muted text for hints and metadata.</p>
        </div>
      </Section>

      <Section
        id="marks"
        title="Logo and plant marks"
        note="Line drawings for the top bar, tool tiles, tool pages and empty states."
      >
        <div className="flex flex-wrap items-center gap-8">
          <Logo size={40} />
          <LogoMark size={48} title="Papertwig" />
          <PlantMark plant="pitcher" size={48} title="Pitcher Forms" />
          <PlantMark plant="acorn" size={48} title="Acorn Feedback" />
          <PlantMark plant="dandelion" size={48} title="Dandelion Testimonials" />
          <PlantMark plant="pitcher" size={56} badge title="Pitcher Forms" />
          <PlantMark plant="acorn" size={56} badge title="Acorn Feedback" />
          <PlantMark plant="dandelion" size={56} badge title="Dandelion Testimonials" />
        </div>
      </Section>

      <Section id="buttons" title="Buttons, badges, stickers">
        <div className="flex flex-wrap gap-2">
          {variants.map((v) => (
            <Button key={v} variant={v}>
              {v}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
          <Button size="xl">
            Start free <ButtonArrow />
          </Button>
          <Button size="icon" aria-label="Add">
            <PlusIcon />
          </Button>
          <Button disabled>Disabled</Button>
          <Button disabled>
            <Loader2Icon className="animate-spin" /> Saving
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>Published</Badge>
          <Badge variant="secondary">Draft</Badge>
          <Badge variant="highlight">New</Badge>
          <Badge variant="outline">Closed</Badge>
          <Badge variant="destructive">Failed</Badge>
        </div>
        <div className="flex flex-wrap gap-4 py-2">
          <Sticker tone="highlight">Free to start</Sticker>
          <Sticker tone="pink" tilt={1.5}>
            Every tool, every plan
          </Sticker>
          <Sticker tone="blue" tilt={-1}>
            Magic-link sign-in
          </Sticker>
          <Sticker tilt={2} render={<a href="#buttons" />}>
            Sticker as a link
          </Sticker>
        </div>
      </Section>

      <Section id="inputs" title="Inputs">
        <div className="grid max-w-md gap-4">
          <div className="grid gap-2">
            <Label htmlFor="name">Form name</Label>
            <Input id="name" placeholder="Launch waitlist" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              defaultValue="not-an-email"
              aria-invalid
              aria-describedby="email-error"
            />
            <p id="email-error" className="text-destructive text-xs">
              Enter an email address like name@example.com.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="slug">Slug (disabled)</Label>
            <Input id="slug" defaultValue="launch" disabled />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="message">Message</Label>
            <Textarea id="message" placeholder="Tell us what you are building" />
          </div>
        </div>
        <Interactive />
      </Section>

      <Section
        id="cards"
        title="Cards"
        note="default for the dashboard, flat for dense lists, loud for marketing."
      >
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Default card</CardTitle>
              <CardDescription>Hairline edge, 12px corners. The app default.</CardDescription>
            </CardHeader>
            <CardContent>Content goes here.</CardContent>
            <CardFooter>
              <Button size="sm">Open</Button>
            </CardFooter>
          </Card>
          <Card variant="flat">
            <CardHeader>
              <CardTitle>Flat card</CardTitle>
              <CardDescription>Hairline, for tables and long lists (same look).</CardDescription>
            </CardHeader>
            <CardContent>Content goes here.</CardContent>
          </Card>
          <Card variant="loud">
            <CardHeader>
              <CardTitle>Loud card</CardTitle>
              <CardDescription>Marketing and public pages.</CardDescription>
            </CardHeader>
            <CardContent>Content goes here.</CardContent>
          </Card>
        </div>
      </Section>

      <Section
        id="shell"
        title="Dashboard shell"
        note="Sidebar (a sheet below 768px), page header and empty state. See the full shell at /dashboard."
      >
        <div className="rounded-xl border bg-background p-6">
          <PageHeader
            title="Pitcher Forms"
            description="Forms and waitlists."
            action={
              <Button>
                <PlusIcon /> New form
              </Button>
            }
          />
        </div>
        <a href="/dashboard" className="w-fit text-tool-ink underline underline-offset-4">
          Open /dashboard
        </a>
      </Section>

      <Section
        id="states"
        title="States"
        note="Plant drawings live here: empty states and other in-app moments."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div className="grid content-start gap-2">
            <h3 className="font-semibold">Loading</h3>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
          <div className="grid gap-2" data-tool="forms">
            <h3 className="font-semibold">Empty</h3>
            <EmptyState
              plant="pitcher"
              title="No forms yet"
              description="Start from the waitlist template and publish in a minute."
              action={<Button>Create a form</Button>}
            />
          </div>
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Could not load responses</AlertTitle>
            <AlertDescription>Check your connection and try again.</AlertDescription>
          </Alert>
          <Alert variant="tool" data-tool="feedback">
            <CircleCheckIcon />
            <AlertTitle>Idea published</AlertTitle>
            <AlertDescription>It is on your public board now.</AlertDescription>
          </Alert>
        </div>
      </Section>

      <Section id="drawings" title="Plant drawings">
        <div className="flex flex-wrap items-end gap-8">
          <PlantMark plant="pitcher" size={64} title="Pitcher plant, 64px" />
          <PlantMark plant="acorn" size={128} title="Acorn, 128px" />
          <PlantMark plant="dandelion" size={256} title="Dandelion, 256px" />
        </div>
      </Section>
    </main>
  );
}
