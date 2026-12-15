import { Badge } from "@papertwig/ui/components/badge";
import { Button, ButtonArrow } from "@papertwig/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@papertwig/ui/components/card";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { Section } from "@papertwig/ui/components/section";
import { Sticker } from "@papertwig/ui/components/sticker";
import { Switch } from "@papertwig/ui/components/switch";
import { Accent, Display, Eyebrow, Highlight } from "@papertwig/ui/components/typography";
import { PlantMark, plantOfTool, type ToolName } from "@papertwig/ui/marks";
import { InboxIcon, LayoutDashboardIcon, SettingsIcon } from "lucide-react";

const tools: { tool: ToolName; name: string; line: string }[] = [
  { tool: "forms", name: "Pitcher Forms", line: "Forms and the waitlist template." },
  { tool: "feedback", name: "Acorn Feedback", line: "Ideas, roadmap and changelog." },
  { tool: "testimonials", name: "Dandelion Testimonials", line: "Kind words on a shareable wall." },
];

// Quiet volume: the same components as each tool's dashboard would use them. Only the
// --tool-* tokens change between the three columns.
export function ToolAccents() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {tools.map(({ tool, name, line }) => (
        <div key={tool} data-tool={tool} className="grid gap-4 rounded-xl bg-tool-muted p-4">
          <div className="flex items-center gap-3">
            <PlantMark plant={plantOfTool[tool]} size={40} badge />
            <div>
              <p className="font-display text-lg font-bold tracking-[-0.03em]">{name}</p>
              <p className="text-muted-foreground">{line}</p>
            </div>
          </div>
          <nav aria-label={`${name} sections`} className="grid gap-1">
            <span className="flex items-center gap-2 rounded-full bg-tool-soft px-3 py-2 font-semibold text-tool-ink">
              <LayoutDashboardIcon className="size-4" /> Overview
            </span>
            <span className="flex items-center gap-2 rounded-full px-3 py-2">
              <InboxIcon className="size-4" /> Responses
            </span>
            <span className="flex items-center gap-2 rounded-full px-3 py-2">
              <SettingsIcon className="size-4" /> Settings
            </span>
          </nav>
          <Card>
            <CardHeader>
              <CardTitle>Launch waitlist</CardTitle>
              <CardDescription>
                128 sign-ups ·{" "}
                <a href="#tools" className="font-medium text-tool-ink underline underline-offset-4">
                  view all
                </a>
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2">
              <Badge variant="tool">Published</Badge>
              <Badge variant="secondary">Draft</Badge>
            </CardContent>
          </Card>
          <div className="flex flex-wrap items-center gap-3">
            <Button>Publish</Button>
            <Button variant="tool">Preview</Button>
          </div>
          <div className="flex flex-wrap gap-4">
            <Label className="gap-2">
              <Checkbox defaultChecked /> Alerts
            </Label>
            <Label className="gap-2">
              <Switch defaultChecked /> Live
            </Label>
          </div>
        </div>
      ))}
    </div>
  );
}

// Loud volume: marketing and public pages. Stacked sections, tilt, stickers.
export function LoudSample() {
  return (
    <div className="overflow-hidden rounded-2xl border-2 border-foreground">
      <Section overlap={false} className="rounded-t-none py-16 sm:py-20">
        <div className="flex flex-wrap gap-3">
          {tools.map(({ tool, name }, i) => (
            <Sticker
              key={tool}
              tone={i === 0 ? "highlight" : "paper"}
              tilt={[-3, 2, -1.5][i]}
              className="pl-1.5"
            >
              <PlantMark plant={plantOfTool[tool]} size={32} badge />
              {name}
              <Accent className="text-lg text-muted-foreground">{i === 0 ? "live" : "soon"}</Accent>
            </Sticker>
          ))}
        </div>
        <Display as="p" size="h2" className="mt-8">
          Small tools. <Accent>One</Accent> <Highlight>small</Highlight> bill.
        </Display>
        <Button size="xl" className="mt-8">
          Start free <ButtonArrow />
        </Button>
      </Section>
      <Section tone="blue" className="py-16 sm:py-20">
        <Display as="p" size="h2">
          Build. Share. <Accent>Collect.</Accent>
        </Display>
        <div className="mt-6 flex flex-col items-start gap-3">
          <Sticker tilt={-2} size="lg" className="shadow-lift">
            1 · Start from a template
          </Sticker>
          <Sticker tilt={1.5} size="lg" className="ml-8 shadow-lift">
            2 · Share the link
          </Sticker>
        </div>
      </Section>
      <Section tone="yellow" className="py-16 sm:py-20">
        <Eyebrow>Acorn Feedback</Eyebrow>
        <Display as="p" size="h3" className="mt-3">
          Ideas in. <Accent>Roadmap</Accent> out.
        </Display>
        <Card variant="loud" className="mt-6 max-w-sm" style={{ rotate: "-1.5deg" }}>
          <CardContent>Loud card: thick edge, big hard shadow, tilt.</CardContent>
        </Card>
      </Section>
    </div>
  );
}
