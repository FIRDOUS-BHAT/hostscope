// Exercise the actual settings path and report writer without a display.
#include "../bridge.c"
#include <glib/gstdio.h>

static JsonNode *last;

void hostscope_deliver(int id, const char *json)
{
    g_assert_cmpint(id, ==, 12);
    g_clear_pointer(&last, json_node_free);
    last = json_from_string(json, NULL);
    g_assert_nonnull(last);
}

static const char *response(const char *name)
{
    return string_field(json_node_get_object(last), name);
}

static void check_data(const char *path, const char *expected)
{
    struct stat file;
    g_assert_cmpint(lstat(path, &file), ==, 0);
    g_assert_cmpint(file.st_mode & 0777, ==, 0600);
    g_autofree char *text = NULL;
    g_assert_true(g_file_get_contents(path, &text, NULL, NULL));
    g_assert_cmpstr(text, ==, expected);
}

int main(void)
{
    g_autofree char *dir = g_dir_make_tmp("hostscope-bridge-XXXXXX", NULL);
    g_assert_nonnull(dir);
    g_assert_true(g_setenv("XDG_CONFIG_HOME", dir, TRUE));
    g_assert_cmpstr(g_get_user_config_dir(), ==, dir);
    g_autofree char *settings_dir = g_build_filename(dir, "hostscope", NULL);
    g_autofree char *path = g_build_filename(settings_dir, "settings.json", NULL);
    g_autofree char *export = g_build_filename(dir, "report.csv", NULL);
    settings(12, "");
    g_assert_cmpstr(response("notice"), ==, "{}");
    const char *value = "{\"interval\":2,\"range\":300,\"theme\":\"light\"}";
    settings(12, value);
    g_assert_cmpstr(response("kind"), ==, "done");
    check_data(path, value);
    settings(12, "");
    g_assert_cmpstr(response("notice"), ==, value);
    settings(12, "invalid");
    g_assert_cmpstr(response("kind"), ==, "error");
    check_data(path, value);
    testing = TRUE;
    settings(12, "{\"theme\":\"dark\"}");
    g_assert_cmpstr(response("kind"), ==, "error");
    check_data(path, value);
    save_report(12, "csv", "blocked");
    g_assert_cmpstr(response("kind"), ==, "error");
    const char *report = "timestamp,cpu_percent\r\n2027-01-01T00:00:00Z,23\r\n";
    g_assert_true(write_report(export, report));
    check_data(export, report);
    g_assert_false(write_report(NULL, "value"));
    g_assert_false(write_report(export, ""));
    check_data(export, report);
    g_clear_pointer(&last, json_node_free);
    g_assert_cmpint(g_remove(path), ==, 0);
    g_assert_cmpint(g_remove(export), ==, 0);
    g_assert_cmpint(g_rmdir(settings_dir), ==, 0);
    g_assert_cmpint(g_rmdir(dir), ==, 0);
    g_print("Native settings, smoke restrictions, report contents and private permissions verified.\n");
    return 0;
}
