import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { decodeHandoff } from "./document-handoff";

export const careAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input) => z.object({ org: z.uuid(), body: z.string().max(2850000) }).parse(input))
  .handler(async ({ context, data }): Promise<string> => {
    const x = JSON.parse(data.body);
    if (x.op === "share") decodeHandoff(JSON.stringify(x.payload));
    const rpc = context.supabase as unknown as {
      rpc: (name: string, params: object) => Promise<{ data: unknown; error: unknown }>;
    };
    const response = await rpc.rpc(
      ["analytics7", "request7"].includes(x.op) ? "sevanya_seven" : "sevanya_six",
      { p_org: data.org, x },
    );
    if (response.error || response.data == null) throw Error("Could not confirm workspace action.");
    return JSON.stringify(response.data);
  });
