package io.github.sultonmusic.caviwatch;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Every 5 minutes: asks the relay whether the download helper (Python in Termux) is connected.
 * After two misses in a row (about 10 minutes) it opens Termux; Termux's login shell then starts
 * ~/cavi/run.sh if it isn't running (see ~/.profile). Alarms survive the phone's cleaner killing
 * this app, and the boot receiver starts the cycle again after a restart.
 */
public class Kick extends BroadcastReceiver {
    static final String TAG = "CaviWatch";
    static final String STATUS = "https://cavi-music-relay.sales-infarmatik-tj.workers.dev/api/helper/status";
    static final long EVERY_MS = 5 * 60_000L;
    static final long MIN_GAP_MS = 15 * 60_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult pending = goAsync();
        final Context app = context.getApplicationContext();
        schedule(app);
        new Thread(() -> {
            PowerManager.WakeLock lock = ((PowerManager) app.getSystemService(Context.POWER_SERVICE))
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "caviwatch:check");
            lock.acquire(60_000L);
            try {
                check(app);
            } finally {
                lock.release();
                pending.finish();
            }
        }).start();
    }

    static void check(Context app) {
        SharedPreferences prefs = app.getSharedPreferences("watch", Context.MODE_PRIVATE);
        Boolean online = helperOnline();
        long now = System.currentTimeMillis();
        SharedPreferences.Editor edit = prefs.edit().putLong("lastCheck", now);
        if (online == null) { // no internet: nothing to decide
            edit.putString("last", "internet yo'q").apply();
            return;
        }
        if (online) {
            edit.putInt("misses", 0).putString("last", "yordamchi ulangan").apply();
            return;
        }
        int misses = prefs.getInt("misses", 0) + 1;
        edit.putInt("misses", misses).putString("last", "yordamchi ulanmagan (" + misses + ")");
        if (misses >= 2 && now - prefs.getLong("lastStart", 0) > MIN_GAP_MS) {
            edit.putLong("lastStart", now).putInt("starts", prefs.getInt("starts", 0) + 1);
            edit.apply();
            startTermux(app);
            return;
        }
        edit.apply();
    }

    /** true / false from the relay, null when the relay can't be reached. */
    static Boolean helperOnline() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(STATUS).openConnection();
            c.setConnectTimeout(15_000);
            c.setReadTimeout(15_000);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return null;
            byte[] buf = new byte[512];
            int n;
            StringBuilder sb = new StringBuilder();
            try (InputStream in = c.getInputStream()) {
                while ((n = in.read(buf)) > 0) sb.append(new String(buf, 0, n, "UTF-8"));
            }
            return sb.toString().contains("\"online\":true");
        } catch (Exception e) {
            Log.w(TAG, "status: " + e);
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    static void startTermux(Context app) {
        try {
            Intent i = new Intent(Intent.ACTION_MAIN);
            i.setClassName("com.termux", "com.termux.app.TermuxActivity");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            app.startActivity(i);
            Log.i(TAG, "Termux opened");
        } catch (Exception e) {
            Log.w(TAG, "Termux not opened: " + e);
        }
    }

    static void schedule(Context app) {
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        Intent i = new Intent(app, Kick.class).setAction("io.github.sultonmusic.caviwatch.CHECK");
        PendingIntent pi = PendingIntent.getBroadcast(app, 1, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long at = System.currentTimeMillis() + EVERY_MS;
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }
}
