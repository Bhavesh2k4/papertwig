"use client";

// The form builder (Phase 3 slice 4; builder refresh, DECISIONS 2026-12-12): full screen,
// with a top bar and four tabs that switch in place (Build, Logic, Settings, Share), so
// unsaved edits never leave the page. Client code: it uses core's Zod-free modules
// (form-edit, form-graph, form-rules, form-access); the server checks every save with
// FormDraft and returns the problems that would stop a publish.

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { settingsOf, withPlan } from "@papertwig/core/form-access";
import type { FormKind } from "@papertwig/core/form-templates";
import type { PlanKey } from "@papertwig/core/plans";
import type { QrStyle } from "@papertwig/core/qr-rules";
import { useCallback, useMemo, useRef, useState } from "react";
import { publishFormAction, saveDraftAction } from "../../../../(app)/forms/actions";
import { formState } from "../../../../status-dot";
import { type BuilderTab, FormBar, tabHref } from "../form-bar";
import { BuildTab } from "./build-tab";
import { FilesProvider } from "./files";
import { LogicTab } from "./logic-tab";
import { PreviewDialog } from "./preview-dialog";
import type { Place } from "./problems";
import { type Live, LiveStatus, PublishButton } from "./publish";
import { SaveIndicator } from "./save-indicator";
import { SettingsTab } from "./settings-tab";
import type { FormWebhooks } from "./settings-webhooks";
import { ShareTab } from "./share-tab";
import type { EmailPeople } from "./thank-you-email";
import { OwnerProvider } from "./upgrade-tag";
import { useAutosave } from "./use-autosave";

export type Doc = { name: string; draft: FormDefinition };
export type Edit = (fn: (draft: FormDefinition) => FormDefinition) => void;
/** What the builder has open: a question or an ending (their ids never collide). */
export type Selection = { kind: "question" | "ending"; id: string } | null;

export function Builder({
  id,
  kind,
  initial,
  url,
  filesOrigin,
  published,
  stopped,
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
  /** The account's locked responses closed its forms. */
  stopped: boolean;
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
  // Problems only the publish check finds (an empty form, a file over the plan, a paid
  // feature); cleared by the next edit, which the next save checks again.
  const [refused, setRefused] = useState<FormProblem[] | null>(null);
  const shown = refused ?? problems ?? initialProblems;

  const commit = useCallback(
    (next: Doc) => {
      if (next === current.current) return;
      current.current = next;
      setDoc(next);
      change(next);
      setRefused(null);
      setLive((l) => (l ? { ...l, upToDate: false } : l));
    },
    [change],
  );
  const edit: Edit = useCallback(
    (fn) => {
      const draft = fn(current.current.draft);
      if (draft !== current.current.draft) commit({ ...current.current, draft });
    },
    [commit],
  );
  const rename = useCallback((name: string) => commit({ ...current.current, name }), [commit]);

  // The address follows the tab, so a reload or a shared link opens the same one.
  const setTab = useCallback(
    (t: BuilderTab) => {
      setTabState(t);
      window.history.replaceState(window.history.state, "", tabHref(id, t));
    },
    [id],
  );
  const onPlace = (place: Place) => {
    if (!place) return;
    if (place.kind === "settings") return setTab("settings");
    setSelected(place);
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
            state={formState(live !== null, stopped)}
            current={tab}
            onTab={setTab}
          >
            <SaveIndicator status={status} compact />
            <PreviewDialog draft={withPlan(doc.draft, plan)} name={doc.name} url={url} />
            <PublishButton
              id={id}
              ready={status.state === "saved" && shown.length === 0}
              revision={savedRevision}
              live={live}
              publish={publishFormAction}
              onPublished={(number) => setLive({ number, upToDate: true })}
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
                onSelect={setSelected}
                onPlace={onPlace}
                onLogic={() => setTab("logic")}
                problems={shown}
                plan={plan}
                url={url}
              />
            ) : tab === "logic" ? (
              <LogicTab
                draft={doc.draft}
                edit={edit}
                selected={selected?.kind === "question" ? selected.id : null}
                onSelect={(qid) => setSelected({ kind: "question", id: qid })}
                problems={shown}
                onSettings={() => setTab("settings")}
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
                onLogic={() => setTab("logic")}
              />
            ) : (
              <ShareTab
                url={url}
                openHref={`/dashboard/forms/${id}/open`}
                name={doc.name}
                live={live !== null}
                status={
                  <LiveStatus
                    url={url}
                    openHref={`/dashboard/forms/${id}/open`}
                    live={live}
                    stopped={stopped}
                  />
                }
                embedSites={settingsOf(doc.draft).embedSites}
                qrStyle={qrStyle}
              />
            )}
          </main>
        </div>
      </FilesProvider>
    </OwnerProvider>
  );
}
