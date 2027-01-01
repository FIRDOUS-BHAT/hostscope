#define _POSIX_C_SOURCE 200809L
#include <gtk/gtk.h>
#include <stdint.h>
#include <sys/statvfs.h>
#include <time.h>
#include <unistd.h>
#include <webkit2/webkit2.h>
#include "bridge.h"
#include "ui.inc"

static GtkWidget *window;
static WebKitWebView *view;
static int ready;
static int start_mode;
static int smoke_result;
static int smoke_captured;
static gint64 first_capture;
static int failed;

static void closed(GtkWidget *widget, gpointer data)
{
    (void)widget;
    (void)data;
    window = NULL;
    view = NULL;
}

static void loaded(WebKitWebView *browser, WebKitLoadEvent event, gpointer data)
{
    (void)browser;
    (void)data;
    if (event == WEBKIT_LOAD_FINISHED) {
        ready = 1;
        if (start_mode == 2)
            hostscope_deliver(0, "{\"kind\":\"page\",\"name\":\"processes\"}");
        if (start_mode == 3)
            hostscope_deliver(0, "{\"kind\":\"page\",\"name\":\"cleaner\"}");
        if (start_mode == 4)
            hostscope_deliver(0, "{\"kind\":\"page\",\"name\":\"storage\"}");
        start_mode = 0;
    }
}

static void terminated(WebKitWebView *browser, WebKitWebProcessTerminationReason reason, gpointer data)
{
    (void)browser;
    (void)reason;
    (void)data;
    failed = 1;
}

static gboolean navigation(WebKitWebView *browser, WebKitPolicyDecision *decision,
                           WebKitPolicyDecisionType type, gpointer data)
{
    (void)browser;
    (void)data;
    if (type == WEBKIT_POLICY_DECISION_TYPE_NEW_WINDOW_ACTION) {
        webkit_policy_decision_ignore(decision);
        return TRUE;
    }
    if (type == WEBKIT_POLICY_DECISION_TYPE_NAVIGATION_ACTION) {
        WebKitNavigationAction *action = webkit_navigation_policy_decision_get_navigation_action(
            WEBKIT_NAVIGATION_POLICY_DECISION(decision));
        const char *uri = webkit_uri_request_get_uri(webkit_navigation_action_get_request(action));
        if (g_strcmp0(uri, "about:blank") != 0) {
            webkit_policy_decision_ignore(decision);
            return TRUE;
        }
    }
    return FALSE;
}

int hostscope_open(int mode)
{
    start_mode = mode;
    g_set_prgname("hostscope");
    g_set_application_name("HostScope");
    if (!gtk_init_check(NULL, NULL))
        return 0;
    g_object_set(gtk_settings_get_default(), "gtk-application-prefer-dark-theme", TRUE, NULL);
    window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
    gtk_window_set_title(GTK_WINDOW(window), "HostScope");
    gtk_window_set_icon_name(GTK_WINDOW(window), "hostscope");
    gtk_window_set_default_size(GTK_WINDOW(window), 1240, 820);
    gtk_widget_set_size_request(window, 650, 470);
    g_signal_connect(window, "destroy", G_CALLBACK(closed), NULL);
    WebKitWebContext *context = webkit_web_context_new_ephemeral();
    view = WEBKIT_WEB_VIEW(webkit_web_view_new_with_context(context));
    g_object_unref(context);
    GdkRGBA background;
    gdk_rgba_parse(&background, "#0e131c");
    webkit_web_view_set_background_color(view, &background);
    WebKitUserContentManager *manager = webkit_web_view_get_user_content_manager(view);
    bridge_init(window, manager, mode == 1);
    g_signal_connect(view, "load-changed", G_CALLBACK(loaded), NULL);
    g_signal_connect(view, "web-process-terminated", G_CALLBACK(terminated), NULL);
    g_signal_connect(view, "decide-policy", G_CALLBACK(navigation), NULL);
    gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));
    gtk_widget_show_all(window);
    webkit_web_view_load_html(view, ui, NULL);
    return 1;
}

int hostscope_pump(void)
{
    for (int i = 0; i < 30 && g_main_context_pending(NULL); i++)
        g_main_context_iteration(NULL, FALSE);
    if (failed)
        return -1;
    return window ? (ready ? 2 : 1) : 0;
}

