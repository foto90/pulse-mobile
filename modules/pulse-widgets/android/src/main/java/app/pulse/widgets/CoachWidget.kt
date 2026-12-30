package app.pulse.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.app.PendingIntent
import android.net.Uri
import android.util.AtomicFile
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * The Coach widget: this morning's brief (src/background/brief.ts) as its headline and today's one-line plan, opening the
 * brief's chat. Before today's brief exists it offers to ask for one. The app writes a tiny summary (src/widgets/coach.ts):
 * texts already in the person's language, the local day it is for, and the links. Plain TextViews in the widget palette,
 * so the launcher re-themes it for light and dark without a redraw.
 */
class PulseCoachWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) { ids.forEach { manager.updateAppWidget(it, coachViews(context, it, CoachCache.read(context), System.currentTimeMillis())) } }
}

internal object CoachCache {
  private val lock = Any()
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "pulse-coach-widget.json"))
  fun read(context: Context): JSONObject? = synchronized(lock) {
    try {
      val bytes = file(context).openRead().use { it.readBytes() }
      if (bytes.size > 16_384) null else JSONObject(String(bytes, Charsets.UTF_8)).takeIf { it.optInt("version") == 1 }
    } catch (_: Exception) { null }
  }
  fun write(context: Context, text: String) = synchronized(lock) {
    require(text.toByteArray(Charsets.UTF_8).size <= 16_384) { "Coach widget summary is too large" }
    require(JSONObject(text).optInt("version") == 1) { "Unsupported coach widget summary" }
    val target = file(context)
    val stream = target.startWrite()
    try { stream.write(text.toByteArray(Charsets.UTF_8)); target.finishWrite(stream) }
    catch (error: Exception) { target.failWrite(stream); throw error }
  }
  fun clear(context: Context) = synchronized(lock) { file(context).delete() }
}

internal fun hasCoachWidgets(context: Context): Boolean =
  AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, PulseCoachWidgetProvider::class.java)).isNotEmpty()

internal fun updateCoachWidgets(context: Context) {
  val manager = AppWidgetManager.getInstance(context)
  val data = CoachCache.read(context)
  manager.getAppWidgetIds(ComponentName(context, PulseCoachWidgetProvider::class.java)).forEach { manager.updateAppWidget(it, coachViews(context, it, data, System.currentTimeMillis())) }
}

private fun localDay(ms: Long, zone: String): String =
  SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone(zone) }.format(Date(ms))

/** The summary is for one local day: on another day it shows its "ask" texts, never yesterday's brief as today's. */
internal fun coachViews(context: Context, id: Int, data: JSONObject?, nowMs: Long): RemoteViews {
  val views = RemoteViews(context.packageName, R.layout.pulse_widget_coach)
  val label = data?.optString("label")?.takeIf { it.isNotBlank() } ?: "Coach"
  val today = data != null && data.optString("day") == localDay(nowMs, data.optString("timeZone", TimeZone.getDefault().id))
  val brief = if (today) data?.optJSONObject("brief") else null
  val title: String
  val line: String?
  val href: String
  if (brief != null) {
    title = brief.optString("title")
    line = brief.optString("today").takeIf { it.isNotBlank() }
    href = brief.optString("href")
  } else if (data != null) {
    title = data.optString("askTitle")
    line = data.optString("askBody").takeIf { it.isNotBlank() }
    href = data.optString("askHref")
  } else {
    title = context.getString(R.string.pulse_widget_coach_empty)
    line = null
    href = "pulse:///"
  }
  WidgetTheme.palette(context)?.let { p ->
    views.setInt(R.id.coach_bg, "setColorFilter", p.bg)
    views.setTextColor(R.id.coach_label, p.accent)
    views.setTextColor(R.id.coach_title, p.fg)
    views.setTextColor(R.id.coach_today, p.secondary)
  }
  views.setTextViewText(R.id.coach_label, if (brief != null) data?.optString("briefLabel")?.takeIf { it.isNotBlank() } ?: label else label)
  views.setTextViewText(R.id.coach_title, title)
  if (line != null) { views.setTextViewText(R.id.coach_today, line); views.setViewVisibility(R.id.coach_today, View.VISIBLE) }
  else views.setViewVisibility(R.id.coach_today, View.GONE)
  val link = href.takeIf { it.startsWith("pulse://") } ?: "pulse:///"
  val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
  views.setOnClickPendingIntent(R.id.coach_root, PendingIntent.getActivity(context, 10_000 + id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
  return views
}
