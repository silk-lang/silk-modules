// Native callbacks receive WGPUStringView by value. The request callbacks
// use WaitAnyOnly with a TimedWaitAny instance. Device lifetime callbacks use
// a separate mailbox whose address remains stable until loss is delivered.
#include <webgpu/webgpu.h>
#include <string.h>

typedef struct {
    void *handle;
    uint32_t status;
    uint32_t error;
    size_t length;
    char message[2048];
} Completion;

static void complete(Completion *c, void *handle, uint32_t status, uint32_t error, WGPUStringView msg) {
    c->handle = handle;
    c->status = status;
    c->error = error;
    size_t n = msg.data ? (msg.length == WGPU_STRLEN ? strlen(msg.data) : msg.length) : 0;
    c->length = n > sizeof(c->message) ? sizeof(c->message) : n;
    if (c->length) memcpy(c->message, msg.data, c->length);
}

static void adapter(WGPURequestAdapterStatus status, WGPUAdapter a, WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, a, status, 0, msg);
}

static void device(WGPURequestDeviceStatus status, WGPUDevice d, WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, d, status, 0, msg);
}

static void mapped(WGPUMapAsyncStatus status, WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, NULL, status, 0, msg);
}

// Loaded on the first async pipeline request. These are separate from
// velInitCallbacks so older bridges can still run synchronous code.
void velRenderPipelineReady(WGPUCreatePipelineAsyncStatus status, WGPURenderPipeline p,
                            WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, p, status, 0, msg);
}

void velComputePipelineReady(WGPUCreatePipelineAsyncStatus status, WGPUComputePipeline p,
                             WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, p, status, 0, msg);
}

static void popped(WGPUPopErrorScopeStatus status, WGPUErrorType error, WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, NULL, status, error, msg);
}

static void done(WGPUQueueWorkDoneStatus status, WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, NULL, status, 0, msg);
}

// The calling Vel frame owns the result and waits for this specific future.
void velInitCallbacks(WGPURequestAdapterCallbackInfo *a, WGPURequestDeviceCallbackInfo *d,
                      WGPUBufferMapCallbackInfo *m, WGPUPopErrorScopeCallbackInfo *p,
                      WGPUQueueWorkDoneCallbackInfo *q) {
    a->callback = adapter;
    d->callback = device;
    m->callback = mapped;
    p->callback = popped;
    q->callback = done;
}

// A device can report an uncaptured error on a driver thread. Keep this
// destination separate from synchronous request completions. A lost-device
// callback is the final callback that may access this storage.
#include <pthread.h>
#include <stdlib.h>

typedef struct {
    pthread_mutex_t lock;
    Completion failure;
    uint32_t lost;
} DeviceMailbox;

static void uncaptured(WGPUDevice const *d, WGPUErrorType error, WGPUStringView msg,
                       void *data, void *unused) {
    (void)d;
    (void)unused;
    DeviceMailbox *m = data;
    pthread_mutex_lock(&m->lock);
    if (!m->failure.error && !m->lost) complete(&m->failure, NULL, 0, error, msg);
    pthread_mutex_unlock(&m->lock);
}

static void lost(WGPUDevice const *d, WGPUDeviceLostReason reason, WGPUStringView msg,
                 void *data, void *unused) {
    (void)d;
    (void)unused;
    DeviceMailbox *m = data;
    pthread_mutex_lock(&m->lock);
    m->lost = reason;
    complete(&m->failure, NULL, reason, 0, msg);
    pthread_mutex_unlock(&m->lock);
}

void *velInitMailbox(WGPUDeviceDescriptor *descriptor) {
    DeviceMailbox *m = calloc(1, sizeof(*m));
    if (!m) return NULL;
    if (pthread_mutex_init(&m->lock, NULL) != 0) {
        free(m);
        return NULL;
    }
    descriptor->uncapturedErrorCallbackInfo.callback = uncaptured;
    descriptor->uncapturedErrorCallbackInfo.userdata1 = m;
    descriptor->deviceLostCallbackInfo.callback = lost;
    descriptor->deviceLostCallbackInfo.userdata1 = m;
    descriptor->deviceLostCallbackInfo.mode = WGPUCallbackMode_AllowProcessEvents;
    return m;
}

uint32_t velTakeFailure(DeviceMailbox *m, Completion *out) {
    pthread_mutex_lock(&m->lock);
    uint32_t status = m->lost ? 2 : m->failure.error ? 1 : 0;
    if (status) {
        *out = m->failure;
        m->failure.error = 0;
    }
    pthread_mutex_unlock(&m->lock);
    return status;
}

// The device, its last queue reference and any command buffers must already
// be released. A failed request may deliver loss without a nonzero future.
void velCloseMailbox(DeviceMailbox *m, WGPUInstance instance, uint64_t future) {
    for (;;) {
        pthread_mutex_lock(&m->lock);
        int delivered = m->lost != 0;
        pthread_mutex_unlock(&m->lock);
        if (delivered) break;
        if (future) {
            WGPUFutureWaitInfo wait = WGPU_FUTURE_WAIT_INFO_INIT;
            wait.future.id = future;
            wgpuInstanceWaitAny(instance, 1, &wait, 1000000000);
        } else {
            wgpuInstanceProcessEvents(instance);
        }
    }
    pthread_mutex_destroy(&m->lock);
    free(m);
}
