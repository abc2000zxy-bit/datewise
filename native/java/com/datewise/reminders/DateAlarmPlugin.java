package com.datewise.reminders;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "DateAlarm")
public class DateAlarmPlugin extends Plugin {
    private static final String PREFS = "datewise_alarms";
    private static final String KEY_IDS = "ids";

    @PluginMethod
    public void scheduleAll(PluginCall call) {
        try {
            cancelStored();
            JSArray alarms = call.getArray("alarms");
            Context ctx = getContext();
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            Set<String> ids = new HashSet<>();

            if (alarms != null) {
                for (int i = 0; i < alarms.length(); i++) {
                    JSONObject a = alarms.getJSONObject(i);
                    int id = a.optInt("id");
                    long at = a.optLong("at");
                    if (at <= System.currentTimeMillis()) continue;

                    Intent intent = new Intent(ctx, AlarmActivity.class);
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    intent.putExtra("title", a.optString("title"));
                    intent.putExtra("note", a.optString("note"));
                    intent.putExtra("time", a.optString("time"));
                    intent.putExtra("tone", a.optString("tone", "1"));

                    PendingIntent pi = PendingIntent.getActivity(
                            ctx, id, intent,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, pi), pi);
                    ids.add(String.valueOf(id));
                }
            }

            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putStringSet(KEY_IDS, ids).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not schedule alarms: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        cancelStored();
        call.resolve();
    }

    private void cancelStored() {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> ids = prefs.getStringSet(KEY_IDS, new HashSet<>());
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);

        for (String s : new HashSet<>(ids)) {
            try {
                int id = Integer.parseInt(s);
                Intent intent = new Intent(ctx, AlarmActivity.class);
                PendingIntent pi = PendingIntent.getActivity(
                        ctx, id, intent,
                        PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            } catch (Exception ignored) {
            }
        }
        prefs.edit().remove(KEY_IDS).apply();
    }
}
