// The original runtime's osNative operations (modules src/ext/os_native.silk) for the embedded
// library's `host.osNative(op, args)`: facts about the computer and the process with libuv's
// semantics. Each operation writes its result as JSON into `out` and returns the length (which
// may exceed `cap`: the caller retries with a buffer that large), or a negative errno.
#define _GNU_SOURCE
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <grp.h>
#include <pwd.h>
#include <execinfo.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/types.h>
#include <sys/utsname.h>
#include <time.h>
#ifdef __linux__
#include <link.h>
#include <sched.h>
#include <linux/if_packet.h>
#endif
#ifdef __APPLE__
#include <mach/mach.h>
#include <mach-o/dyld.h>
#include <net/if_dl.h>
#include <sys/sysctl.h>
#endif

// Returned for an operation this file does not know.
#define SILKJS_OS_UNKNOWN (-1000000L)

typedef struct { char *data; size_t len, cap; } Out;

static void put(Out *o, const char *s, size_t n) {
  if (o->len + n <= o->cap) memcpy(o->data + o->len, s, n);
  o->len += n;
}
static void puts_(Out *o, const char *s) { put(o, s, strlen(s)); }
static void num(Out *o, double v) {
  char b[40];
  if (v == (double)(int64_t)v && v > -9007199254740992.0 && v < 9007199254740992.0) snprintf(b, sizeof b, "%lld", (long long)v);
  else snprintf(b, sizeof b, "%.17g", v);
  puts_(o, b);
}
static void str(Out *o, const char *s, size_t n) {
  static const char hex[] = "0123456789abcdef";
  put(o, "\"", 1);
  for (size_t i = 0; i < n; i++) {
    unsigned char c = (unsigned char)s[i];
    if (c == '"' || c == '\\') { char e[2] = {'\\', (char)c}; put(o, e, 2); }
    else if (c < 0x20) { char e[6] = {'\\', 'u', '0', '0', hex[c >> 4], hex[c & 15]}; put(o, e, 6); }
    else put(o, (const char *)&c, 1);
  }
  put(o, "\"", 1);
}
static void cstr(Out *o, const char *s) { if (s) str(o, s, strlen(s)); else puts_(o, "null"); }

// Up to cap-1 bytes of a small system file, NUL-terminated: the count, or -1.
static long slurp(const char *path, char *buffer, size_t cap) {
  int fd = open(path, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return -1;
  size_t total = 0;
  while (total < cap - 1) {
    ssize_t n = read(fd, buffer + total, cap - 1 - total);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) break;
    total += (size_t)n;
  }
  close(fd);
  buffer[total] = 0;
  return (long)total;
}

static const char *env(const char *name) { return getenv(name); }

#ifdef __linux__
// The value of `key` in /proc/meminfo, in bytes, or 0.
static uint64_t meminfo(const char *key) {
  char buffer[8192];
  if (slurp("/proc/meminfo", buffer, sizeof buffer) <= 0) return 0;
  size_t k = strlen(key);
  for (char *line = buffer; line && *line; ) {
    if (strncmp(line, key, k) == 0 && line[k] == ':') return strtoull(line + k + 1, NULL, 10) * 1024;
    line = strchr(line, '\n');
    if (line) line++;
  }
  return 0;
}
// The path of a file of this process's memory cgroup (v2, else the v1 memory controller).
static int cgroupFile(const char *v2leaf, const char *v1leaf, char *path, size_t cap) {
  char groups[4096];
  if (slurp("/proc/self/cgroup", groups, sizeof groups) <= 0) return 0;
  for (char *line = groups; line && *line; ) {
    char *end = strchr(line, '\n');
    if (end) *end = 0;
    char *colon = strchr(line, ':');
    char *second = colon ? strchr(colon + 1, ':') : NULL;
    if (second) {
      int v2 = colon == line + 1 && line[0] == '0' && second == colon + 1;
      int v1 = 0;
      for (char *c = colon + 1; c < second; ) {
        char *next = memchr(c, ',', (size_t)(second - c));
        size_t n = next ? (size_t)(next - c) : (size_t)(second - c);
        if (n == 6 && memcmp(c, "memory", 6) == 0) v1 = 1;
        c = next ? next + 1 : second;
      }
      if (v2 || v1) {
        snprintf(path, cap, "%s%s%s", v2 ? "/sys/fs/cgroup" : "/sys/fs/cgroup/memory", second + 1, v2 ? v2leaf : v1leaf);
        return 1;
      }
    }
    line = end ? end + 1 : NULL;
  }
  return 0;
}
static uint64_t cgroupNumber(const char *v2leaf, const char *v1leaf) {
  char path[4200], buffer[128];
  if (!cgroupFile(v2leaf, v1leaf, path, sizeof path)) return 0;
  if (slurp(path, buffer, sizeof buffer) <= 0) return 0;
  if (strncmp(buffer, "max", 3) == 0) return 0;
  return strtoull(buffer, NULL, 10);
}
#endif

