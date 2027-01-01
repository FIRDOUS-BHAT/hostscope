#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <glib.h>
#include <gio/gio.h>
#include <limits.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

uint64_t hostscope_uid(void)
{
    return getuid();
}

uint64_t hostscope_owner(uint64_t pid)
{
    char path[64];
    struct stat st;
    snprintf(path, sizeof path, "/proc/%" G_GUINT64_FORMAT, pid);
    return stat(path, &st) == 0 ? (uint64_t)st.st_uid : UINT32_MAX;
}

static gboolean same_start(uint64_t pid, uint64_t started)
{
    g_autofree char *path = g_strdup_printf("/proc/%" G_GUINT64_FORMAT "/stat", pid);
    g_autofree char *stat = NULL;
    if (!g_file_get_contents(path, &stat, NULL, NULL))
        return FALSE;
    char *cursor = strrchr(stat, ')');
    if (!cursor || cursor[1] != ' ')
        return FALSE;
    cursor += 2;
    for (int field = 3; field < 22; ++field) {
        cursor = strchr(cursor, ' ');
        if (!cursor)
            return FALSE;
        ++cursor;
    }
    char *end = NULL;
    return started && g_ascii_strtoull(cursor, &end, 10) == started && *end == ' ';
}

int hostscope_signal_process(uint64_t pid, uint64_t started, int action)
{
    static const int signals[] = { 0, SIGTERM, SIGKILL, SIGSTOP, SIGCONT };
    if (pid <= 1 || pid > INT_MAX || getuid() == 0 || pid == (uint64_t)getpid() ||
        pid == (uint64_t)getppid() || action < 1 || action > 4)
        return -1;
    // Check identity after pinning the task. Never fall back to kill(pid).
    int fd = (int)syscall(SYS_pidfd_open, (int)pid, 0);
    if (fd < 0)
        return -1;
    int result = -1;
    if (hostscope_owner(pid) == getuid() && same_start(pid, started))
        result = (int)syscall(SYS_pidfd_send_signal, fd, signals[action], NULL, 0);
    close(fd);
    return result;
}

static gboolean owned_directory(const char *path)
{
    struct stat st;
    g_autofree char *real = realpath(path, NULL);
    return real && !strcmp(real, path) && strcmp(real, "/") &&
        lstat(path, &st) == 0 && S_ISDIR(st.st_mode) &&
        st.st_uid == getuid() && (st.st_mode & S_IWOTH) == 0;
}

int hostscope_safe_dir(const unsigned char *bytes, size_t len)
{
    if (!len || len >= PATH_MAX || memchr(bytes, 0, len))
        return 0;
    g_autofree char *path = g_strndup((const char *)bytes, len);
    return owned_directory(path) ? 1 : 0;
}

// Only the user's autostart directory is writable here. A new entry is
// linked atomically so an existing customization can never be clobbered.
int hostscope_install_entry(const unsigned char *bytes, size_t len,
                            const unsigned char *content, size_t size, int replace)
{
    if (!len || len >= PATH_MAX || memchr(bytes, 0, len) ||
        !size || size > 1048576 || memchr(content, 0, size) || getuid() == 0)
        return -1;
    g_autofree char *path = g_strndup((const char *)bytes, len);
    g_autofree char *parent = g_path_get_dirname(path);
    g_autofree char *dir = g_build_filename(g_get_user_config_dir(), "autostart", NULL);
    if (strcmp(parent, dir) || !g_str_has_suffix(path, ".desktop") ||
        !owned_directory(g_get_user_config_dir()) ||
        (mkdir(dir, 0700) != 0 && errno != EEXIST) || !owned_directory(dir))
        return -1;
    struct stat st;
    if (replace && (lstat(path, &st) != 0 || !S_ISREG(st.st_mode) || st.st_uid != getuid()))
        return -1;
    g_autofree char *temp = g_build_filename(dir, ".hostscope-XXXXXX", NULL);
    int fd = g_mkstemp_full(temp, O_WRONLY | O_CLOEXEC, 0600);
    if (fd < 0)
        return -1;
    size_t offset = 0;
    while (offset < size) {
        ssize_t n = write(fd, content + offset, size - offset);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0)
            break;
        offset += (size_t)n;
    }
    gboolean ok = offset == size && fsync(fd) == 0;
    if (close(fd) != 0)
        ok = FALSE;
    if (ok && replace && rename(temp, path) == 0)
        return 0;
    int result = ok && !replace ? link(temp, path) : -1;
    unlink(temp);
    return result;
}

