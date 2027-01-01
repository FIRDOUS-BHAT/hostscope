#define _GNU_SOURCE
#include "bridge.h"
#include <json-glib/json-glib.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

typedef struct {
    int id;
    char *request;
    char *plan;
    gboolean applying;
} Job;

static GtkWidget *parent;
static gboolean testing, changing;
static unsigned workers;
static uint64_t interval_ms = 1000;

uint64_t hostscope_interval(void)
{
    return interval_ms;
}

static void reply(int id, const char *kind, const char *notice)
{
    g_autoptr(JsonObject) obj = json_object_new();
    json_object_set_string_member(obj, "kind", kind);
    json_object_set_string_member(obj, "notice", notice);
    g_autoptr(JsonNode) node = json_node_new(JSON_NODE_OBJECT);
    json_node_set_object(node, obj);
    g_autofree char *json = json_to_string(node, FALSE);
    hostscope_deliver(id, json);
}

static const char *string_field(JsonObject *obj, const char *key)
{
    JsonNode *node = json_object_get_member(obj, key);
    if (!node || json_node_get_value_type(node) != G_TYPE_STRING)
        return "";
    return json_node_get_string(node);
}

static void finish(Job *job)
{
    if (job->plan)
        changing = FALSE;
    g_free(job->request);
    g_free(job->plan);
    g_free(job);
}

static void launch(Job *job);

static void decision(GtkDialog *dialog, int response, gpointer data)
{
    Job *job = data;
    gtk_widget_destroy(GTK_WIDGET(dialog));
    if (response == GTK_RESPONSE_ACCEPT && parent && !testing) {
        job->applying = TRUE;
        launch(job);
    } else {
        reply(job->id, "cancelled", "No changes made.");
        finish(job);
    }
}

static gboolean smoke_cancel(gpointer data)
{
    gtk_dialog_response(GTK_DIALOG(data), GTK_RESPONSE_CANCEL);
    return G_SOURCE_REMOVE;
}

static void ask(Job *job, JsonObject *result, const char *plan)
{
    if (changing || job->applying || !parent || strlen(plan) > 131072) {
        reply(job->id, "error", "Finish the previous change and try again.");
        finish(job);
        return;
    }
    changing = TRUE;
    job->plan = g_strdup(plan);
    GtkWidget *dialog = gtk_message_dialog_new(GTK_WINDOW(parent),
        GTK_DIALOG_MODAL | GTK_DIALOG_DESTROY_WITH_PARENT, GTK_MESSAGE_WARNING,
        GTK_BUTTONS_NONE, "%s", string_field(result, "title"));
    gtk_window_set_title(GTK_WINDOW(dialog), "HostScope · Review change");
    gtk_dialog_add_button(GTK_DIALOG(dialog), "_Cancel", GTK_RESPONSE_CANCEL);
    GtkWidget *button = gtk_dialog_add_button(GTK_DIALOG(dialog),
        string_field(result, "confirm"), GTK_RESPONSE_ACCEPT);
    gtk_style_context_add_class(gtk_widget_get_style_context(button), "destructive-action");
    gtk_dialog_set_default_response(GTK_DIALOG(dialog), GTK_RESPONSE_CANCEL);
    GtkWidget *box = gtk_message_dialog_get_message_area(GTK_MESSAGE_DIALOG(dialog));
    GtkWidget *scroll = gtk_scrolled_window_new(NULL, NULL);
    GtkWidget *label = gtk_label_new(string_field(result, "detail"));
    gtk_label_set_xalign(GTK_LABEL(label), 0);
    gtk_label_set_yalign(GTK_LABEL(label), 0);
    gtk_label_set_line_wrap(GTK_LABEL(label), TRUE);
    gtk_label_set_line_wrap_mode(GTK_LABEL(label), PANGO_WRAP_WORD_CHAR);
    gtk_label_set_selectable(GTK_LABEL(label), TRUE);
    gtk_scrolled_window_set_min_content_width(GTK_SCROLLED_WINDOW(scroll), 410);
    gtk_scrolled_window_set_max_content_height(GTK_SCROLLED_WINDOW(scroll), 310);
    gtk_scrolled_window_set_propagate_natural_height(GTK_SCROLLED_WINDOW(scroll), TRUE);
    gtk_scrolled_window_set_policy(GTK_SCROLLED_WINDOW(scroll), GTK_POLICY_NEVER, GTK_POLICY_AUTOMATIC);
    gtk_container_add(GTK_CONTAINER(scroll), label);
    gtk_box_pack_start(GTK_BOX(box), scroll, TRUE, TRUE, 6);
    g_signal_connect(dialog, "response", G_CALLBACK(decision), job);
    gtk_widget_show_all(dialog);
    gtk_widget_grab_focus(gtk_dialog_get_widget_for_response(GTK_DIALOG(dialog), GTK_RESPONSE_CANCEL));
    if (testing)
        g_timeout_add_full(G_PRIORITY_DEFAULT, 150, smoke_cancel, g_object_ref(dialog), g_object_unref);
}

