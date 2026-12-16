struct napi_async_context__ {
    napi_value resource, name;
    napi_async_context next;
};
napi_status napi_async_init(napi_env env,napi_value resource,napi_value name,napi_async_context *out) {
    if (!env || !name || !out) return napi_invalid_arg;
    napi_async_context ctx=malloc(sizeof(*ctx));
    if (!ctx) return napi_generic_failure;
    ctx->resource=resource; ctx->name=name; ctx->next=env->contexts;
    *out=env->contexts=ctx;
    return napi_ok;
}
napi_status napi_async_destroy(napi_env env,napi_async_context ctx) {
    if (!env || !ctx) return napi_invalid_arg;
    napi_async_context *it=&env->contexts;
    while (*it && *it!=ctx) it=&(*it)->next;
    if (!*it) return napi_invalid_arg;
    *it=ctx->next; free(ctx);
    return napi_ok;
}

// The addon can enter these functions from arbitrary producer threads.
// Keep the VM strictly on its owner thread. A pump processes a bounded
// number of native calls before returning for a microtask checkpoint.
struct entry { void *data; struct entry *next; };
struct napi_threadsafe_function__ {
    napi_env env;
    napi_value js;
    napi_threadsafe_function_call_js invoke;
    napi_finalize finish;
    void *context, *data;
    size_t max, size, producers;
    int referenced, aborting, finalized;
    pthread_mutex_t lock;
    pthread_cond_t available;
    struct entry *first, *last;
    napi_threadsafe_function next;
};

napi_status napi_create_threadsafe_function(napi_env env, napi_value func, napi_value resource,
    napi_value name, size_t max, size_t count, void *data, napi_finalize finish, void *context,
    napi_threadsafe_function_call_js invoke, napi_threadsafe_function *out) {
    (void)resource; (void)name;
    if (!env || !out || !count || (!invoke && !func)) return napi_invalid_arg;
    napi_threadsafe_function f = calloc(1,sizeof(*f));
    if (!f) return napi_generic_failure;
    f->env=env; f->js=func; f->invoke=invoke; f->finish=finish; f->data=data; f->context=context;
    f->max=max; f->producers=count; f->referenced=1;
    pthread_mutex_init(&f->lock,NULL); pthread_cond_init(&f->available,NULL);
    f->next=env->functions; env->functions=f; *out=f;
    return napi_ok;
}
napi_status napi_get_threadsafe_function_context(napi_threadsafe_function f, void **out) {
    if (!f || !out) return napi_invalid_arg;
    *out=f->context;
    return napi_ok;
}
napi_status napi_call_threadsafe_function(napi_threadsafe_function f, void *data, napi_threadsafe_function_call_mode mode) {
    if (!f) return napi_invalid_arg;
    napi_status status=napi_ok;
    pthread_mutex_lock(&f->lock);
    while (!f->aborting && f->producers && f->max && f->size>=f->max) {
        if (mode==napi_tsfn_nonblocking) { status=napi_queue_full; goto done; }
        if (pthread_equal(pthread_self(),f->env->owner)) { status=napi_would_deadlock; goto done; }
        pthread_cond_wait(&f->available,&f->lock);
    }
    if (f->aborting || !f->producers) { status=napi_closing; goto done; }
    struct entry *e=malloc(sizeof(*e));
    if (!e) { status=napi_generic_failure; goto done; }
    e->data=data; e->next=NULL;
    if (f->last) f->last->next=e; else f->first=e;
    f->last=e; f->size++;
done:
    pthread_mutex_unlock(&f->lock);
    return status;
}
napi_status napi_acquire_threadsafe_function(napi_threadsafe_function f) {
    if (!f) return napi_invalid_arg;
    pthread_mutex_lock(&f->lock);
    int ok=!f->aborting && f->producers;
    if (ok) f->producers++;
    pthread_mutex_unlock(&f->lock);
    return ok?napi_ok:napi_closing;
}
napi_status napi_release_threadsafe_function(napi_threadsafe_function f, napi_threadsafe_function_release_mode mode) {
    if (!f) return napi_invalid_arg;
    pthread_mutex_lock(&f->lock);
    int ok=f->producers!=0;
    if (ok) f->producers--;
    if (mode==napi_tsfn_abort) f->aborting=1;
    pthread_cond_broadcast(&f->available);
    pthread_mutex_unlock(&f->lock);
    return ok?napi_ok:napi_invalid_arg;
}
napi_status napi_unref_threadsafe_function(napi_env env,napi_threadsafe_function f) {
    if (!f || env!=f->env) return napi_invalid_arg;
    f->referenced=0;
    return napi_ok;
}
napi_status napi_ref_threadsafe_function(napi_env env,napi_threadsafe_function f) {
    if (!f || env!=f->env) return napi_invalid_arg;
    f->referenced=1;
    return napi_ok;
}
static int drain(napi_threadsafe_function f,int closing) {
    if (f->finalized) return 0;
    if (closing==2) return f->referenced;
    if (closing==3) return 1;
    for (unsigned budget=64; closing || budget; budget--) {
        pthread_mutex_lock(&f->lock);
        if (closing) f->aborting=1;
        int aborting=f->aborting;
        struct entry *e=f->first;
        if (e) {
            f->first=e->next;
            f->size--;
            if (!f->first) f->last=NULL;
        }
        int done=!e && (aborting || !f->producers);
        pthread_cond_broadcast(&f->available);
        pthread_mutex_unlock(&f->lock);
        if (done) {
            f->finalized=1;
            if (f->finish) f->finish(f->env,f->data,f->context);
            return 0;
        }
        if (!e) break;
        if (f->invoke) f->invoke(aborting?NULL:f->env,aborting?NULL:f->js,f->context,e->data);
        else if (!aborting) {
            napi_value recv;
            if (napi_get_undefined(f->env,&recv)==napi_ok)
                napi_call_function(f->env,recv,f->js,0,NULL,NULL);
        }
        free(e);
        if (!closing && f->env->pending) break;
    }
    return f->referenced;
}

