import { redirectToProject } from "../../project-context";

// Tools live under their project now; this address opens the current project's.
export function GET(request: Request): Promise<never> {
  return redirectToProject("/testimonials", new URL(request.url).searchParams);
}
