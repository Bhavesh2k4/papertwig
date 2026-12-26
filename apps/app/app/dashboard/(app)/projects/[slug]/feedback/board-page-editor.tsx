"use client";

import {
  BOARD_PAGE_LIMITS,
  type BoardPage,
  boardColours,
  SaveBoardPage,
  shownBoardPage,
} from "@papertwig/core/board-page";
import { THEME_DEFAULTS } from "@papertwig/core/form-theme";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { type ComponentProps, useRef, useState, useTransition } from "react";
import { ColourField } from "../../../../(builder)/forms/[formId]/builder/design-controls";
import {
  OwnerProvider,
  UpgradeTag,
} from "../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { Segments } from "../testimonials/walls/wall-segments";
import { saveBoardPageAction } from "./board-page-actions";
import {
  BannerBlock,
  FIRST_LINKS,
  FooterBlock,
  LinksBlock,
  NEW_BANNER,
  PictureRow,
  type Problems,
} from "./board-page-blocks";
import { PictureUpload, PlusButton, RemoveButton } from "./board-page-parts";
import { BoardPicture, type PreviewIdea } from "./board-picture";
import { useLeaveWarning } from "./use-leave-warning";

// Feedback's Page tab (owner, 2026-12-26): what the owner adds around the board. Nothing at
// first; each block is added with a "+", changed and removed here, with the page as visitors
// would get it beside it. Visitors see it once "Save" is pressed.

/** An address as it is typed, without what linkOf adds. */
const shownUrl = (url: string) => url.replace(/^(https:\/\/|mailto:)/, "");
function forEditing(page: BoardPage): BoardPage {
  const links = (list: BoardPage["links"]) => list.map((l) => ({ ...l, url: shownUrl(l.url) }));
  return {
    ...page,
    links: links(page.links),
    banners: page.banners.map((b) => ({ ...b, url: shownUrl(b.url) })),
    footer: page.footer && { ...page.footer, links: links(page.footer.links) },
  };
}

function problemsOf(projectId: string, page: BoardPage): Problems {
  const parsed = SaveBoardPage.safeParse({ projectId, page });
  const problems: Problems = {};
  for (const issue of parsed.error?.issues ?? []) {
    problems[issue.path.slice(1).join(".")] ??= issue.message;
  }
  return problems;
}

export function BoardPageEditor({
  projectId,
  projectName,
  boardUrl,
  allowNewIdeas,
  ideas,
  page: saved,
  plan,
  owner,
}: {
  projectId: string;
  projectName: string;
  boardUrl: string;
  allowNewIdeas: boolean;
  ideas: PreviewIdea[];
  page: BoardPage;
  plan: PlanKey;
  /** May change the plan. */
  owner: boolean;
}) {
  const [kept, setKept] = useState(() => forEditing(saved));
  const [page, setPage] = useState(kept);
  /** After a save that found something wrong, each field says so until it is right. */
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const form = useRef<HTMLDivElement>(null);
  const unsaved = JSON.stringify(page) !== JSON.stringify(kept);
  useLeaveWarning(unsaved);
  const problems = checking ? problemsOf(projectId, page) : {};
  const { origin } = new URL(boardUrl);

  const save = () => {
    setError(undefined);
    if (Object.keys(problemsOf(projectId, page)).length > 0) {
      setChecking(true);
      // Once the fields say what is wrong.
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return;
    }
    start(async () => {
      const result = await saveBoardPageAction({ projectId, page }).catch(() => null);
      if (!result?.ok) {
        setError(result?.message ?? "Could not save. Try again.");
        return;
      }
      const next = forEditing(result.page);
      setKept(next);
      setPage(next);
      setChecking(false);
    });
  };

  return (
    <OwnerProvider value={owner}>
      <div className="overflow-clip rounded-sm border border-border bg-card">
        <div className="grid lg:grid-cols-[400px_minmax(0,1fr)]">
          <div ref={form} className="min-w-0 border-border lg:border-r">
            <div className="sticky top-12.5 z-5 flex min-h-14 items-center justify-between gap-3 border-b border-border bg-background px-5 py-2">
              <p
                role={error ? "alert" : "status"}
                className={
                  error
                    ? "text-[0.8125rem] font-medium text-destructive"
                    : "text-[0.8125rem] text-muted-foreground"
                }
              >
                {error ?? (unsaved ? "Not saved yet" : "Visitors see changes in a few minutes.")}
              </p>
              <Button size="sm" disabled={pending || !unsaved} onClick={save}>
                {pending ? "Saving…" : "Save"}
              </Button>
            </div>
            <fieldset disabled={pending} className="m-0 min-w-0">
              <legend className="sr-only">Blocks</legend>
              <Blocks
                projectId={projectId}
                projectName={projectName}
                origin={origin}
                plan={plan}
                page={page}
                problems={problems}
                onChange={(change) => setPage((p) => ({ ...p, ...change }))}
              />
            </fieldset>
          </div>
          <Preview
            projectName={projectName}
            allowNewIdeas={allowNewIdeas}
            ideas={ideas}
            page={shownBoardPage({ ...drafted(page), files: {} }, plan)}
            origin={origin}
          />
        </div>
      </div>
    </OwnerProvider>
  );
}