struct napi_async_work__ {
    napi_env env;
    napi_async_execute_callback execute;
    napi_async_complete_callback complete;
    void *data;
    int queued, running, done, cancelled;
    pthread_mutex_t lock;
    pthread_t thread;
    napi_async_work next;
};
static void *execute_work(void *arg) {
    napi_async_work w=arg;
    pthread_mutex_lock(&w->lock);
    w->running=1;
    int cancel=w->cancelled;
    pthread_mutex_unlock(&w->lock);
    if (!cancel) w->execute(w->env,w->data);
    pthread_mutex_lock(&w->lock);
    w->done=1;
    pthread_mutex_unlock(&w->lock);
    return NULL;
}
napi_status napi_create_async_work(napi_env env,napi_value resource,napi_value name,
    napi_async_execute_callback fn,napi_async_complete_callback complete,void *data,napi_async_work *out) {
    (void)resource; (void)name;
    if (!env || !fn || !out) return napi_invalid_arg;
    napi_async_work w=calloc(1,sizeof(*w));
    if (!w) return napi_generic_failure;
    pthread_mutex_init(&w->lock,NULL);
    w->env=env; w->execute=fn; w->complete=complete; w->data=data;
    w->next=env->work; env->work=w; *out=w;
    return napi_ok;
}
napi_status napi_queue_async_work(napi_env env,napi_async_work w) {
    if (!w || env!=w->env || w->queued) return napi_invalid_arg;
    if (pthread_create(&w->thread,NULL,execute_work,w)!=0) return napi_generic_failure;
    w->queued=1;
    return napi_ok;
}
napi_status napi_cancel_async_work(napi_env env,napi_async_work w) {
    if (!w || env!=w->env || !w->queued) return napi_invalid_arg;
    pthread_mutex_lock(&w->lock);
    int ok=!w->running;
    if (ok) w->cancelled=1;
    pthread_mutex_unlock(&w->lock);
    return ok?napi_ok:napi_generic_failure;
}
napi_status napi_delete_async_work(napi_env env,napi_async_work w) {
    if (!w || env!=w->env || w->queued) return napi_invalid_arg;
    napi_async_work *it=&env->work;
    while (*it && *it!=w) it=&(*it)->next;
    if (!*it) return napi_invalid_arg;
    *it=w->next;
    pthread_mutex_destroy(&w->lock);
    free(w);
    return napi_ok;
}
struct cleanup {
    napi_cleanup_hook sync;
    napi_async_cleanup_hook async;
    void *arg;
    struct cleanup *next;
    int removed;
};
napi_status napi_add_env_cleanup_hook(napi_env env,napi_cleanup_hook fn,void *arg) {
    if (!env || !fn) return napi_invalid_arg;
    struct cleanup *hook=calloc(1,sizeof(*hook));
    if (!hook) return napi_generic_failure;
    hook->sync=fn; hook->arg=arg; hook->next=env->hooks; env->hooks=hook;
    return napi_ok;
}
napi_status napi_remove_env_cleanup_hook(napi_env env,napi_cleanup_hook fn,void *arg) {
    if (!env || !fn) return napi_invalid_arg;
    for (struct cleanup *h=env->hooks;h;h=h->next) {
        if (!h->removed && h->sync==fn && h->arg==arg) { h->removed=1; return napi_ok; }
    }
    return napi_invalid_arg;
}
napi_status napi_add_async_cleanup_hook(napi_env env,napi_async_cleanup_hook fn,void *arg,napi_async_cleanup_hook_handle *out) {
    if (!env || !fn) return napi_invalid_arg;
    struct cleanup *hook=calloc(1,sizeof(*hook));
    if (!hook) return napi_generic_failure;
    hook->async=fn; hook->arg=arg; hook->next=env->hooks; env->hooks=hook;
    if (out) *out=(napi_async_cleanup_hook_handle)hook;
    return napi_ok;
}
napi_status napi_remove_async_cleanup_hook(napi_async_cleanup_hook_handle handle) {
    if (!handle) return napi_invalid_arg;
    ((struct cleanup *)handle)->removed=1;
    return napi_ok;
}
napi_status napi_get_uv_event_loop(napi_env env,struct uv_loop_s **out) {
    if (!env || !out) return napi_invalid_arg;
#ifdef USE_LIBUV
    *out=&env->loop;
    return napi_ok;
#else
    *out=NULL;
    return napi_generic_failure;
#endif
}
static int pump(napi_env env,int closing) {
    int active=0;
    for (napi_threadsafe_function f=env->functions;f;f=f->next) active |= drain(f,closing);
    for (napi_async_work w=env->work,next;w;w=next) {
        next=w->next;
        if (!w->queued) continue;
        pthread_mutex_lock(&w->lock);
        int ready=w->done;
        pthread_mutex_unlock(&w->lock);
        if (closing>=2 || (!closing && !ready)) { active=1; continue; }
        pthread_join(w->thread,NULL);
        w->queued=0;
        if (!closing && w->complete) w->complete(env,w->cancelled?napi_cancelled:napi_ok,w->data);
    }
    if (closing==1) {
        while (env->hooks) {
            struct cleanup *hook=env->hooks;
            env->hooks=hook->next;
            if (!hook->removed) {
                if (hook->sync) hook->sync(hook->arg);
                else hook->async((napi_async_cleanup_hook_handle)hook,hook->arg);
            }
            hook->next=env->retired; env->retired=hook;
        }
    }
#ifdef USE_LIBUV
    if (closing==1) {
        for (struct cleanup *h=env->retired;h;h=h->next) {
            while (h->async && !h->removed && uv_loop_alive(&env->loop)) uv_run(&env->loop,UV_RUN_ONCE);
        }
    }
    if (closing<2) uv_run(&env->loop,UV_RUN_NOWAIT);
    active |= uv_loop_alive(&env->loop);
#endif
    return active;
}
static void release(napi_env env) {
    while (env->contexts) napi_async_destroy(env,env->contexts);
    while (env->functions) {
        napi_threadsafe_function f=env->functions;
        env->functions=f->next;
        pthread_mutex_destroy(&f->lock); pthread_cond_destroy(&f->available);
        free(f);
    }
    while (env->work) napi_delete_async_work(env,env->work);
    while (env->retired) {
        struct cleanup *hook=env->retired;
        env->retired=hook->next; free(hook);
    }
#ifdef USE_LIBUV
    if (uv_loop_close(&env->loop)!=0) return; // still-live native handles pin their DSO
#endif
    pthread_mutex_lock(&registry_mutex);
    napi_env *it=&registry;
    while (*it && *it!=env) it=&(*it)->linked;
    if (*it) *it=env->linked;
    pthread_mutex_unlock(&registry_mutex);
    dlclose(env->lib); free(env->filename); free(env);
}
