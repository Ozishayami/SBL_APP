package org.nbasbl.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Build;
import android.provider.CalendarContract;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Native pieces the website asks for when it runs in the Android app (see lib/native.ts). */
@CapacitorPlugin(
    name = "SblApp",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class SblAppPlugin extends Plugin {

    /** Window event telling the web player that Pause was tapped in the notification. */
    static final String PAUSE_EVENT = "sbl:native-pause";

    private static SblAppPlugin current;
    private static boolean asked = false;

    @Override
    public void load() {
        current = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (current == this) current = null;
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
    }

    static void pauseFromNotification() {
        if (current != null) current.getBridge().triggerWindowJSEvent(PAUSE_EVENT);
    }

    /** Audio started: { title }. Keeps the app running while the phone is locked or another app is open. */
    @PluginMethod
    public void playbackStarted(PluginCall call) {
        startPlayback(call);
        // Without the permission audio still plays in the background; only the notification is hidden.
        if (Build.VERSION.SDK_INT >= 33 && !asked && getPermissionState("notifications") != PermissionState.GRANTED) {
            asked = true;
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
        } else {
            call.resolve();
        }
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        if (PlaybackService.running && getPermissionState("notifications") == PermissionState.GRANTED) startPlayback(call); // show it now
        call.resolve();
    }

    private void startPlayback(PluginCall call) {
        Intent i = new Intent(getContext(), PlaybackService.class).putExtra(PlaybackService.TITLE, call.getString("title", ""));
        try {
            ContextCompat.startForegroundService(getContext(), i);
        } catch (IllegalStateException e) {
            Logger.warn("SblApp", "Playback service not started: " + e.getMessage()); // Android 12+: started from the background
        }
    }

    @PluginMethod
    public void playbackStopped(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
        call.resolve();
    }

    /** { title, location, description, beginMs, endMs }: opens the calendar app with an all-day entry filled in. */
    @PluginMethod
    public void addToCalendar(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, call.getData().optLong("beginMs"))
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, call.getData().optLong("endMs"))
            .putExtra(CalendarContract.Events.TITLE, call.getString("title", ""))
            .putExtra(CalendarContract.Events.EVENT_LOCATION, call.getString("location", ""))
            .putExtra(CalendarContract.Events.DESCRIPTION, call.getString("description", ""));
        try {
            getActivity().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app on this phone.");
        }
    }
}
