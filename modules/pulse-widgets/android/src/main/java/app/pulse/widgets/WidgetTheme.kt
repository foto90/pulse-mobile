package app.pulse.widgets

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import kotlin.math.pow

/** The colours a fixed widget theme paints with; `dark` picks the dark data colours (rings, heart) to go with it. */
internal data class WidgetPalette(
  val bg: Int, val fg: Int, val secondary: Int, val muted: Int, val track: Int,
  val card: Int, val cardTop: Int, val cardEdge: Int, val accent: Int, val warning: Int, val dark: Boolean,
)

/**
 * The widgets' colour, chosen in Settings › Widgets (owner, 2026-12-30): "dark" (the default, the app's dark ground),
 * "system" (follows the phone's light or dark theme through the XML resources), "wallpaper" (Android 12+: the
 * wallpaper's Material You colours) or a "#rrggbb" colour. A fixed theme paints the XML chrome with tints and draws the
 * artwork once in its own palette; text turns light or dark with the background so it stays readable.
 */
internal object WidgetTheme {
  private val HEX = Regex("^#[0-9a-fA-F]{6}$")
  private fun prefs(context: Context) = context.getSharedPreferences("pulse_widget_options", Context.MODE_PRIVATE)
  fun valid(theme: String) = theme == "dark" || theme == "system" || theme == "wallpaper" || HEX.matches(theme)
  fun read(context: Context): String = prefs(context).getString("theme", null)?.takeIf(::valid) ?: "dark"
  fun write(context: Context, theme: String) {
    require(valid(theme)) { "Unknown widget theme" }
    prefs(context).edit().putString("theme", theme).apply()
  }

  /** The palette to paint with, or null to follow the phone's theme. */
  fun palette(context: Context): WidgetPalette? {
    val theme = read(context)
    return when {
      theme == "system" -> null
      theme == "wallpaper" && Build.VERSION.SDK_INT >= 31 ->
        fromBase(context.getColor(android.R.color.system_accent1_800), accent = context.getColor(android.R.color.system_accent1_200))
      HEX.matches(theme) -> fromBase(Color.parseColor(theme))
      else -> darkTokens(context)
    }
  }

  /** The app's dark tokens (values-night), whatever the phone's theme. */
  private fun darkTokens(base: Context): WidgetPalette {
    val c = base.createConfigurationContext(Configuration(base.resources.configuration).apply {
      uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_YES
    })
    fun color(id: Int) = c.getColor(id)
    return WidgetPalette(
      bg = color(R.color.pulse_widget_bg), fg = color(R.color.pulse_widget_fg), secondary = color(R.color.pulse_widget_secondary),
      muted = color(R.color.pulse_widget_muted), track = color(R.color.pulse_widget_track), card = color(R.color.pulse_widget_card),
      cardTop = color(R.color.pulse_widget_card_top), cardEdge = color(R.color.pulse_widget_card_edge), accent = color(R.color.pulse_widget_blue),
      warning = color(R.color.pulse_widget_warning_text), dark = true,
    )
  }

  /** A palette around one background colour: white or near-black text by its luminance, cards and tracks mixed from both. */
  internal fun fromBase(bg: Int, accent: Int? = null): WidgetPalette {
    val dark = luminance(bg) < 0.4
    val fg = if (dark) Color.WHITE else Color.rgb(16, 21, 24)
    return WidgetPalette(
      bg = bg, fg = fg, secondary = mix(fg, bg, .78f), muted = mix(fg, bg, .66f), track = mix(fg, bg, .2f),
      card = mix(fg, bg, .08f), cardTop = mix(fg, bg, .12f), cardEdge = Color.argb(15, Color.red(fg), Color.green(fg), Color.blue(fg)),
      accent = accent ?: mix(fg, bg, .85f), warning = if (dark) Color.rgb(255, 167, 34) else Color.rgb(176, 96, 0), dark = dark,
    )
  }

  /** `a` over `b` at `amount` of `a`. */
  private fun mix(a: Int, b: Int, amount: Float): Int {
    fun ch(x: Int, y: Int) = (x * amount + y * (1 - amount)).toInt().coerceIn(0, 255)
    return Color.rgb(ch(Color.red(a), Color.red(b)), ch(Color.green(a), Color.green(b)), ch(Color.blue(a), Color.blue(b)))
  }

  /** WCAG relative luminance on [0, 1]. */
  private fun luminance(c: Int): Double {
    fun lin(v: Int) = (v / 255.0).let { if (it <= 0.03928) it / 12.92 else ((it + 0.055) / 1.055).pow(2.4) }
    return 0.2126 * lin(Color.red(c)) + 0.7152 * lin(Color.green(c)) + 0.0722 * lin(Color.blue(c))
  }
}
