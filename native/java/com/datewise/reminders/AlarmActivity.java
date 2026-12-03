package com.datewise.reminders;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class AlarmActivity extends Activity {
    private static final long AUTO_STOP_MS = 3 * 60 * 1000L;
    private MediaPlayer player;
    private Vibrator vibrator;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoStop = new Runnable() {
        @Override
        public void run() {
            stopAlarm();
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }

        String title = nonNull(getIntent().getStringExtra("title"));
        String note = nonNull(getIntent().getStringExtra("note"));
        String time = nonNull(getIntent().getStringExtra("time"));
        String tone = nonNull(getIntent().getStringExtra("tone"));

        setContentView(buildLayout(title, note, time));
        startAlarm(tone);
    }

    private LinearLayout buildLayout(String title, String note, String time) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0d1020"));
        int pad = dp(28);
        root.setPadding(pad, pad, pad, pad);

        root.addView(label("ALARM", 14, "#a5a7ff"));
        root.addView(label(title, 32, "#ffffff"));
        root.addView(label(time, 22, "#f3c17b"));
        if (!note.isEmpty()) {
            root.addView(label(note, 16, "#b4bad1"));
        }

        Button dismiss = button("Dismiss", "#6d68e8");
        dismiss.setOnClickListener(v -> {
            stopAlarm();
            finish();
        });
        root.addView(dismiss);

        return root;
    }

    private void startAlarm(String tone) {
        try {
            int resId = getResources().getIdentifier("alarm_tone_" + tone, "raw", getPackageName());
            if (resId == 0) {
                resId = getResources().getIdentifier("alarm_tone_1", "raw", getPackageName());
            }
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            player.setDataSource(this, Uri.parse("android.resource://" + getPackageName() + "/" + resId));
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception e) {
            player = null;
        }

        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator != null) {
            long[] pattern = {0, 800, 400};
            if (Build.VERSION.SDK_INT >= 26) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            } else {
                vibrator.vibrate(pattern, 0);
            }
        }

        handler.postDelayed(autoStop, AUTO_STOP_MS);
    }

    private void stopAlarm() {
        handler.removeCallbacks(autoStop);
        if (player != null) {
            try {
                player.stop();
            } catch (Exception ignored) {
            }
            player.release();
            player = null;
        }
        if (vibrator != null) {
            vibrator.cancel();
        }
    }

    private TextView label(String text, int sp, String color) {
        TextView v = new TextView(this);
        v.setText(text);
        v.setTextSize(sp);
        v.setTextColor(Color.parseColor(color));
        v.setGravity(Gravity.CENTER);
        v.setPadding(0, dp(8), 0, dp(8));
        return v;
    }

    private Button button(String text, String color) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor(color));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(20);
        b.setLayoutParams(lp);
        return b;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private String nonNull(String s) {
        return s == null ? "" : s;
    }

    @Override
    protected void onDestroy() {
        stopAlarm();
        super.onDestroy();
    }
}