// gio trash --restore on some GLib versions stringifies non-ASCII bytes
// as literal escape sequences. Use the original byte path and GFile move
// without overwrite, and confirm that the same inode reached its destination.
int hostscope_trash_item(const unsigned char *uri_bytes, size_t uri_len,
                         const unsigned char *path_bytes, size_t path_len,
                         const unsigned char *dest_bytes, size_t dest_len, int restore)
{
    if (!uri_len || !path_len || !dest_len || path_len >= PATH_MAX || dest_len >= PATH_MAX ||
        memchr(uri_bytes, 0, uri_len) || memchr(path_bytes, 0, path_len) || memchr(dest_bytes, 0, dest_len))
        return -1;
    g_autofree char *uri = g_strndup((const char *)uri_bytes, uri_len);
    g_autofree char *path = g_strndup((const char *)path_bytes, path_len);
    g_autofree char *dest = g_strndup((const char *)dest_bytes, dest_len);
    g_autofree char *parent = g_path_get_dirname(path);
    g_autofree char *trash = g_build_filename(g_get_user_data_dir(), "Trash", "files", NULL);
    g_autofree char *leaf = g_path_get_basename(path);
    if (strcmp(parent, trash) || !owned_directory(parent) || !g_str_has_prefix(uri, "trash:///") ||
        !strcmp(leaf, ".") || !strcmp(leaf, "..") || !strcmp(leaf, "/"))
        return -1;
    g_autofree char *decoded = g_uri_unescape_string(uri + strlen("trash:///"), "/");
    if (!decoded || strcmp(decoded, leaf))
        return -1;
    struct stat before, after;
    if (lstat(path, &before) || (!S_ISDIR(before.st_mode) && !S_ISREG(before.st_mode)))
        return -1;
    g_autoptr(GFile) item = g_file_new_for_uri(uri);
    g_autoptr(GFileInfo) info = g_file_query_info(item, "trash::orig-path,unix::inode,unix::device",
        G_FILE_QUERY_INFO_NOFOLLOW_SYMLINKS, NULL, NULL);
    if (!info || g_strcmp0(dest, g_file_info_get_attribute_byte_string(info, G_FILE_ATTRIBUTE_TRASH_ORIG_PATH)) ||
        g_file_info_get_attribute_uint64(info, G_FILE_ATTRIBUTE_UNIX_INODE) != before.st_ino ||
        g_file_info_get_attribute_uint32(info, G_FILE_ATTRIBUTE_UNIX_DEVICE) != before.st_dev)
        return -1;
    if (!restore) {
        if (!g_file_delete(item, NULL, NULL))
            return -1;
        return lstat(path, &after) != 0 && errno == ENOENT ? 0 : -1;
    }
    g_autofree char *target_dir = g_path_get_dirname(dest);
    g_autofree char *prefix = g_strconcat(g_get_home_dir(), "/", NULL);
    if (!g_str_has_prefix(dest, prefix) || !owned_directory(target_dir) ||
        lstat(dest, &after) == 0 || errno != ENOENT)
        return -1;
    g_autoptr(GFile) target = g_file_new_for_path(dest);
    if (!g_file_move(item, target, G_FILE_COPY_NOFOLLOW_SYMLINKS | G_FILE_COPY_NO_FALLBACK_FOR_MOVE,
                     NULL, NULL, NULL, NULL))
        return -1;
    return !lstat(dest, &after) && before.st_dev == after.st_dev && before.st_ino == after.st_ino ? 0 : -1;
}
