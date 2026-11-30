package io.github.sultonmusic.caviwatch;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.TextView;

import java.text.DateFormat;
import java.util.Date;

/** Opening the app starts the 5-minute cycle and shows the last check. */
public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Kick.schedule(getApplicationContext());
        SharedPreferences p = getSharedPreferences("watch", Context.MODE_PRIVATE);
        long last = p.getLong("lastCheck", 0);
        long start = p.getLong("lastStart", 0);
        TextView v = new TextView(this);
        v.setPadding(48, 48, 48, 48);
        v.setTextSize(16);
        v.setText("Cavi qo'riqchi ishlayapti.\nHar 5 daqiqada yordamchini tekshiradi.\n\n"
                + "Oxirgi tekshiruv: " + (last > 0 ? DateFormat.getDateTimeInstance().format(new Date(last)) : "hali yo'q")
                + "\nHolat: " + p.getString("last", "—")
                + "\nTermux qayta ochildi: " + p.getInt("starts", 0) + " marta"
                + (start > 0 ? " (oxirgisi " + DateFormat.getDateTimeInstance().format(new Date(start)) + ")" : ""));
        setContentView(v);
    }
}
