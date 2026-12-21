// Home's Coach card, at the top of today: with this morning's brief (src/background/brief.ts) its headline, opening the
// brief's chat; before it, a button that asks the coach for today's brief now; without a coach key, a link to set it up.
// The brief is found among the saved chats by its id (`brief-<day>-…`), so nothing new is stored.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react-native";
import { headlineOf } from "@/coach/brief";
import { useHasCoachKey } from "@/coach/session";
import { useDataVersion } from "@/state/app";
import { listChats, loadChat, subscribe } from "@/coach/storage";
import { CoachMark } from "@/screens/coach/Coach";
import { useCardStyle } from "@/ui/Card";
import { Gradient } from "@/ui/Gradient";
import { Icon } from "@/ui/Icon";
import { push } from "@/ui/navigate";
import { Press } from "@/ui/Press";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";

type Brief = { id: string; headline: string };

/** Today's brief chat, if one was written; re-read when the chats change. */
function useTodayBrief(today: string): Brief | null | undefined {
  const [brief, setBrief] = useState<Brief | null>();
  // A brief written by the background task lands in the store without a chat event; the run's data version moves.
  const version = useDataVersion();
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const { chats } = await listChats();
        const row = chats.find((c) => c.id.startsWith(`brief-${today}-`));
        if (!row) return live && setBrief(null);
        const messages = await loadChat(row.id);
        const answer = messages?.find((m) => m.role === "assistant");
        const text = answer?.parts.map((p) => (p.type === "text" ? p.text : "")).join("") ?? "";
        if (live) setBrief({ id: row.id, headline: headlineOf(text) });
      } catch {
        if (live) setBrief(null);
      }
    };
    void read();
    const off = subscribe(() => void read());
    return () => {
      live = false;
      off();
    };
  }, [today, version]);
  return brief;
}

export function HomeCoach({ today }: { today: string }) {
  const { t } = useTranslation("coach");
  const { c } = useTheme();
  const shadow = useCardStyle();
  const hasKey = useHasCoachKey();
  const brief = useTodayBrief(today);
  if (brief === undefined) return null;
  const body = !hasKey ? t("home.setup") : brief ? brief.headline : t("home.ask");
  const go = () => push(!hasKey ? "/coach/settings" : brief ? `/coach?c=${brief.id}` : "/coach?brief=1");
  return (
    <Press activeScale={0.97} accessibilityRole="link" accessibilityLabel={`${t("home.title")}: ${body}`} onPress={go} className="w-full flex-row items-center gap-3 overflow-hidden rounded-2xl px-4 py-3.5" style={shadow}>
      <Gradient from={c["banner-from"]} to={c["banner-to"]} />
      <CoachMark size={36} />
      <View className="min-w-0 flex-1">
        <Text className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground-secondary">{brief ? t("home.briefTitle") : t("home.title")}</Text>
        <Text className="text-[15px] font-semibold leading-5 text-foreground" numberOfLines={3}>
          {body}
        </Text>
      </View>
      <Icon icon={ChevronRight} size={20} tone="foreground-secondary" strokeWidth={1.75} />
    </Press>
  );
}
