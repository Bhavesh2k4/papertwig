// The jobs Worker has no public HTTP surface. Queue and scheduled handlers are added
// with the outbox; until then every request is answered with 404.
export default {
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler;
