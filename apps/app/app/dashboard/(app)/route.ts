import { redirectToProject } from "../project-context";

// The dashboard opens on the project used last (its Overview), or asks for a first one.
export function GET(request: Request): Promise<never> {
  return redirectToProject("", new URL(request.url).searchParams);
}
