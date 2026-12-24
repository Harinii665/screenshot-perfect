import { prepareRecording } from "./voice-recording";
import type { Language, DemoIntent } from "./receptionist";

export const locale = { English: "en-IN", Hindi: "hi-IN", Telugu: "te-IN" };
export async function voice(
  code: string,
  language: Language,
  input: Blob | { action: "check" | "speak" | "understand"; text?: string },
  signal: AbortSignal,
  autoDetect = false,
) {
  const access: Record<string, string> = {};
  if (/^org:[a-f0-9-]{36}$/i.test(code)) {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw Error("403");
    access["Authorization"] = "Bearer " + data.session.access_token;
    access["x-voice-org"] = code.slice(4);
  } else access["x-demo-code"] = code;
  if (input instanceof Blob) input = await prepareRecording(input);
  const response = await fetch("/api/sevanya-voice", {
    method: "POST",
    signal,
    headers: {
      ...access,
      "x-language": autoDetect && input instanceof Blob ? "unknown" : locale[language],
      "Content-Type": input instanceof Blob ? input.type : "application/json",
    },
    body: input instanceof Blob ? input : JSON.stringify({ ...input, locale: locale[language] }),
  });
  if (!response.ok) {
    if (input instanceof Blob) {
      const data = await response.json().catch(() => null);
      if (typeof data?.code === "string" && /^stt_[a-z]{1,16}$/.test(data.code))
        throw new Error(data.code);
    }
    throw new Error(String(response.status));
  }
  return (await response.json()) as {
    ok?: boolean;
    text?: string;
    intent?: DemoIntent;
    locale?: string;
    wav?: string;
  };
}
