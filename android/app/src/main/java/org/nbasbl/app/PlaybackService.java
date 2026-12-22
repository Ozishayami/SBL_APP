package org.nbasbl.app;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;

/**
 * Runs while audio is playing. The audio itself plays in the web page; this keeps Android from
 * freezing the app in the background and shows what is playing, with a Pause button.
 */
public class PlaybackService extends Service {

    static final String TITLE = "title";
    static boolean running = false;

    private static final String CHANNEL = "playback";
    private static final String ACTION_PAUSE = "org.nbasbl.app.PAUSE";
    private static final int ID = 1;
    private static final long MAX_WAKE_MS = 12 * 60 * 60 * 1000L; // a full conference day

    private PowerManager.WakeLock wake;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManagerCompat.from(this)
            .createNotificationChannel(
                new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW).setName(getString(R.string.playback_channel)).build()
            );
        wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sbl:playback");
        wake.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_PAUSE.equals(intent.getAction())) {
            SblAppPlugin.pauseFromNotification();
            stopSelf();
            return START_NOT_STICKY;
        }
        String title = intent == null ? "" : intent.getStringExtra(TITLE);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        ServiceCompat.startForeground(this, ID, notification(title), type);
        running = true;
        wake.acquire(MAX_WAKE_MS);
        return START_NOT_STICKY;
    }

    private Notification notification(String title) {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        Intent pause = new Intent(this, PlaybackService.class).setAction(ACTION_PAUSE);
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_audio)
            .setContentTitle(title == null || title.isEmpty() ? getString(R.string.app_name) : title)
            .setContentText(getString(R.string.playback_playing))
            .setContentIntent(PendingIntent.getActivity(this, 0, open, flags))
            .addAction(0, getString(R.string.playback_pause), PendingIntent.getService(this, 1, pause, flags))
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }

    /** Swiped away from recent apps: the page is gone, so the audio is too. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = false;
        if (wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