/** A block just added has no words yet: the preview says what goes there. */
function drafted(page: BoardPage): BoardPage {
  const links = (list: BoardPage["links"]) => list.map((l) => ({ ...l, name: l.name || "Link" }));
  return {
    ...page,
    links: links(page.links),
    banners: page.banners.map((b) => ({ ...b, title: b.title || "Title" })),
    footer: page.footer && { ...page.footer, links: links(page.footer.links) },
  };
}

function Blocks({
  projectId,
  projectName,
  origin,
  plan,
  page,
  problems,
  onChange,
}: {
  projectId: string;
  projectName: string;
  origin: string;
  plan: PlanKey;
  page: BoardPage;
  problems: Problems;
  onChange: (change: Partial<BoardPage>) => void;
}) {
  const { logo, colour, links, banners, footer } = page;
  const logoAllowed = hasFeature(plan, "logo");
  const bannersAllowed = hasFeature(plan, "banners");
  const fill = colour ? boardColours(colour).fill : null;
  return (
    <>
      {logo ? (
        <div className="border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="mr-auto flex items-center gap-2 text-sm font-medium">
              Logo {logoAllowed ? null : <UpgradeTag feature="your own logo" />}
            </span>
            <PictureRow
              projectId={projectId}
              src={`${origin}/files/board/${logo}`}
              what="logo"
              allowed={logoAllowed}
              onChange={(id) => onChange({ logo: id })}
            />
          </div>
          {logoAllowed ? null : (
            <p className="text-[0.8125rem] text-muted-foreground">Hidden from visitors on Free.</p>
          )}
        </div>
      ) : null}
      {colour && fill ? (
        <div className="flex items-start gap-2 border-b border-border px-5 py-3.5">
          <div className="min-w-0 flex-1 font-medium [&_label]:text-sm">
            <ColourField
              label="Colour"
              value={colour}
              shown={fill}
              adjusted={fill !== colour}
              onChange={(value) => onChange({ colour: value })}
            />
          </div>
          <RemoveButton
            className="mt-0.5"
            what="the colour"
            onClick={() => onChange({ colour: null })}
          />
        </div>
      ) : null}
      {links.length > 0 ? (
        <LinksBlock links={links} problems={problems} onChange={(l) => onChange({ links: l })} />
      ) : null}
      {banners.map((banner, i) => (
        <BannerBlock
          // biome-ignore lint/suspicious/noArrayIndexKey: banners have no id; their fields hold no state
          key={i}
          projectId={projectId}
          origin={origin}
          banner={banner}
          at={i}
          allowed={bannersAllowed}
          problems={problems}
          onChange={(b) => onChange({ banners: banners.map((x, at) => (at === i ? b : x)) })}
          onRemove={() => onChange({ banners: banners.filter((_, at) => at !== i) })}
        />
      ))}
      {footer ? (
        <FooterBlock
          footer={footer}
          problems={problems}
          onChange={(f) => onChange({ footer: f })}
        />
      ) : null}
      <div className="grid justify-items-start gap-1 px-5 py-3.5">
        {logo ? null : logoAllowed ? (
          <PictureUpload
            projectId={projectId}
            what="logo"
            words="Logo"
            onDone={(id) => onChange({ logo: id })}
          />
        ) : (
          <Locked name="Logo" feature="your own logo" />
        )}
        {colour ? null : (
          <PlusButton onClick={() => onChange({ colour: THEME_DEFAULTS.button })}>
            Colour
          </PlusButton>
        )}
        {links.length > 0 ? null : (
          <PlusButton onClick={() => onChange({ links: FIRST_LINKS })}>Links</PlusButton>
        )}
        {banners.length >= BOARD_PAGE_LIMITS.banners ? null : bannersAllowed ? (
          <PlusButton onClick={() => onChange({ banners: [...banners, NEW_BANNER] })}>
            Banner
          </PlusButton>
        ) : banners.length === 0 ? (
          <Locked name="Banner" feature="banners" />
        ) : null}
        {footer ? null : (
          <PlusButton
            onClick={() => {
              const words = `© ${projectName}`.slice(0, BOARD_PAGE_LIMITS.footer);
              onChange({ footer: { words, links: [] } });
            }}
          >
            Footer
          </PlusButton>
        )}
      </div>
    </>
  );
}

function Locked({ name, feature }: { name: string; feature: string }) {
  return (
    <p className="flex min-h-8 items-center gap-2 text-[0.8125rem] font-medium text-subtle-foreground pointer-coarse:min-h-11">
      {name} <UpgradeTag feature={feature} />
    </p>
  );
}

type Size = "computer" | "phone";
const SIZES = [
  { value: "computer", name: <MonitorIcon aria-hidden className="size-3.5" />, title: "Computer" },
  { value: "phone", name: <SmartphoneIcon aria-hidden className="size-3.5" />, title: "Phone" },
] as const;

function Preview(shown: ComponentProps<typeof BoardPicture>) {
  const [size, setSize] = useState<Size>("computer");
  return (
    <section
      aria-label="Preview"
      className="min-w-0 border-border bg-background p-4 max-lg:border-t lg:p-6"
    >
      <div className="sticky top-18 grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="justify-self-end">
          <Segments label="Preview" options={SIZES} value={size} onChange={setSize} />
        </div>
        <BoardPicture {...shown} phone={size === "phone"} />
      </div>
    </section>
  );
}
