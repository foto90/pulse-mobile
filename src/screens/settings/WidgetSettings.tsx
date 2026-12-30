import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { Check, ChevronDown } from "lucide-react-native";
import { getWidgetTheme, requestWidget, setWidgetTheme, widgetsAvailable } from "../../../modules/pulse-widgets";
import { appState, queryCtx } from "@/state/app";
import { refreshWidgets } from "@/widgets/publish";
import { publishCoachWidget } from "@/widgets/coach";
import { cn } from "@/ui/cn";
import { haptic } from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { MenuPanel, useMenu } from "@/ui/Menu";
import { Press } from "@/ui/Press";
import { Text } from "@/ui/Text";
import { toast } from "@/ui/Toast";
import { SectionShell } from "@/ui/shells/SectionShell";
import { HINT, ROW, ROW_LABEL } from "./controls";

const SIZES = ["small", "medium", "large", "coach"] as const;

/** Colours to paint the widgets with besides the named themes: near-black, greys, and a few deep and light tones. */
const SWATCHES = ["#000000", "#1f2937", "#475569", "#f1f5f9", "#ffffff", "#0b3d91", "#1e6091", "#0f766e", "#166534", "#7c2d12", "#9f1239", "#6b21a8", "#c2410c", "#facc15"] as const;

/** Whether a swatch is light enough to need a dark check mark (the same 0.4 luminance cut as WidgetTheme.kt). */
const light = (hex: string) => {
  const lin = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5) >= 0.4;
};

/** Widget colour: the named themes as chips, then swatches; text in the widget turns light or dark by itself (WidgetTheme.kt). */
function WidgetColor() {
  const { t } = useTranslation("widgets");
  const [theme, setTheme] = useState(() => (widgetsAvailable() ? getWidgetTheme() : "dark"));
  const pick = (next: string) => {
    haptic.tap();
    setTheme(next);
    setWidgetTheme(next).catch(() => toast.error(t("rebuild")));
  };
  // The wallpaper's Material You colours exist from Android 12 (API 31).
  const named: ("dark" | "system" | "wallpaper")[] = ["dark", "system", ...(Platform.OS === "android" && Number(Platform.Version) >= 31 ? (["wallpaper"] as const) : [])];
  const label = { dark: t("colorDark"), system: t("colorSystem"), wallpaper: t("colorWallpaper") } as const;
  return (
    <View className="gap-3 py-3">
      <Text className={ROW_LABEL}>{t("color")}</Text>
      <View className="flex-row flex-wrap gap-2">
        {named.map((key) => (
          <Press
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ selected: theme === key }}
            onPress={() => pick(key)}
            className={cn("min-h-9 justify-center rounded-full border px-3", theme === key ? "border-foreground bg-fill-pressed" : "border-border")}
          >
            <Text className="text-[14px] font-medium leading-5">{label[key]}</Text>
          </Press>
        ))}
      </View>
      <View className="flex-row flex-wrap gap-2">
        {SWATCHES.map((hex) => (
          <Press
            key={hex}
            accessibilityRole="radio"
            accessibilityLabel={hex}
            accessibilityState={{ selected: theme === hex }}
            onPress={() => pick(hex)}
            className={cn("h-9 w-9 items-center justify-center rounded-full border", theme === hex ? "border-foreground" : "border-border")}
            style={{ backgroundColor: hex }}
          >
            {theme === hex ? <Check size={16} color={light(hex) ? "#101518" : "#ffffff"} strokeWidth={2.5} /> : null}
          </Press>
        ))}
      </View>
      <Text className={HINT}>{t("colorHint")}</Text>
    </View>
  );
}

/** Add widget: one row whose sizes open in a dropdown (the kit's MenuPanel); a pick asks the launcher to pin that size. */
export function WidgetSettings() {
  const { t } = useTranslation("widgets");
  const { ref, anchor, open, close } = useMenu();
  const add = async (size: (typeof SIZES)[number]) => {
    if (!widgetsAvailable()) return toast.error(t("rebuild"));
    try {
      const { source, profile } = appState();
      if (source && profile) await refreshWidgets(queryCtx(), source, { force: true });
      if (size === "coach") await publishCoachWidget(queryCtx().today);
      toast.success(t(requestWidget(size) ? "added" : "manual"));
    } catch {
      toast.error(t("manual"));
    }
  };
  return (
    <SectionShell variant="card" title={t("title")}>
      <View ref={ref} collapsable={false}>
        <Press activeBg="bg-fill-pressed" accessibilityRole="button" accessibilityState={{ expanded: !!anchor }} onPress={() => (haptic.tap(), open())} className={cn(ROW, "-mx-2 rounded-lg px-2")}>
          <Text className={ROW_LABEL}>{t("add")}</Text>
          <Icon icon={ChevronDown} size={18} tone="muted-foreground" strokeWidth={2} />
        </Press>
        <MenuPanel anchor={anchor} onClose={close} align="end" className="min-w-56">
          {SIZES.map((size) => (
            <Press
              key={size}
              activeBg="bg-fill-pressed"
              accessibilityRole="menuitem"
              onPress={() => {
                close();
                void add(size);
              }}
              className="min-h-12 justify-center rounded-xl px-3 py-2"
            >
              <Text className="text-[15px] font-medium leading-5">{t(`sizes.${size}`)}</Text>
            </Press>
          ))}
        </MenuPanel>
      </View>
      <WidgetColor />
      <Text className={HINT}>{t("about")}</Text>
    </SectionShell>
  );
}
