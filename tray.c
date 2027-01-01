#include "bridge.h"
#include <dlfcn.h>
#include <stdint.h>
#include <string.h>

// AppIndicator is optional. Use its runtime ABI so the monitor also works
// on Linux installations without the Ayatana library or a tray host.
typedef struct {
    void *library;
    gpointer (*create)(const gchar *, const gchar *, int);
    void (*status)(gpointer, int);
    void (*menu)(gpointer, GtkMenu *);
    void (*title)(gpointer, const gchar *);
    void (*label)(gpointer, const gchar *, const gchar *);
} IndicatorApi;

static IndicatorApi api;
static gpointer indicator;
static GtkWidget *summary;
static gboolean active;
static int last_cpu = -1, last_mem = -1;

static gboolean load_api(void)
{
    if (api.library)
        return TRUE;
    void *library = dlopen("libayatana-appindicator3.so.1", RTLD_NOW | RTLD_LOCAL);
    if (!library)
        return FALSE;
    api.create = dlsym(library, "app_indicator_new");
    api.status = dlsym(library, "app_indicator_set_status");
    api.menu = dlsym(library, "app_indicator_set_menu");
    api.title = dlsym(library, "app_indicator_set_title");
    api.label = dlsym(library, "app_indicator_set_label");
    if (!api.create || !api.status || !api.menu || !api.title || !api.label) {
        dlclose(library);
        return FALSE;
    }
    api.library = library;
    return TRUE;
}

gboolean tray_available(void)
{
    if (!load_api() || !g_getenv("DBUS_SESSION_BUS_ADDRESS"))
        return FALSE;
    g_autoptr(GDBusConnection) bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, NULL);
    if (!bus)
        return FALSE;
    g_autoptr(GVariant) result = g_dbus_connection_call_sync(bus, "org.freedesktop.DBus",
        "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner",
        g_variant_new("(s)", "org.kde.StatusNotifierWatcher"), G_VARIANT_TYPE("(b)"),
        G_DBUS_CALL_FLAGS_NO_AUTO_START, 450, NULL, NULL);
    gboolean found = FALSE;
    if (result)
        g_variant_get(result, "(b)", &found);
    return found;
}

static void activate(GtkMenuItem *item, gpointer data)
{
    GtkWidget *window = GTK_WIDGET(data);
    const char *page = g_object_get_data(G_OBJECT(item), "hostscope-page");
    if (!strcmp(page, "quit")) {
        gtk_window_close(GTK_WINDOW(window));
        return;
    }
    gtk_window_present(GTK_WINDOW(window));
    // Values originate exclusively from the fixed menu below.
    g_autofree char *msg = g_strdup_printf("{\"kind\":\"page\",\"name\":\"%s\"}", page);
    hostscope_deliver(0, msg);
}

gboolean tray_set(GtkWidget *window, gboolean enabled)
{
    if (enabled && !tray_available())
        return FALSE;
    if (enabled && !indicator) {
        // ABI category 0 = ApplicationStatus, status 0/1 = Passive/Active.
        indicator = api.create("hostscope", "hostscope", 0);
        if (!indicator)
            return FALSE;
        api.title(indicator, "HostScope");
        GtkWidget *menu = gtk_menu_new();
        summary = gtk_menu_item_new_with_label("HostScope");
        gtk_widget_set_sensitive(summary, FALSE);
        gtk_menu_shell_append(GTK_MENU_SHELL(menu), summary);
        const char *titles[] = { "Overview", "Processes", "Storage", "Cleaner", "Quit HostScope" };
        static const char *pages[] = { "overview", "processes", "storage", "cleaner", "quit" };
        for (unsigned i = 0; i < G_N_ELEMENTS(titles); i++) {
            if (i == 0 || i == 4)
                gtk_menu_shell_append(GTK_MENU_SHELL(menu), gtk_separator_menu_item_new());
            GtkWidget *item = gtk_menu_item_new_with_label(titles[i]);
            g_object_set_data(G_OBJECT(item), "hostscope-page", (gpointer)pages[i]);
            g_signal_connect_object(item, "activate", G_CALLBACK(activate), window, 0);
            gtk_menu_shell_append(GTK_MENU_SHELL(menu), item);
        }
        gtk_widget_show_all(menu);
        api.menu(indicator, GTK_MENU(menu));
    }
    active = enabled;
    last_cpu = last_mem = -1;
    if (indicator)
        api.status(indicator, active ? 1 : 0);
    return TRUE;
}

void tray_pause(void)
{
    if (!active)
        return;
    api.label(indicator, "Paused", "Paused");
    gtk_menu_item_set_label(GTK_MENU_ITEM(summary), "Sampling paused");
    last_cpu = last_mem = -1;
}

void hostscope_tray_reading(uint64_t cpu, uint64_t memory)
{
    if (!active || (last_cpu == (int)cpu && last_mem == (int)memory))
        return;
    last_cpu = (int)cpu;
    last_mem = (int)memory;
    g_autofree char *label = g_strdup_printf("%d%%", last_cpu);
    g_autofree char *line = g_strdup_printf("CPU %d%%  ·  RAM %d%%", last_cpu, last_mem);
    api.label(indicator, label, "100%");
    gtk_menu_item_set_label(GTK_MENU_ITEM(summary), line);
}