static void collected(GObject *source, GAsyncResult *result, gpointer data)
{
    Job *job = data;
    workers--;
    g_autofree char *output = NULL;
    g_autofree char *errors = NULL;
    GSubprocess *child = G_SUBPROCESS(source);
    if (!g_subprocess_communicate_utf8_finish(child, result, &output, &errors, NULL) ||
        !g_subprocess_get_successful(child) || !output || strlen(output) > 16777216) {
        reply(job->id, "error", "The worker could not complete the request. Refresh and check the result.");
        finish(job);
        return;
    }
    g_strchomp(output);
    g_autoptr(JsonNode) root = json_from_string(output, NULL);
    if (!root || !JSON_NODE_HOLDS_OBJECT(root)) {
        reply(job->id, "error", "Unexpected response from the worker.");
        finish(job);
        return;
    }
    JsonObject *obj = json_node_get_object(root);
    if (!strcmp(string_field(obj, "kind"), "review")) {
        ask(job, obj, output);
        return;
    }
    hostscope_deliver(job->id, output);
    finish(job);
}

static void launch(Job *job)
{
    g_autofree char *self = g_file_read_link("/proc/self/exe", NULL);
    g_autoptr(GSubprocessLauncher) launcher = g_subprocess_launcher_new(
        G_SUBPROCESS_FLAGS_STDIN_PIPE | G_SUBPROCESS_FLAGS_STDOUT_PIPE | G_SUBPROCESS_FLAGS_STDERR_PIPE);
    g_subprocess_launcher_setenv(launcher, "LC_ALL", "C.UTF-8", TRUE);
    g_subprocess_launcher_setenv(launcher, "SYSTEMD_COLORS", "0", TRUE);
    g_subprocess_launcher_set_cwd(launcher, "/");
    g_autoptr(GSubprocess) child = self ? g_subprocess_launcher_spawn(launcher, NULL, self, "--worker", NULL) : NULL;
    if (!child) {
        reply(job->id, "error", "Could not start HostScope's worker. Try restarting the app.");
        finish(job);
        return;
    }
    g_autofree char *input = job->applying ? g_strconcat(job->request, "\n", job->plan, NULL) : g_strdup(job->request);
    workers++;
    g_subprocess_communicate_utf8_async(child, input, NULL, collected, job);
}

