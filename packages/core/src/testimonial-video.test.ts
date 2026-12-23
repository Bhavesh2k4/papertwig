import { describe, expect, it } from "vitest";
import {
  ADD_TESTIMONIAL_ERRORS,
  AddTestimonialFields,
  SubmitTestimonialFields,
  TESTIMONIAL_ERRORS,
} from "./testimonial.ts";
import { videoLink, videoPageUrl, videoPlayerUrl } from "./testimonial-video.ts";

// Phase 8 slice 8: a testimonial's optional YouTube or Loom video.

const YT = "dQw4w9WgXcQ";
const LOOM = "e5b8c04bca094dd8a5507925ab887002";

describe("videoLink", () => {
  it("knows a YouTube video by each of its own link forms", () => {
    const links = [
      `https://www.youtube.com/watch?v=${YT}`,
      `https://youtube.com/watch?v=${YT}&t=42s&si=abc`,
      `https://m.youtube.com/watch?feature=share&v=${YT}`,
      `https://youtu.be/${YT}`,
      `https://youtu.be/${YT}?si=tracking&t=10`,
      `https://www.youtube.com/shorts/${YT}`,
      `https://www.youtube.com/embed/${YT}/`,
      `https://www.youtube.com/live/${YT}`,
      `https://www.youtube-nocookie.com/embed/${YT}`,
      `  https://www.youtube.com/watch?v=${YT}  `,
    ];
    for (const link of links)
      expect(videoLink(link), link).toEqual({ provider: "youtube", id: YT });
  });

  it("knows a Loom video by its share or embed page, with or without its title", () => {
    const links = [
      `https://www.loom.com/share/${LOOM}`,
      `https://loom.com/share/${LOOM}?sid=0f136068-cf47-494a-9057-b1b07f973cea`,
      `https://www.loom.com/share/Our-new-onboarding-${LOOM}`,
      `https://www.loom.com/embed/${LOOM}?hideEmbedTopBar=true`,
      `https://www.loom.com/share/${LOOM.toUpperCase()}`,
    ];
    for (const link of links) expect(videoLink(link), link).toEqual({ provider: "loom", id: LOOM });
  });

  it("refuses other sites, lookalikes, http, credentials, ports and anything not one video", () => {
    const links = [
      "",
      "not a link",
      `http://www.youtube.com/watch?v=${YT}`,
      `https://youtube.com.evil.example/watch?v=${YT}`,
      `https://evilyoutube.com/watch?v=${YT}`,
      `https://music.youtube.com/watch?v=${YT}`,
      `https://ada:pw@www.youtube.com/watch?v=${YT}`,
      `https://www.youtube.com:8443/watch?v=${YT}`,
      `https://www.youtube.com/watch?v=${YT.slice(1)}`,
      `https://www.youtube.com/watch?v=${YT}x`,
      `https://www.youtube.com/watch?v=<script>`,
      "https://www.youtube.com/playlist?list=PL123",
      "https://www.youtube.com/@papertwig",
      "https://www.youtube.com/channel/UC123",
      `https://www.youtube.com/shorts/${YT}/extra`,
      `https://youtu.be/${YT}/extra`,
      `https://www.youtube-nocookie.com/watch?v=${YT}`,
      `https://vimeo.com/${YT}`,
      `https://www.loom.com/share/${LOOM.slice(1)}`,
      `https://www.loom.com/share/${LOOM}g`,
      `https://www.loom.com/looms/${LOOM}`,
      `https://loom.com.evil.example/share/${LOOM}`,
      `https://www.loom.com/share/${"z".repeat(2000)}`,
      "javascript:alert(1)",
    ];
    for (const link of links) expect(videoLink(link), link).toBeNull();
  });

  it("builds the video's page and the player from the id alone", () => {
    expect(videoPageUrl({ provider: "youtube", id: YT })).toBe(
      `https://www.youtube.com/watch?v=${YT}`,
    );
    expect(videoPlayerUrl({ provider: "youtube", id: YT })).toBe(
      `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1`,
    );
    expect(videoPageUrl({ provider: "loom", id: LOOM })).toBe(`https://www.loom.com/share/${LOOM}`);
    expect(videoPlayerUrl({ provider: "loom", id: LOOM })).toBe(
      `https://www.loom.com/embed/${LOOM}?autoplay=1`,
    );
  });
});

describe("the video field", () => {
  const visitor = {
    rating: "5",
    text: "Great",
    name: "Ada",
    consent: "yes",
    submitKey: "00000000-0000-4000-8000-000000000001",
  };
  const owner = {
    rating: "5",
    text: "Great",
    name: "Ada",
    permission: "yes",
    submitKey: visitor.submitKey,
  };

  it("is optional: missing or empty is no video", () => {
    expect(SubmitTestimonialFields.parse(visitor).video).toBeNull();
    expect(SubmitTestimonialFields.parse({ ...visitor, video: "  " }).video).toBeNull();
    expect(AddTestimonialFields.parse(owner).video).toBeNull();
  });

  it("keeps only the provider and id", () => {
    const parsed = SubmitTestimonialFields.parse({
      ...visitor,
      video: `https://youtu.be/${YT}?t=3`,
    });
    expect(parsed.video).toEqual({ provider: "youtube", id: YT });
    const added = AddTestimonialFields.parse({
      ...owner,
      video: `https://www.loom.com/share/${LOOM}`,
    });
    expect(added.video).toEqual({ provider: "loom", id: LOOM });
  });

  it("says what is wrong, to the visitor and to the owner", () => {
    const bad = SubmitTestimonialFields.safeParse({ ...visitor, video: "https://vimeo.com/1" });
    expect(bad.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ["video", TESTIMONIAL_ERRORS.video],
    ]);
    const badOwner = AddTestimonialFields.safeParse({ ...owner, video: "https://vimeo.com/1" });
    expect(badOwner.error?.issues.map((i) => i.message)).toEqual([ADD_TESTIMONIAL_ERRORS.video]);
  });
});