static uint64_t totalMemory(void) {
#ifdef __linux__
  return meminfo("MemTotal");
#elif defined(__APPLE__)
  uint64_t value = 0; size_t size = sizeof value;
  return sysctlbyname("hw.memsize", &value, &size, NULL, 0) == 0 ? value : 0;
#else
  return (uint64_t)sysconf(_SC_PHYS_PAGES) * (uint64_t)sysconf(_SC_PAGESIZE);
#endif
}
static uint64_t freeMemory(void) {
#ifdef __linux__
  return meminfo("MemAvailable");
#elif defined(__APPLE__)
  vm_statistics_data_t info; mach_msg_type_number_t count = sizeof info / sizeof(integer_t);
  if (host_statistics(mach_host_self(), HOST_VM_INFO, (host_info_t)&info, &count) != KERN_SUCCESS) return 0;
  return (uint64_t)info.free_count * (uint64_t)sysconf(_SC_PAGESIZE);
#else
  return (uint64_t)sysconf(_SC_AVPHYS_PAGES) * (uint64_t)sysconf(_SC_PAGESIZE);
#endif
}
// libuv's uv_get_constrained_memory: the cgroup limit, or 0.
static uint64_t constrainedMemory(void) {
#ifdef __linux__
  uint64_t limit = cgroupNumber("/memory.max", "/memory.limit_in_bytes");
  // cgroup v1 reports "no limit" as a huge page-aligned number.
  if (limit >= (uint64_t)0x7FFFFFFFFFFFF000ull) return 0;
  return limit;
#else
  return 0;
#endif
}

static long passwdOf(Out *o, uid_t uid, int full) {
  long size = sysconf(_SC_GETPW_R_SIZE_MAX);
  if (size <= 0) size = 4096;
  for (;;) {
    char *buffer = malloc((size_t)size);
    if (!buffer) return -ENOMEM;
    struct passwd pw, *result = NULL;
    int r = getpwuid_r(uid, &pw, buffer, (size_t)size, &result);
    if (r == ERANGE) { free(buffer); size *= 2; continue; }
    if (r != 0) { free(buffer); return -r; }
    if (!result) { free(buffer); return -ENOENT; }
    if (full) {
      puts_(o, "["); num(o, pw.pw_uid); puts_(o, ","); num(o, pw.pw_gid); puts_(o, ",");
      cstr(o, pw.pw_name); puts_(o, ","); cstr(o, pw.pw_dir); puts_(o, ","); cstr(o, pw.pw_shell); puts_(o, "]");
    } else cstr(o, pw.pw_dir);
    free(buffer);
    return 0;
  }
}

