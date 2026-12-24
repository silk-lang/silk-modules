// The shared object supplies C symbols for the dynamic linker. JavaScript
// handles and the implementation of the Node-API operations live in Silk.
#define _GNU_SOURCE
#define NAPI_VERSION 10
#include "node_api.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef USE_LIBUV
#include <uv.h>
#endif

typedef int32_t (*dispatch_fn)(napi_env, uint32_t, uintptr_t *);
struct napi_env__ {
    void *state;
    dispatch_fn dispatch;
    napi_addon_register_func initialize;
    char *filename;
    napi_value pending;
    void *lib;
    napi_extended_error_info error;
    pthread_t owner;
    napi_threadsafe_function functions;
    napi_async_work work;
    napi_async_context contexts;
    napi_env linked;
    struct cleanup *hooks,*retired;
#ifdef USE_LIBUV
    uv_loop_t loop;
#endif
};
static uintptr_t bits(double x) { uint64_t raw; memcpy(&raw,&x,8); return raw; }
static napi_status silk_dispatch(napi_env env, uint32_t op, uintptr_t *args) {
    if (!env || !pthread_equal(pthread_self(),env->owner)) return napi_invalid_arg;
    if (!env->state) return napi_closing;
    napi_status s = env->dispatch(env,op,args);
    env->error.error_code = s;
    env->error.error_message = s ? "Node-API operation failed" : NULL;
    return s;
}
#include "entry.inc"

napi_status napi_get_last_error_info(node_api_basic_env env,const napi_extended_error_info **out) {
    if (!env || !out) return napi_invalid_arg;
    *out=&env->error;
    return napi_ok;
}
napi_status napi_get_node_version(node_api_basic_env env,const napi_node_version **out) {
    static const napi_node_version version={24,22,2,"SilkJS"};
    if (!env || !out) return napi_invalid_arg;
    *out=&version;
    return napi_ok;
}

// dlopen only invokes a legacy constructor once, even when JS explicitly
// drops require.cache. Reuse its registration while the library stays open.
static pthread_mutex_t registry_mutex=PTHREAD_MUTEX_INITIALIZER;
static napi_env registry;
static _Thread_local napi_module *registration;
static _Thread_local int legacy_v8;
void napi_module_register(napi_module *m) { registration=m; }
void node_module_register(void *m) { (void)m; legacy_v8=1; }
// Optional extension of the bridge, independent of the existing API table.
// No allocation, locks, interpreter callbacks or JS pointers at abort time.
typedef void (*fatal_fn)(const char*,size_t,const char*,size_t,const char*,size_t);
static _Thread_local struct {
    fatal_fn write;
    size_t thread;
    char path[4096];
} fatal_target;
void silk_napi_fatal_target(void *fn,const char *path,size_t length,size_t thread) {
    fatal_target.write=NULL;
    if (!path || !length || length>=sizeof(fatal_target.path)) return;
    memcpy(fatal_target.path,path,length);
    fatal_target.path[length]='\0';
    fatal_target.thread=thread;
    fatal_target.write=(fatal_fn)fn;
}
void napi_fatal_error(const char *location, size_t n, const char *message, size_t len) {
    if (fatal_target.write) {
        fatal_fn report=fatal_target.write;
        fatal_target.write=NULL;
        report(fatal_target.path,fatal_target.thread,location,n,message,len);
    }
    if (location) fprintf(stderr,"%.*s: ",(int)n,location);
    if (message) fprintf(stderr,"%.*s\n",(int)len,message);
    abort();
}
static napi_env load(const char *path, const char *filename, dispatch_fn dispatch, const char **error) {
    registration=NULL; legacy_v8=0;
    void *lib=dlopen(path,RTLD_NOW|RTLD_LOCAL);
    if (!lib) { *error=dlerror(); return NULL; }
    napi_addon_register_func init=(napi_addon_register_func)dlsym(lib,"napi_register_module_v1");
    int32_t (*version)(void)=(int32_t (*)(void))dlsym(lib,"node_api_module_get_api_version_v1");
    if (!init && registration && registration->nm_version==NAPI_MODULE_VERSION) init=registration->nm_register_func;
    if (!init) {
        pthread_mutex_lock(&registry_mutex);
        for (napi_env it=registry;it;it=it->linked) if (it->lib==lib) { init=it->initialize; break; }
        pthread_mutex_unlock(&registry_mutex);
    }
    int32_t requested=version?version():8;
    if (!init || legacy_v8 || (requested>10 && requested!=INT32_MAX)) {
        *error=legacy_v8?"V8 ABI addons are unsupported":!init?"Module did not self-register":"Unsupported Node-API version";
        dlclose(lib); return NULL;
    }
    napi_env env=calloc(1,sizeof(*env));
    if (env && (env->filename=strdup(filename))) {
#ifdef USE_LIBUV
        if (uv_loop_init(&env->loop)) { free(env->filename); free(env); dlclose(lib); *error="uv_loop_init failed"; return NULL; }
#endif
        env->dispatch=dispatch; env->initialize=init; env->lib=lib; env->owner=pthread_self();
        pthread_mutex_lock(&registry_mutex);
        env->linked=registry; registry=env;
        pthread_mutex_unlock(&registry_mutex);
        return env;
    }
    free(env); dlclose(lib); *error="Out of memory"; return NULL;
}
static void release(napi_env env);
static int pump(napi_env env, int closing);
static const void *api[] = { load,release,pump };
const void *silk_napi_api(void) { return api; }
#include "async.inc"
