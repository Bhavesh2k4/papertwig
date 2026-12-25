"use client";

// The form builder (Phase 3 slice 4; builder refresh, DECISIONS 2026-12-12): full screen,
// with a top bar and four tabs that switch in place (Build, Logic, Settings, Share), so
// unsaved edits never leave the page. Client code: it uses core's Zod-free modules
// (form-edit, form-reach, form-rules, form-access); the server checks every save with
// FormDraft and returns the problems that would stop a publish.

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { withPlan } from "@papertwig/core/form-access";
import { WELCOME_ID } from "@papertwig/core/form-rules";
import type { FormKind } from "@papertwig/core/form-templates";
import type { PlanKey } from "@papertwig/core/plans";
import type { QrStyle } from "@papertwig/core/qr-rules";
import { useCallback, useMemo, useRef, useState } from "react";
import { publishFormAction, saveDraftAction } from "../../../../(app)/forms/actions";
import { formState } from "../../../../status-dot";
import { type BuilderTab, FormBar, tabHref } from "../form-bar";
import { BuildTab } from "./build-tab";
import { FilesProvider } from "./files";
import { emptyHistory, type History, moveOn, remember, step } from "./history";
import { LogicTab } from "./logic-tab";
import { PreviewDialog } from "./preview-dialog";
import type { Place } from "./problems";
import { type JustPublished, type Live, LiveStatus, PublishButton } from "./publish";
import { SaveIndicator } from "./save-indicator";
import { SettingsTab } from "./settings-tab";
import type { FormWebhooks } from "./settings-webhooks";
import { ShareTab } from "./share-tab";
import type { EmailPeople } from "./thank-you-email";
import { UndoButtons, type Way } from "./undo-buttons";
import { OwnerProvider } from "./upgrade-tag";
import { useAutosave } from "./use-autosave";

export type Doc = { name: string; draft: FormDefinition };
export type Edit = (fn: (draft: FormDefinition) => FormDefinition) => void;
/** What the builder has open: the welcome page, a question or an ending (their ids never collide). */
export type Selection = { kind: "question" | "ending" | "welcome"; id: string } | null;