void hostscope_publish(const unsigned char *data, size_t len)
{
    g_autofree char *payload = g_strndup((const char *)data, len);
    hostscope_deliver(0, payload);
}

void hostscope_deliver(int id, const char *payload)
{
    if (!view || (id == 0 && !ready))
        return;
    GVariantDict dict;
    g_variant_dict_init(&dict, NULL);
    g_variant_dict_insert(&dict, "payload", "s", payload);
    g_variant_dict_insert(&dict, "requestId", "i", id);
    GVariant *args = g_variant_ref_sink(g_variant_dict_end(&dict));
    webkit_web_view_call_async_javascript_function(
        view, "window.stationReceive(JSON.parse(payload), requestId);", -1, args, NULL, NULL,
        NULL, NULL, NULL);
    g_variant_unref(args);
}

static void smoke_finished(GObject *web_view, GAsyncResult *result, gpointer data)
{
    (void)data;
    GError *error = NULL;
    JSCValue *value = webkit_web_view_call_async_javascript_function_finish(WEBKIT_WEB_VIEW(web_view), result, &error);
    if (error) {
        g_printerr("HostScope UI smoke test: %s\n", error->message);
        g_error_free(error);
    }
    if (value && jsc_value_is_string(value)) {
        g_autofree char *report = jsc_value_to_string(value);
        g_print("HostScope verification: %s\n", report);
        smoke_result = 1;
    } else {
        smoke_result = -1;
    }
    g_clear_object(&value);
}

static void smoke_capture_finished(GObject *web_view, GAsyncResult *result, gpointer data)
{
    GError *error = NULL;
    cairo_surface_t *image = webkit_web_view_get_snapshot_finish(WEBKIT_WEB_VIEW(web_view), result, &error);
    if (image && cairo_surface_write_to_png(image, data) == CAIRO_STATUS_SUCCESS)
        smoke_captured = 2;
    else {
        g_printerr("HostScope review capture failed: %s\n", error ? error->message : "could not write PNG");
        smoke_result = -1;
    }
    if (image)
        cairo_surface_destroy(image);
    g_clear_error(&error);
    g_free(data);
}

int hostscope_smoke(void)
{
    if (!smoke_result && view) {
        const char *capture = g_getenv("HOSTSCOPE_SMOKE_SCREENSHOT");
        if (capture && *capture && !smoke_captured) {
            if (!first_capture)
                first_capture = g_get_monotonic_time();
            if (g_get_monotonic_time() - first_capture < 12000000)
                return 2;
            smoke_captured = 1;
            webkit_web_view_get_snapshot(view, WEBKIT_SNAPSHOT_REGION_VISIBLE,
                WEBKIT_SNAPSHOT_OPTIONS_NONE, NULL, smoke_capture_finished, g_strdup(capture));
            return 2;
        }
        if (smoke_captured == 1)
            return 2;
        smoke_result = 2;
        const char *script =
            "if (typeof window.runSmoke !== 'function') throw new Error('Controller did not load');"
            "return await window.runSmoke();";
        webkit_web_view_call_async_javascript_function(
            view, script, -1, NULL, NULL, NULL, NULL, smoke_finished, NULL);
    }
    return smoke_result;
}

uint64_t hostscope_now(void)
{
    struct timespec value;
    return clock_gettime(CLOCK_MONOTONIC, &value) ? 0 :
        (uint64_t)value.tv_sec * 1000 + (uint64_t)value.tv_nsec / 1000000;
}
uint64_t hostscope_ticks(void)
{
    long value = sysconf(_SC_CLK_TCK);
    return value > 0 ? (uint64_t)value : 100;
}
uint64_t hostscope_page_kib(void)
{
    long value = sysconf(_SC_PAGESIZE);
    return value > 0 ? (uint64_t)value / 1024 : 4;
}
uint64_t hostscope_disk_kib(int used)
{
    struct statvfs stats;
    if (statvfs("/", &stats))
        return 0;
    if (used == 2)
        return stats.f_bavail * (uint64_t)stats.f_frsize / 1024;
    return (used ? stats.f_blocks - stats.f_bfree : stats.f_blocks) * (uint64_t)stats.f_frsize / 1024;
}
