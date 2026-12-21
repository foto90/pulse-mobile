// Coach settings › Hevy: the person's Hevy API key, so the coach can read their exercises, sets and loads
// (src/coach/hevy.ts). Like the provider key: a field, Test and save (one request before anything is stored), then the
// key as ••••last4 with Remove. The key itself is never shown back.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { HevyError } from "@/coach/hevy";
import { removeHevyKey, saveHevyKey, useHevySetup } from "@/coach/hevyStore";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { cn } from "@/ui/cn";
import { Text } from "@/ui/Text";
import { toast } from "@/ui/Toast";
import { GROUP_LABEL } from "@/ui/shells/LinkList";
import { Field, HINT, ROW, ROW_LABEL, ROW_VALUE, SmallButton, TextField } from "@/screens/settings/controls";

const ERROR = "text-[13px] leading-[18px] text-recovery-red-text";

export function HevySection() {
  const { t } = useTranslation("coach");
  const setup = useHevySetup();
  const [key, setKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setTesting(true);
    setError(null);
    try {
      await saveHevyKey(key);
      setKey("");
      toast.success(t("settings.hevySaved"));
    } catch (e) {
      const code = e instanceof HevyError ? e.code : "failed";
      setError(t(code === "key" ? "settings.hevyErrorKey" : code === "network" ? "settings.hevyErrorNetwork" : "settings.hevyErrorFailed"));
    }
    setTesting(false);
  };
  const remove = async () => {
    await removeHevyKey().catch(() => {});
    toast.success(t("settings.hevyRemoved"));
  };

  if (setup === undefined) return null;
  return (
    <View className="gap-2">
      <Text className={GROUP_LABEL}>{t("settings.hevy")}</Text>
      {setup.last4 ? (
        <>
          <Text className={HINT}>{t("settings.hevyHint")}</Text>
          <Card>
            <View className={cn(ROW, "px-4")}>
              <Text className={ROW_LABEL}>{t("settings.hevyKey")}</Text>
              <Text className={ROW_VALUE}>{`••••${setup.last4}`}</Text>
            </View>
          </Card>
          <View className="flex-row flex-wrap gap-2">
            <SmallButton label={t("settings.hevyRemove")} onPress={() => void remove()} />
          </View>
        </>
      ) : (
        <View className="gap-3">
          <Field label={t("settings.hevyKey")} hint={t("settings.hevyHint")}>
            <TextField accessibilityLabel={t("settings.hevyKey")} value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={200} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
          </Field>
          {!!error && (
            <Text accessibilityRole="alert" className={ERROR}>
              {error}
            </Text>
          )}
          <Button disabled={testing || !key.trim()} onPress={() => void save()}>
            {testing ? t("settings.hevyTesting") : t("settings.hevySave")}
          </Button>
        </View>
      )}
    </View>
  );
}