export function Builder({
  id,
  kind,
  initial,
  url,
  filesOrigin,
  published,
  closed,
  problems: initialProblems,
  plan,
  hasPassword,
  qrStyle,
  webhooks,
  people,
  owner,
  tab: initialTab,
}: {
  id: string;
  kind: FormKind;
  initial: Doc & { revision: number };
  /** The form's public address (it 404s until published). */
  url: string;
  /** Where the form's pictures are served: its project's pages host. */
  filesOrigin: string;
  published: Live;
  /** Published, but takes no responses now. */
  closed: boolean;
  problems: FormProblem[];
  plan: PlanKey;
  hasPassword: boolean;
  /** The Share tab's QR code design (the plain code until one is saved). */
  qrStyle: QrStyle;
  /** The workspace's webhooks and whether each receives this form (Settings tab). */
  webhooks: FormWebhooks;
  /** Who the thank-you email may be from and reply to (Settings › Emails). */
  people: EmailPeople;
  /** May change the plan: "Upgrade" shows only for them. */
  owner: boolean;
  tab: BuilderTab;
}) {
  const [doc, setDoc] = useState<Doc>({ name: initial.name, draft: initial.draft });
  const current = useRef(doc);
  const first = initial.draft.questions[0];
  const [selected, setSelected] = useState<Selection>(
    first ? { kind: "question", id: first.id } : null,
  );
  const [tab, setTabState] = useState<BuilderTab>(initialTab);
  const { status, problems, change, savedRevision } = useAutosave(
    id,
    initial.revision,
    saveDraftAction,
  );
  const [live, setLive] = useState<Live>(published);
  const [justPublished, setJustPublished] = useState<JustPublished>(null);
  // Problems only the publish check finds (an empty form, a file over the plan, a paid
  // feature); cleared by the next edit, which the next save checks again.
  const [refused, setRefused] = useState<FormProblem[] | null>(null);
  const shown = refused ?? problems ?? initialProblems;

  const history = useRef<History<Doc>>(emptyHistory);
  const [can, setCan] = useState<Record<Way, boolean>>({ undo: false, redo: false });
  /** Counts undos and redos: Settings' boxes start again from the draft. */
  const [turns, setTurns] = useState(0);
  const track = useCallback((next: History<Doc>) => {
    history.current = next;
    setCan({ undo: next.past.length > 0, redo: next.future.length > 0 });
  }, []);
  const show = useCallback(
    (next: Doc, past: History<Doc>) => {
      track(past);
      current.current = next;
      setDoc(next);
      change(next);
      setRefused(null);
      setLive((l) => (l ? { ...l, upToDate: false } : l));
    },
    [change, track],
  );
  const commit = useCallback(
    (next: Doc) => {
      const before = current.current;
      if (next !== before) show(next, remember(history.current, before, Date.now()));
    },
    [show],
  );
  const onStep = (way: Way) => {
    const to = step(history.current, current.current, way);
    if (!to) return;
    show(to.doc, to.history);
    setTurns((n) => n + 1);
    // What was open may be gone.
    if (selected && !isThere(to.doc.draft, selected)) {
      const q = to.doc.draft.questions[0];
      setSelected(q ? { kind: "question", id: q.id } : null);
    }
  };
  const edit: Edit = useCallback(
    (fn) => {
      const draft = fn(current.current.draft);
      if (draft !== current.current.draft) commit({ ...current.current, draft });
    },
    [commit],
  );
  const open = (next: Selection) => {
    setSelected(next);
    if (next?.id === selected?.id) return;
    // Adding a page opens it and deleting one closes it: that edit can still be undone.
    const before = history.current.past.at(-1)?.draft;
    const added = before && next && !isThere(before, next);
    const deleted = selected && !isThere(current.current.draft, selected);
    track(moveOn(history.current, Boolean(added || deleted)));
  };
  const rename = useCallback((name: string) => commit({ ...current.current, name }), [commit]);

  // The address follows the tab, so a reload or a shared link opens the same one.
  const setTab = (t: BuilderTab) => {
    if (t !== tab) track(emptyHistory);
    setTabState(t);
    setJustPublished(null);
    window.history.replaceState(window.history.state, "", tabHref(id, t));
  };
  const onPlace = (place: Place) => {
    if (!place) return;
    if (!("id" in place)) return setTab(place.kind);
    open(place);
    setTab("build");
  };
  const files = useMemo(() => ({ formId: id, filesOrigin }), [id, filesOrigin]);

  return (
    <OwnerProvider value={owner}>
      <FilesProvider value={files}>
        <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
          <FormBar
            formId={id}
            name={doc.name}
            kind={kind}
            state={formState(live !== null, closed)}
            current={tab}
            onTab={setTab}
          >
            <UndoButtons can={can} onStep={onStep} />
            <SaveIndicator status={status} compact />
            <PreviewDialog draft={withPlan(doc.draft, plan)} name={doc.name} url={url} />
            <PublishButton
              id={id}
              ready={status.state === "saved" && shown.length === 0}
              revision={savedRevision}
              live={live}
              publish={publishFormAction}
              onPublished={(number) => {
                setLive({ number, upToDate: true });
                setTab("share");
                setJustPublished(live ? "again" : "first");
              }}
              onProblems={(p) => {
                setRefused(p);
                setTab("build");
              }}
            />
          </FormBar>
          <main className="min-h-0 overflow-y-auto">
            {tab === "build" ? (
              <BuildTab
                draft={doc.draft}
                edit={edit}
                selected={selected}
                onSelect={open}
                onPlace={onPlace}
                onLogic={() => setTab("logic")}
                problems={shown}
                plan={plan}
                kind={kind}
                url={url}
              />
            ) : tab === "logic" ? (
              <LogicTab
                draft={doc.draft}
                edit={edit}
                selected={selected?.kind === "question" ? selected.id : null}
                onSelect={(qid) => open({ kind: "question", id: qid })}
                problems={shown}
              />
            ) : tab === "settings" ? (
              <SettingsTab
                formId={id}
                name={doc.name}
                onRename={rename}
                draft={doc.draft}
                edit={edit}
                plan={plan}
                kind={kind}
                hasPassword={hasPassword}
                url={url}
                webhooks={webhooks}
                people={people}
                turns={turns}
                onLogic={() => setTab("logic")}
              />
            ) : (
              <ShareTab
                url={url}
                openHref={`/dashboard/forms/${id}/open`}
                name={doc.name}
                live={live !== null}
                kind={kind}
                closed={closed}
                justPublished={justPublished}
                status={<LiveStatus live={live} closed={closed} />}
                draft={doc.draft}
                edit={edit}
                plan={plan}
                qrStyle={qrStyle}
              />
            )}
          </main>
        </div>
      </FilesProvider>
    </OwnerProvider>
  );
}

function isThere(draft: FormDefinition, { kind, id }: NonNullable<Selection>): boolean {
  if (kind === "welcome") return draft.welcome !== undefined && id === WELCOME_ID;
  const list = kind === "question" ? draft.questions : (draft.endings ?? []);
  return list.some((x) => x.id === id);
}