static void settings(int id, const char *value)
{
    g_autofree char *dir = g_build_filename(g_get_user_config_dir(), "hostscope", NULL);
    g_autofree char *path = g_build_filename(dir, "settings.json", NULL);
    if (!*value) {
        g_autofree char *saved = NULL;
        gsize size = 0;
        gboolean ok = !testing && g_file_get_contents(path, &saved, &size, NULL) &&
            size < 2048 && g_utf8_validate(saved, size, NULL);
        reply(id, "settings", ok ? saved : "{}");
        return;
    }
    g_autoptr(JsonNode) obj = json_from_string(value, NULL);
    if (testing || strlen(value) >= 2048 || !obj || !JSON_NODE_HOLDS_OBJECT(obj) ||
        g_mkdir_with_parents(dir, 0700) ||
        !g_file_set_contents_full(path, value, -1, G_FILE_SET_CONTENTS_CONSISTENT, 0600, NULL)) {
        reply(id, "error", "Settings could not be saved. They apply to this session only.");
        return;
    }
    reply(id, "done", "Preferences saved.");
}

typedef struct {
    int id;
    char *contents;
} Export;

static gboolean write_report(const char *path, const char *contents)
{
    return path && contents && *contents && g_file_set_contents_full(path, contents, -1,
        G_FILE_SET_CONTENTS_CONSISTENT, 0600, NULL);
}

static void chosen(GtkNativeDialog *dialog, int response, gpointer data)
{
    Export *file = data;
    if (response == GTK_RESPONSE_ACCEPT) {
        g_autofree char *path = gtk_file_chooser_get_filename(GTK_FILE_CHOOSER(dialog));
        if (write_report(path, file->contents))
            reply(file->id, "done", "Report saved.");
        else
            reply(file->id, "error", "Could not save this file. Choose a writable local folder.");
    } else {
        reply(file->id, "cancelled", "Export cancelled.");
    }
    g_free(file->contents);
    g_free(file);
    g_object_unref(dialog);
}

static void save_report(int id, const char *format, const char *contents)
{
    if (testing || !*contents || (strcmp(format, "json") && strcmp(format, "csv"))) {
        reply(id, "error", "Choose JSON or CSV for your report.");
        return;
    }
    GtkFileChooserNative *dialog = gtk_file_chooser_native_new("Save HostScope report",
        GTK_WINDOW(parent), GTK_FILE_CHOOSER_ACTION_SAVE, "_Save", "_Cancel");
    gtk_file_chooser_set_do_overwrite_confirmation(GTK_FILE_CHOOSER(dialog), TRUE);
    gtk_file_chooser_set_local_only(GTK_FILE_CHOOSER(dialog), TRUE);
    g_autoptr(GDateTime) now = g_date_time_new_now_local();
    g_autofree char *date = g_date_time_format(now, "%Y-%m-%d-%H%M%S");
    g_autofree char *name = g_strdup_printf("hostscope-%s.%s", date, format);
    gtk_file_chooser_set_current_name(GTK_FILE_CHOOSER(dialog), name);
    Export *file = g_new0(Export, 1);
    file->id = id;
    file->contents = g_strdup(contents);
    g_signal_connect(dialog, "response", G_CALLBACK(chosen), file);
    gtk_native_dialog_show(GTK_NATIVE_DIALOG(dialog));
}

static void open_folder(int id, const char *path)
{
    g_autofree char *home = realpath(g_get_home_dir(), NULL);
    g_autofree char *real = realpath(path, NULL);
    if (testing || !home || !real || strcmp(real, path) ||
        !g_file_test(real, G_FILE_TEST_IS_DIR) || !strcmp(home, "/") ||
        (strcmp(real, home) && (!g_str_has_prefix(real, home) || real[strlen(home)] != '/'))) {
        reply(id, "error", "Only local folders inside your home can be opened.");
        return;
    }
    g_autofree char *uri = g_filename_to_uri(real, NULL, NULL);
    char *args[] = { "/usr/bin/gio", "open", uri, NULL };
    if (!uri || !g_spawn_async("/", args, NULL, G_SPAWN_DEFAULT, NULL, NULL, NULL, NULL))
        reply(id, "error", "Could not launch your file manager.");
    else
        reply(id, "done", "Sent folder to the file manager.");
}

