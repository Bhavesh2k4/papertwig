"use client";

import {
  BANNER_PLACES,
  type Banner,
  type BannerPlace,
  BOARD_PAGE_LIMITS,
  type BoardPage,
  type PageLink,
} from "@papertwig/core/board-page";
import { SettingRow } from "../../../../(builder)/forms/[formId]/builder/setting-row";
import { UpgradeTag } from "../../../../(builder)/forms/[formId]/builder/upgrade-tag";
import { Segments } from "../testimonials/walls/wall-segments";
import { Field, PictureUpload, PlusButton, RemoveButton } from "./board-page-parts";

// The Page tab's blocks once added: links, a banner and the footer.

const L = BOARD_PAGE_LIMITS;
const PLACE_NAMES: Record<BannerPlace, string> = { top: "Top", side: "Side", bottom: "Bottom" };
const PLACES = BANNER_PLACES.map((value) => ({ value, name: PLACE_NAMES[value] }));
const NEW_LINK: PageLink = { name: "", url: "" };
export const NEW_BANNER: Banner = {
  place: "top",
  image: null,
  title: "",
  words: "",
  url: "",
  button: "",
};

/** What is wrong, by the field's path in the page, such as "links.0.url". */
export type Problems = Record<string, string>;
const swap = <T,>(list: T[], at: number, item: T) => list.map((x, i) => (i === at ? item : x));

function LinkRows({
  links,
  path,
  problems,
  onChange,
}: {
  links: PageLink[];
  path: string;
  problems: Problems;
  onChange: (links: PageLink[]) => void;
}) {
  return (
    <div className="grid gap-2">
      {links.map((link, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: links have no id; their fields hold no state
          key={i}
          className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-start gap-2"
        >
          <Field
            label={`Name of link ${i + 1}`}
            hideLabel
            placeholder="Pricing"
            value={link.name}
            max={L.linkName}
            problem={problems[`${path}.${i}.name`]}
            onChange={(name) => onChange(swap(links, i, { ...link, name }))}
          />
          <Field
            label={`Address of link ${i + 1}`}
            hideLabel
            placeholder="papertwig.com/pricing"
            value={link.url}
            max={L.url}
            problem={problems[`${path}.${i}.url`]}
            onChange={(url) => onChange(swap(links, i, { ...link, url }))}
          />
          <RemoveButton
            className="mt-1 pointer-coarse:mt-0.5"
            what={`link ${i + 1}`}
            onClick={() => onChange(links.filter((_, at) => at !== i))}
          />
        </div>
      ))}
      {links.length < L.links ? (
        <PlusButton onClick={() => onChange([...links, NEW_LINK])}>Link</PlusButton>
      ) : null}
    </div>
  );
}

export function LinksBlock({
  links,
  problems,
  onChange,
}: {
  links: PageLink[];
  problems: Problems;
  onChange: (links: PageLink[]) => void;
}) {
  return (
    <SettingRow
      label="Links"
      control={
        <RemoveButton
          className="-my-1.5 pointer-coarse:-my-3"
          what="the links"
          onClick={() => onChange([])}
        />
      }
    >
      <LinkRows links={links} path="links" problems={problems} onChange={onChange} />
    </SettingRow>
  );
}
export const FIRST_LINKS = [NEW_LINK];

export function BannerBlock({
  projectId,
  origin,
  banner,
  at,
  allowed,
  problems,
  onChange,
  onRemove,
}: {
  projectId: string;
  origin: string;
  banner: Banner;
  /** Its place in the list, from 0. */
  at: number;
  /** The plan has banners; without, those left from before are only not shown. */
  allowed: boolean;
  problems: Problems;
  onChange: (banner: Banner) => void;
  onRemove: () => void;
}) {
  const name = at === 0 ? "Banner" : `Banner ${at + 1}`;
  const set = (change: Partial<Banner>) => onChange({ ...banner, ...change });
  const problem = (key: keyof Banner) => problems[`banners.${at}.${key}`];
  return (
    <SettingRow
      label={name}
      tag={allowed ? null : <UpgradeTag feature="banners" />}
      {...(allowed ? {} : { note: "Hidden from visitors on Free." })}
      control={
        <RemoveButton
          className="-my-1.5 pointer-coarse:-my-3"
          what={name.toLowerCase()}
          onClick={onRemove}
        />
      }
    >
      <div className="grid gap-3">
        <Segments
          label={`${name}: place`}
          options={PLACES}
          value={banner.place}
          onChange={(place) => set({ place })}
        />
        <Field
          label="Title"
          value={banner.title}
          max={L.title}
          problem={problem("title")}
          onChange={(title) => set({ title })}
        />
        <Field
          label="Words"
          value={banner.words}
          max={L.words}
          problem={problem("words")}
          onChange={(words) => set({ words })}
        />
        <Field
          label="Link"
          placeholder="papertwig.com/pricing"
          value={banner.url}
          max={L.url}
          problem={problem("url")}
          onChange={(url) => set({ url })}
        />
        {banner.url ? (
          <Field
            label="Button"
            placeholder="Learn more"
            value={banner.button}
            max={L.button}
            problem={problem("button")}
            onChange={(button) => set({ button })}
          />
        ) : null}
        {banner.image ? (
          <PictureRow
            projectId={projectId}
            src={`${origin}/files/board/${banner.image}`}
            what="picture"
            allowed={allowed}
            onChange={(image) => set({ image })}
          />
        ) : allowed ? (
          <PictureUpload
            projectId={projectId}
            what="picture"
            words="Picture"
            onDone={(image) => set({ image })}
          />
        ) : null}
      </div>
    </SettingRow>
  );
}

/** A picture in use: what it is, "Replace" and "×". */
export function PictureRow({
  projectId,
  src,
  what,
  allowed,
  onChange,
}: {
  projectId: string;
  src: string;
  what: string;
  allowed: boolean;
  onChange: (imageId: string | null) => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <img src={src} alt={`Your ${what}`} className="mr-auto h-8 max-w-32 object-contain" />
      {allowed ? (
        <PictureUpload projectId={projectId} what={what} words="Replace" onDone={onChange} />
      ) : null}
      <RemoveButton what={`the ${what}`} onClick={() => onChange(null)} />
    </div>
  );
}

export function FooterBlock({
  footer,
  problems,
  onChange,
}: {
  footer: NonNullable<BoardPage["footer"]>;
  problems: Problems;
  onChange: (footer: BoardPage["footer"]) => void;
}) {
  return (
    <SettingRow
      label="Footer"
      control={
        <RemoveButton
          className="-my-1.5 pointer-coarse:-my-3"
          what="the footer"
          onClick={() => onChange(null)}
        />
      }
    >
      <div className="grid gap-3">
        <Field
          label="Words"
          value={footer.words}
          max={L.footer}
          problem={problems["footer.words"]}
          onChange={(words) => onChange({ ...footer, words })}
        />
        <LinkRows
          links={footer.links}
          path="footer.links"
          problems={problems}
          onChange={(links) => onChange({ ...footer, links })}
        />
      </div>
    </SettingRow>
  );
}