static long cpus(Out *o) {
#ifdef __linux__
  static char stat[1 << 16], info[1 << 18];
  if (slurp("/proc/stat", stat, sizeof stat) <= 0) return -errno;
  long infoLength = slurp("/proc/cpuinfo", info, sizeof info);
  long ticks = sysconf(_SC_CLK_TCK);
  double multiplier = ticks > 0 ? 1000.0 / (double)ticks : 10.0;
  // Model names in /proc/cpuinfo order.
  const char *models[1024]; size_t modelLengths[1024]; int modelCount = 0;
  double mhz[1024]; int mhzCount = 0;
  if (infoLength > 0) {
    for (char *line = info; line && *line; ) {
      char *end = strchr(line, '\n');
      size_t n = end ? (size_t)(end - line) : strlen(line);
      if (n > 10 && strncmp(line, "model name", 10) == 0 && modelCount < 1024) {
        char *colon = memchr(line, ':', n);
        if (colon) { colon += 2; models[modelCount] = colon; modelLengths[modelCount++] = (size_t)(line + n - colon); }
      } else if (n > 7 && strncmp(line, "cpu MHz", 7) == 0 && mhzCount < 1024) {
        char *colon = memchr(line, ':', n);
        if (colon) mhz[mhzCount++] = strtod(colon + 1, NULL);
      }
      line = end ? end + 1 : NULL;
    }
  }
  puts_(o, "[");
  int index = 0;
  for (char *line = stat; line && *line; ) {
    char *end = strchr(line, '\n');
    if (strncmp(line, "cpu", 3) == 0 && line[3] >= '0' && line[3] <= '9') {
      unsigned cpu = (unsigned)strtoul(line + 3, NULL, 10);
      unsigned long long user = 0, nice = 0, sys = 0, idle = 0, iowait = 0, irq = 0;
      char *p = line + 3; while (*p && *p != ' ') p++;
      sscanf(p, "%llu %llu %llu %llu %llu %llu", &user, &nice, &sys, &idle, &iowait, &irq);
      char path[128], buffer[64];
      double speed = 0;
      snprintf(path, sizeof path, "/sys/devices/system/cpu/cpu%u/cpufreq/scaling_cur_freq", cpu);
      if (slurp(path, buffer, sizeof buffer) > 0) speed = (double)(strtoull(buffer, NULL, 10) / 1000);
      else if (index < mhzCount) speed = (double)(long long)mhz[index];
      if (index) puts_(o, ",");
      if (index < modelCount) str(o, models[index], modelLengths[index]);
      else if (modelCount > 0) str(o, models[0], modelLengths[0]);
      else str(o, "unknown", 7);
      puts_(o, ","); num(o, speed);
      puts_(o, ","); num(o, (double)user * multiplier);
      puts_(o, ","); num(o, (double)nice * multiplier);
      puts_(o, ","); num(o, (double)sys * multiplier);
      puts_(o, ","); num(o, (double)idle * multiplier);
      puts_(o, ","); num(o, (double)irq * multiplier);
      index++;
    }
    line = end ? end + 1 : NULL;
  }
  puts_(o, "]");
  return 0;
#elif defined(__APPLE__)
  natural_t count; processor_cpu_load_info_data_t *load; mach_msg_type_number_t size;
  if (host_processor_info(mach_host_self(), PROCESSOR_CPU_LOAD_INFO, &count, (processor_info_array_t *)&load, &size) != KERN_SUCCESS) return -EINVAL;
  char model[512] = "unknown"; size_t length = sizeof model;
  sysctlbyname("machdep.cpu.brand_string", model, &length, NULL, 0);
  uint64_t frequency = 0; length = sizeof frequency;
  if (sysctlbyname("hw.cpufrequency", &frequency, &length, NULL, 0) != 0) frequency = 0;
  long ticks = sysconf(_SC_CLK_TCK);
  double multiplier = ticks > 0 ? 1000.0 / (double)ticks : 10.0;
  puts_(o, "[");
  for (natural_t i = 0; i < count; i++) {
    if (i) puts_(o, ",");
    cstr(o, model); puts_(o, ","); num(o, (double)(frequency / 1000000));
    puts_(o, ","); num(o, load[i].cpu_ticks[CPU_STATE_USER] * multiplier);
    puts_(o, ","); num(o, load[i].cpu_ticks[CPU_STATE_NICE] * multiplier);
    puts_(o, ","); num(o, load[i].cpu_ticks[CPU_STATE_SYSTEM] * multiplier);
    puts_(o, ","); num(o, load[i].cpu_ticks[CPU_STATE_IDLE] * multiplier);
    puts_(o, ",0");
  }
  puts_(o, "]");
  vm_deallocate(mach_task_self(), (vm_address_t)load, size);
  return 0;
#else
  puts_(o, "[]");
  return 0;
#endif
}

