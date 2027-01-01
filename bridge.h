#pragma once
#include <gtk/gtk.h>
#include <webkit2/webkit2.h>

void bridge_init(GtkWidget *window, WebKitUserContentManager *manager, gboolean smoke);
void hostscope_deliver(int id, const char *json);
gboolean tray_available(void);
gboolean tray_set(GtkWidget *window, gboolean enabled);
void tray_pause(void);