static void open_tool(int id, const char *name)
{
    const char *tools[] = { "/usr/bin/repoman", "/usr/bin/software-properties-gtk", NULL };
    const char *program = NULL;
    if (!strcmp(name, "sources")) {
        for (unsigned i = 0; tools[i]; ++i) {
            if (!access(tools[i], X_OK)) {
                program = tools[i];
                break;
            }
        }
    } else if (!strcmp(name, "trash")) {
        program = "/usr/bin/gio";
    }
    char *args[] = { (char *)program, NULL, NULL, NULL };
    if (!strcmp(name, "trash")) {
        args[1] = "open";
        args[2] = "trash:///";
    }
    if (!testing && program && g_spawn_async("/", args, NULL, G_SPAWN_DEFAULT, NULL, NULL, NULL, NULL))
        reply(id, "done", "Opened the desktop tool. Refresh this view when you finish.");
    else
        reply(id, "error", "The desktop tool is unavailable on this system.");
}

static void message(WebKitUserContentManager *manager, WebKitJavascriptResult *result, gpointer data)
{
    (void)manager;
    (void)data;
    JSCValue *value = webkit_javascript_result_get_js_value(result);
    if (!parent || !jsc_value_is_string(value))
        return;
    g_autofree char *text = jsc_value_to_string(value);
    if (!text || strlen(text) > 8388608 || strpbrk(text, "\r\n"))
        return;
    g_autoptr(JsonNode) root = json_from_string(text, NULL);
    if (!root || !JSON_NODE_HOLDS_OBJECT(root))
        return;
    JsonObject *obj = json_node_get_object(root);
    gint64 number = json_object_get_int_member_with_default(obj, "id", 0);
    if (number < 1 || number > G_MAXINT)
        return;
    int id = (int)number;
    const char *op = string_field(obj, "op");
    const char *target = string_field(obj, "target");
    if (!strcmp(op, "interval")) {
        if (!strcmp(target, "0") || !strcmp(target, "1") || !strcmp(target, "2") || !strcmp(target, "5"))
            interval_ms = 1000 * (uint64_t)(target[0] - '0');
        if (!interval_ms)
            tray_pause();
        reply(id, "done", "");
    } else if (!strcmp(op, "tray")) {
        if (!strcmp(target, "probe"))
            reply(id, "tray", tray_available() ? "available" : "unsupported");
        else if (!testing && (!strcmp(target, "on") || !strcmp(target, "off")) &&
                 tray_set(parent, !strcmp(target, "on"))) {
            if (!interval_ms)
                tray_pause();
            reply(id, "done", "");
        } else
            reply(id, "error", "System tray unavailable. Check your desktop tray and the Ayatana AppIndicator library.");
    } else if (!strcmp(op, "settings")) {
        settings(id, target);
    } else if (!strcmp(op, "export")) {
        save_report(id, target, string_field(obj, "contents"));
    } else if (!strcmp(op, "open-folder")) {
        open_folder(id, target);
    } else if (!strcmp(op, "open")) {
        open_tool(id, target);
    } else if (workers >= 8 || strlen(text) > 32768) {
        reply(id, "error", "Too many requests or items. Try again with a smaller selection.");
    } else {
        // Re-serialize a single JSON object. Web content cannot append an
        // approval line, even through escaped control characters.
        json_object_remove_member(obj, "id");
        Job *job = g_new0(Job, 1);
        job->id = id;
        job->request = json_to_string(root, FALSE);
        launch(job);
    }
}

void bridge_init(GtkWidget *window, WebKitUserContentManager *manager, gboolean smoke)
{
    testing = smoke;
    parent = window;
    g_object_add_weak_pointer(G_OBJECT(window), (gpointer *)&parent);
    g_signal_connect(manager, "script-message-received::station", G_CALLBACK(message), NULL);
    webkit_user_content_manager_register_script_message_handler(manager, "station");
}
