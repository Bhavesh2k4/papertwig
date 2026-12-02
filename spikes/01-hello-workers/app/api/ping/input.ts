import { z } from "zod";

export const PingCreate = z.object({ body: z.string().trim().min(1).max(200) });
export const PingQuery = z.object({ id: z.uuid() });