static void macText(Out *o, const unsigned char *mac) {
  char b[18];
  snprintf(b, sizeof b, "%02x:%02x:%02x:%02x:%02x:%02x", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
  str(o, b, 17);
}

// uv_interface_addresses: each up and running interface's IPv4 and IPv6 addresses, flattened as
// [name, address, netmask, family (4 or 6), mac, internal, scopeid (-1 for IPv4)].
static long interfaces(Out *o) {
  struct ifaddrs *all;
  if (getifaddrs(&all) != 0) return -errno;
  puts_(o, "[");
  int first = 1;
  for (struct ifaddrs *a = all; a; a = a->ifa_next) {
    if (!(a->ifa_flags & IFF_UP) || !(a->ifa_flags & IFF_RUNNING) || !a->ifa_addr) continue;
    int family = a->ifa_addr->sa_family;
    if (family != AF_INET && family != AF_INET6) continue;
    unsigned char mac[6] = {0};
    for (struct ifaddrs *b = all; b; b = b->ifa_next) {
      if (!b->ifa_addr || strcmp(b->ifa_name, a->ifa_name) != 0) continue;
#ifdef __linux__
      if (b->ifa_addr->sa_family == AF_PACKET) { memcpy(mac, ((struct sockaddr_ll *)b->ifa_addr)->sll_addr, 6); break; }
#elif defined(__APPLE__)
      if (b->ifa_addr->sa_family == AF_LINK) { memcpy(mac, LLADDR((struct sockaddr_dl *)b->ifa_addr), 6); break; }
#endif
    }
    char address[INET6_ADDRSTRLEN] = "", mask[INET6_ADDRSTRLEN] = "";
    double scope = -1;
    if (family == AF_INET) {
      inet_ntop(AF_INET, &((struct sockaddr_in *)a->ifa_addr)->sin_addr, address, sizeof address);
      if (a->ifa_netmask) inet_ntop(AF_INET, &((struct sockaddr_in *)a->ifa_netmask)->sin_addr, mask, sizeof mask);
      else strcpy(mask, "0.0.0.0");
    } else {
      struct sockaddr_in6 *in6 = (struct sockaddr_in6 *)a->ifa_addr;
      inet_ntop(AF_INET6, &in6->sin6_addr, address, sizeof address);
      if (a->ifa_netmask) inet_ntop(AF_INET6, &((struct sockaddr_in6 *)a->ifa_netmask)->sin6_addr, mask, sizeof mask);
      else strcpy(mask, "::");
      scope = in6->sin6_scope_id;
    }
    if (!first) puts_(o, ",");
    first = 0;
    cstr(o, a->ifa_name); puts_(o, ","); cstr(o, address); puts_(o, ","); cstr(o, mask);
    puts_(o, family == AF_INET ? ",4," : ",6,");
    macText(o, mac);
    puts_(o, (a->ifa_flags & IFF_LOOPBACK) ? ",true," : ",false,");
    num(o, scope);
  }
  puts_(o, "]");
  freeifaddrs(all);
  return 0;
}

#ifdef __linux__
static int sharedObject(struct dl_phdr_info *info, size_t size, void *data) {
  (void)size;
  Out *o = data;
  if (!info->dlpi_name || !info->dlpi_name[0]) return 0;
  if (o->len > 1) puts_(o, ",");
  cstr(o, info->dlpi_name);
  return 0;
}
#endif

static long usage(Out *o, int thread, int full) {
  struct rusage u;
  int who = RUSAGE_SELF;
#ifdef RUSAGE_THREAD
  if (thread) who = RUSAGE_THREAD;
#else
  (void)thread;
#endif
  if (getrusage(who, &u) != 0) return -errno;
  puts_(o, "[");
  num(o, (double)u.ru_utime.tv_sec * 1e6 + (double)u.ru_utime.tv_usec); puts_(o, ",");
  num(o, (double)u.ru_stime.tv_sec * 1e6 + (double)u.ru_stime.tv_usec);
  if (full) {
#ifdef __APPLE__
    double maxrss = (double)(u.ru_maxrss / 1024);
#else
    double maxrss = (double)u.ru_maxrss;
#endif
    double counters[14] = {maxrss, (double)u.ru_ixrss, (double)u.ru_idrss, (double)u.ru_isrss, (double)u.ru_minflt,
      (double)u.ru_majflt, (double)u.ru_nswap, (double)u.ru_inblock, (double)u.ru_oublock, (double)u.ru_msgsnd,
      (double)u.ru_msgrcv, (double)u.ru_nsignals, (double)u.ru_nvcsw, (double)u.ru_nivcsw};
    for (int i = 0; i < 14; i++) { puts_(o, ","); num(o, counters[i]); }
  }
  puts_(o, "]");
  return 0;
}

static int same(const char *op, size_t n, const char *name) { return strlen(name) == n && memcmp(op, name, n) == 0; }

// `a` and `b` are the operation's numeric arguments; `text` its text argument (a user or group
// name, the text reportWrite writes, or setgroups' ids as decimal numbers separated by commas).
long silkjs_os_native(const char *op, size_t opLength, double a, double b, const char *text, size_t textLength,
                      int hasText, char *out, size_t cap) {
  Out o = {out, 0, cap};
#define IS(name) same(op, opLength, name)
  if (IS("hostname")) {
    char name[256 + 1];
    if (gethostname(name, sizeof name - 1) != 0) return -errno;
    name[256] = 0;
    cstr(&o, name);
  } else if (IS("homedir")) {
    const char *home = env("HOME");
    if (home) cstr(&o, home);
    else { long r = passwdOf(&o, geteuid(), 0); if (r) return r; }
  } else if (IS("tmpdir")) {
    const char *names[] = {"TMPDIR", "TMP", "TEMP", "TEMPDIR"};
    const char *dir = NULL;
    for (int i = 0; i < 4 && !dir; i++) dir = env(names[i]);
    if (!dir) dir = "/tmp";
    size_t n = strlen(dir);
    if (n > 1 && dir[n - 1] == '/') n--;
    str(&o, dir, n);
  } else if (IS("execPath")) {
    char path[4096];
#ifdef __APPLE__
    char raw[4096]; uint32_t size = sizeof raw;
    if (_NSGetExecutablePath(raw, &size) != 0 || !realpath(raw, path)) return -EINVAL;
#else
    ssize_t n = readlink("/proc/self/exe", path, sizeof path - 1);
    if (n < 0) return -errno;
    path[n] = 0;
#endif
    cstr(&o, path);
  } else if (IS("uptime")) {
#ifdef __linux__
    char buffer[128];
    if (slurp("/proc/uptime", buffer, sizeof buffer) > 0) num(&o, strtod(buffer, NULL));
    else {
      struct timespec now;
      if (clock_gettime(CLOCK_BOOTTIME, &now) != 0) return -errno;
      num(&o, (double)now.tv_sec);
    }
#elif defined(__APPLE__)
    struct timeval boot; size_t size = sizeof boot; int mib[2] = {CTL_KERN, KERN_BOOTTIME};
    if (sysctl(mib, 2, &boot, &size, NULL, 0) != 0) return -errno;
    num(&o, (double)(time(NULL) - boot.tv_sec));
#else
    return -ENOSYS;
#endif
  } else if (IS("totalmem")) num(&o, (double)totalMemory());
  else if (IS("freemem")) num(&o, (double)freeMemory());
  else if (IS("constrainedMemory")) num(&o, (double)constrainedMemory());
  else if (IS("availableMemory")) {
    uint64_t limit = constrainedMemory(), total = totalMemory(), available = freeMemory();
    if (limit == 0 || limit > total) num(&o, (double)available);
    else {
#ifdef __linux__
      uint64_t current = cgroupNumber("/memory.current", "/memory.usage_in_bytes");
#else
      uint64_t current = 0;
#endif
      num(&o, (double)(limit < current ? 0 : limit - current));
    }
  } else if (IS("availableParallelism")) {
    long count = 1;
#ifdef __linux__
    cpu_set_t set;
    if (sched_getaffinity(0, sizeof set, &set) == 0) count = CPU_COUNT(&set);
    else count = sysconf(_SC_NPROCESSORS_ONLN);
#else
    count = sysconf(_SC_NPROCESSORS_ONLN);
#endif
    num(&o, count > 0 ? (double)count : 1);
  } else if (IS("ppid")) num(&o, getppid());
  else if (IS("getuid")) num(&o, getuid());
  else if (IS("geteuid")) num(&o, geteuid());
  else if (IS("getgid")) num(&o, getgid());
  else if (IS("getegid")) num(&o, getegid());
  else if (IS("resolveUser") || IS("resolveGroup")) {
    if (!hasText) num(&o, a);
    else {
      char *name = strndup(text, textLength);
      if (!name) return -ENOMEM;
      double id = -1;
      if (IS("resolveGroup")) { struct group *g = getgrnam(name); if (g) id = g->gr_gid; }
      else { struct passwd *p = getpwnam(name); if (p) id = p->pw_uid; }
      free(name);
      num(&o, id);
    }
  } else if (IS("setuid") || IS("seteuid") || IS("setgid") || IS("setegid")) {
    unsigned id = (unsigned)a;
    int r = IS("setuid") ? setuid(id) : IS("seteuid") ? seteuid(id) : IS("setgid") ? setgid(id) : setegid(id);
    if (r < 0) return -errno;
    puts_(&o, "null");
  } else if (IS("umask")) {
    mode_t previous;
    if (a != a) { previous = umask(0); umask(previous); }
    else previous = umask((mode_t)(unsigned)a);
    num(&o, previous);
  } else if (IS("abort")) {
    abort();
  } else if (IS("getPriority")) {
    errno = 0;
    int value = getpriority(PRIO_PROCESS, (id_t)(int)a);
    if (value == -1 && errno) return -errno;
    num(&o, value);
  } else if (IS("setPriority")) {
    if (setpriority(PRIO_PROCESS, (id_t)(int)a, (int)b) != 0) return -errno;
    puts_(&o, "null");
  } else if (IS("initgroups")) {
    char *name = NULL;
    if (hasText) name = strndup(text, textLength);
    else {
      struct passwd *p = getpwuid((uid_t)a);
      if (!p) return -ENOENT;
      name = strdup(p->pw_name);
    }
    if (!name) return -ENOMEM;
    int r = initgroups(name, (gid_t)(unsigned)b);
    int error = errno;
    free(name);
    if (r < 0) return -error;
    puts_(&o, "null");
  } else if (IS("setgroups")) {
    gid_t ids[65536]; size_t count = 0;
    for (size_t i = 0; i < textLength && count < 65536; ) {
      ids[count++] = (gid_t)strtoul(text + i, NULL, 10);
      while (i < textLength && text[i] != ',') i++;
      i++;
    }
    if (setgroups(count, ids) < 0) return -errno;
    puts_(&o, "null");
  } else if (IS("getgroups")) {
    int count = getgroups(0, NULL);
    if (count < 0) return -errno;
    gid_t *ids = malloc(((size_t)count + 1) * sizeof(gid_t));
    if (!ids) return -ENOMEM;
    int actual = getgroups(count, ids);
    if (actual < 0) { int e = errno; free(ids); return -e; }
    gid_t effective = getegid();
    int found = 0;
    puts_(&o, "[");
    for (int i = 0; i < actual; i++) { if (i) puts_(&o, ","); if (ids[i] == effective) found = 1; num(&o, ids[i]); }
    if (!found) { if (actual) puts_(&o, ","); num(&o, effective); }
    puts_(&o, "]");
    free(ids);
  } else if (IS("reportWrite")) {
    int fd = (int)a;
    size_t offset = 0;
    while (offset < textLength) {
      ssize_t n = write(fd, text + offset, textLength - offset);
      if (n > 0) { offset += (size_t)n; continue; }
      if (n == 0) return -EIO;
      if (errno == EINTR || errno == EAGAIN) continue;
      return -errno;
    }
    puts_(&o, "null");
  } else if (IS("nativeStack")) {
    void *frames[64];
    int count = backtrace(frames, 64);
    char **symbols = backtrace_symbols(frames, count);
    if (!symbols) return -ENOMEM;
    puts_(&o, "[");
    for (int i = 0; i < count; i++) { if (i) puts_(&o, ","); cstr(&o, symbols[i]); }
    puts_(&o, "]");
    free(symbols);
  } else if (IS("userLimits")) {
#ifdef __APPLE__
    int ids[10] = {4, 2, 1, 6, 5, 8, 3, 0, 7, 5};
#else
    int ids[10] = {4, 2, 1, 8, 5, 7, 3, 0, 6, 9};
#endif
    puts_(&o, "[");
    for (int i = 0; i < 10; i++) {
      struct rlimit limit;
      if (getrlimit(ids[i], &limit) != 0) return -errno;
      if (i) puts_(&o, ",");
      if (limit.rlim_cur == RLIM_INFINITY) puts_(&o, "null"); else num(&o, (double)limit.rlim_cur);
      puts_(&o, ",");
      if (limit.rlim_max == RLIM_INFINITY) puts_(&o, "null"); else num(&o, (double)limit.rlim_max);
    }
    puts_(&o, "]");
  } else if (IS("sharedObjects")) {
    puts_(&o, "[");
#ifdef __linux__
    dl_iterate_phdr(sharedObject, &o);
#elif defined(__APPLE__)
    uint32_t count = _dyld_image_count();
    for (uint32_t i = 0; i < count; i++) {
      const char *name = _dyld_get_image_name(i);
      if (!name) continue;
      if (o.len > 1) puts_(&o, ",");
      cstr(&o, name);
    }
#endif
    puts_(&o, "]");
  } else if (IS("componentVersions")) {
    // process.versions.uv: the libuv of the Node release the runtime follows.
    puts_(&o, "[\"1.51.0\"]");
  } else if (IS("uname")) {
    struct utsname u;
    if (uname(&u) != 0) return -errno;
    puts_(&o, "["); cstr(&o, u.sysname); puts_(&o, ","); cstr(&o, u.release); puts_(&o, ",");
    cstr(&o, u.version); puts_(&o, ","); cstr(&o, u.machine); puts_(&o, "]");
  } else if (IS("loadavg")) {
    double values[3] = {0, 0, 0};
    if (getloadavg(values, 3) < 0) values[0] = values[1] = values[2] = 0;
    puts_(&o, "["); num(&o, values[0]); puts_(&o, ","); num(&o, values[1]); puts_(&o, ","); num(&o, values[2]); puts_(&o, "]");
  } else if (IS("userInfo")) {
    long r = passwdOf(&o, geteuid(), 1);
    if (r) return r;
  } else if (IS("cpuUsage")) { long r = usage(&o, 0, 0); if (r) return r; }
  else if (IS("threadCpuUsage")) { long r = usage(&o, 1, 0); if (r) return r; }
  else if (IS("resourceUsage")) { long r = usage(&o, 0, 1); if (r) return r; }
  else if (IS("threadResourceUsage")) { long r = usage(&o, 1, 1); if (r) return r; }
  else if (IS("rss")) {
#ifdef __linux__
    char buffer[256];
    if (slurp("/proc/self/statm", buffer, sizeof buffer) <= 0) return -errno;
    char *p = buffer; strtoull(p, &p, 10);
    num(&o, (double)strtoull(p, NULL, 10) * (double)sysconf(_SC_PAGESIZE));
#elif defined(__APPLE__)
    struct mach_task_basic_info info; mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
    if (task_info(mach_task_self(), MACH_TASK_BASIC_INFO, (task_info_t)&info, &count) != KERN_SUCCESS) return -EINVAL;
    num(&o, (double)info.resident_size);
#else
    return -ENOSYS;
#endif
  } else if (IS("cpus")) { long r = cpus(&o); if (r) return r; }
  else if (IS("networkInterfaces")) { long r = interfaces(&o); if (r) return r; }
  else return SILKJS_OS_UNKNOWN;
#undef IS
  return (long)o.len;
}
