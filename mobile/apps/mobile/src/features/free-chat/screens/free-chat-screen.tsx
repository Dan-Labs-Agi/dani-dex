import { Button, Typography } from "heroui-native";
import { type ComponentRef, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMobileSession } from "@/features/auth/context/mobile-session-context";

type Turn = { role: "user" | "assistant"; content: string };

const PRIVACY =
  "Free chat works without your computer. It uses free models, and free models may use chats to improve themselves. Do not send private information.";

export function FreeChatScreen() {
  const { session } = useMobileSession();
  const insets = useSafeAreaInsets();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  async function send() {
    const content = draft.trim();
    if (!content || busy || !session) return;
    const next: Turn[] = [...turns, { role: "user", content }].slice(-20) as Turn[];
    setTurns(next);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(new URL("/v1/free-chat", session.apiUrl).toString(), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.sessionToken}` },
        body: JSON.stringify({ messages: next }),
      });
      const body = (await response.json().catch(() => null)) as {
        text?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.text) {
        setError(body?.error?.message ?? "Free chat did not answer. Try again.");
      } else {
        setTurns([...next, { role: "assistant", content: body.text }]);
      }
    } catch {
      setError("No internet connection. Check your network and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ paddingBottom: insets.bottom }}
    >
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="gap-3 p-4"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        <Typography.Paragraph type="body-xs" className="text-text-secondary">
          {PRIVACY}
        </Typography.Paragraph>
        {turns.map((turn, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: turns are append-only
            key={index}
            className={
              turn.role === "user"
                ? "self-end rounded-2xl bg-accent px-3 py-2"
                : "self-start rounded-2xl bg-surface px-3 py-2"
            }
            style={{ maxWidth: "85%" }}
          >
            <Typography.Paragraph className={turn.role === "user" ? "text-accent-foreground" : undefined}>
              {turn.content}
            </Typography.Paragraph>
          </View>
        ))}
        {busy ? <Typography.Paragraph className="text-text-secondary">Thinking</Typography.Paragraph> : null}
        {error ? <Typography.Paragraph className="text-danger-text">{error}</Typography.Paragraph> : null}
      </ScrollView>
      <View className="flex-row items-end gap-2 px-4 pb-2">
        <TextInput
          className="min-h-11 flex-1 rounded-2xl bg-surface px-3 py-2 text-foreground"
          placeholder="Message Dani"
          multiline
          value={draft}
          onChangeText={setDraft}
          editable={!busy}
        />
        <Button isDisabled={busy || !draft.trim()} onPress={() => void send()}>
          Send
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
