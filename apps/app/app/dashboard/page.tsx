import { Card, CardDescription, CardHeader, CardTitle } from "@papertwig/ui/components/card";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { BirdMark, birdOfTool } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import Link from "next/link";
import { toolItems } from "./nav";

export const metadata: Metadata = { title: "Home" };

export default function DashboardHome() {
  return (
    <>
      <PageHeader title="Home" description="Your three tools in one place." />
      <ul className="grid gap-4 md:grid-cols-3">
        {toolItems.map((item) =>
          item.tool ? (
            <li key={item.href} data-tool={item.tool}>
              <Link
                href={item.href}
                className="block h-full rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Card className="h-full transition-[translate] hover:-translate-y-0.5">
                  <CardHeader>
                    <BirdMark bird={birdOfTool[item.tool]} size={44} badge />
                    <CardTitle className="mt-3">{item.label}</CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </>
  );
}
