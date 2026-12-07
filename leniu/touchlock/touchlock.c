// 乐牛：占用期间独占设备的实体触摸屏（EVIOCGRAB），现场手指点屏幕系统收不到。
// AI（adb shell input）和网页远程操作走系统输入接口注入，不经过触摸屏硬件，不受影响。
// 程序退出（被杀、adb 断开、设备重启）时内核自动释放独占，触摸恢复，不会把设备锁死。
// 用法：leniu-touchlock            自动找带多点触控坐标的输入设备，全部独占，直到被杀
//       leniu-touchlock --check    只列出会被独占的设备，不独占
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

#define MAX_DEV 16
#define BITS_PER_LONG (sizeof(long) * 8)
#define NLONGS(x) (((x) + BITS_PER_LONG - 1) / BITS_PER_LONG)

static volatile sig_atomic_t stop = 0;
static void on_signal(int sig) { (void)sig; stop = 1; }

static int test_bit(int bit, const unsigned long *array) {
    return (array[bit / BITS_PER_LONG] >> (bit % BITS_PER_LONG)) & 1;
}

static int is_touchscreen(int fd) {
    unsigned long abs_bits[NLONGS(ABS_CNT)];
    memset(abs_bits, 0, sizeof(abs_bits));
    if (ioctl(fd, EVIOCGBIT(EV_ABS, sizeof(abs_bits)), abs_bits) < 0) return 0;
    return test_bit(ABS_MT_POSITION_X, abs_bits) && test_bit(ABS_MT_POSITION_Y, abs_bits);
}

int main(int argc, char **argv) {
    int check = argc > 1 && strcmp(argv[1], "--check") == 0;
    struct pollfd fds[MAX_DEV];
    int n = 0;
    DIR *dir = opendir("/dev/input");
    if (!dir) { perror("opendir /dev/input"); return 2; }
    struct dirent *e;
    while ((e = readdir(dir)) && n < MAX_DEV) {
        if (strncmp(e->d_name, "event", 5) != 0) continue;
        char path[64];
        snprintf(path, sizeof(path), "/dev/input/%s", e->d_name);
        int fd = open(path, O_RDONLY | O_CLOEXEC);
        if (fd < 0) continue;
        if (!is_touchscreen(fd)) { close(fd); continue; }
        char name[128] = "?";
        ioctl(fd, EVIOCGNAME(sizeof(name)), name);
        if (check) { printf("touchscreen %s %s\n", path, name); close(fd); continue; }
        if (ioctl(fd, EVIOCGRAB, (void *)1) < 0) {
            printf("grab failed %s %s: %s\n", path, name, strerror(errno));
            close(fd);
            continue;
        }
        printf("locked %s %s\n", path, name);
        fds[n].fd = fd;
        fds[n].events = POLLIN;
        n++;
    }
    closedir(dir);
    fflush(stdout);
    if (check) return 0;
    if (n == 0) { printf("no touchscreen locked\n"); return 1; }

    signal(SIGTERM, on_signal);
    signal(SIGINT, on_signal);
    signal(SIGHUP, on_signal);
    signal(SIGPIPE, on_signal);
    struct input_event ev[64];
    long blocked = 0;
    while (!stop) {
        int r = poll(fds, n, 1000);
        if (r < 0) { if (errno == EINTR) continue; break; }
        for (int i = 0; i < n; i++) {
            if (!(fds[i].revents & POLLIN)) continue;
            ssize_t len = read(fds[i].fd, ev, sizeof(ev));
            if (len <= 0) continue;
            for (size_t k = 0; k < (size_t)len / sizeof(ev[0]); k++) {
                if (ev[k].type == EV_KEY && ev[k].code == BTN_TOUCH && ev[k].value == 1) {
                    blocked++;
                    printf("blocked touch %ld\n", blocked);
                    fflush(stdout);
                }
            }
        }
        // 每秒往 stdout 写一个心跳；平台的 adb 连接断了，写入失败就退出，交还触摸屏
        if (r == 0 && write(STDOUT_FILENO, ".", 1) < 0) break;
    }
    for (int i = 0; i < n; i++) {
        ioctl(fds[i].fd, EVIOCGRAB, (void *)0);
        close(fds[i].fd);
    }
    printf("unlocked\n");
    return 0;
}
