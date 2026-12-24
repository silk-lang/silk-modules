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
// silkInitCallbacks so older bridges can still run synchronous code.
void silkRenderPipelineReady(WGPUCreatePipelineAsyncStatus status, WGPURenderPipeline p,
                            WGPUStringView msg, void *out, void *unused) {
    (void)unused;
    complete(out, p, status, 0, msg);
}

void silkComputePipelineReady(WGPUCreatePipelineAsyncStatus status, WGPUComputePipeline p,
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

// The calling Silk frame owns the result and waits for this specific future.
void silkInitCallbacks(WGPURequestAdapterCallbackInfo *a, WGPURequestDeviceCallbackInfo *d,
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
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
typedef SRWLOCK MailboxLock;
static int lockInit(MailboxLock *lock) { InitializeSRWLock(lock); return 0; }
static void lockEnter(MailboxLock *lock) { AcquireSRWLockExclusive(lock); }
static void lockLeave(MailboxLock *lock) { ReleaseSRWLockExclusive(lock); }
static void lockDestroy(MailboxLock *lock) { (void)lock; }
#else
#include <pthread.h>
typedef pthread_mutex_t MailboxLock;
static int lockInit(MailboxLock *lock) { return pthread_mutex_init(lock, NULL); }
static void lockEnter(MailboxLock *lock) { pthread_mutex_lock(lock); }
static void lockLeave(MailboxLock *lock) { pthread_mutex_unlock(lock); }
static void lockDestroy(MailboxLock *lock) { pthread_mutex_destroy(lock); }
#endif
#include <stdlib.h>
#include <stdatomic.h>

typedef struct {
    MailboxLock lock;
    Completion failure;
    uint32_t lost;
    uint32_t delivered;
    _Atomic size_t *failures;
} DeviceMailbox;

// Installed before requesting a device. Native callbacks can run on driver
// threads. The observer remains allocated until silkCloseMailbox returns.
void silkObserveMailbox(DeviceMailbox *m, _Atomic size_t *failures) {
    m->failures = failures;
}

uint32_t silkPeekDeviceLost(DeviceMailbox *m) {
    lockEnter(&m->lock);
    uint32_t reason = m->lost;
    lockLeave(&m->lock);
    return reason;
}

static void uncaptured(WGPUDevice const *d, WGPUErrorType error, WGPUStringView msg,
                       void *data, void *unused) {
    (void)d;
    (void)unused;
    DeviceMailbox *m = data;
    lockEnter(&m->lock);
    if (!m->failure.error && !m->lost) {
        if (m->failures) atomic_fetch_add_explicit(m->failures, 1, memory_order_relaxed);
        complete(&m->failure, NULL, 0, error, msg);
    }
    lockLeave(&m->lock);
}

// A simulated loss must not satisfy the lifetime fence. The real callback
// still owns the mailbox pointer until it delivers its final notification.
static void recordLoss(DeviceMailbox *m, uint32_t reason, WGPUStringView msg, uint32_t delivered) {
    lockEnter(&m->lock);
    if (delivered) m->delivered = 1;
    if (!m->lost) {
        if (m->failures && reason != WGPUDeviceLostReason_Destroyed &&
            reason != WGPUDeviceLostReason_CallbackCancelled && reason != WGPUDeviceLostReason_FailedCreation)
            atomic_fetch_add_explicit(m->failures, 1, memory_order_relaxed);
        m->lost = reason;
        complete(&m->failure, NULL, reason, 0, msg);
    }
    lockLeave(&m->lock);
}

static void lost(WGPUDevice const *d, WGPUDeviceLostReason reason, WGPUStringView msg,
                 void *data, void *unused) {
    (void)d;
    (void)unused;
    recordLoss(data, reason, msg, 1);
}

void silkSimulateLoss(DeviceMailbox *m, uint32_t reason, const char *text, size_t length) {
    WGPUStringView msg = { text, length };
    recordLoss(m, reason, msg, 0);
}

void *silkInitMailbox(WGPUDeviceDescriptor *descriptor) {
    DeviceMailbox *m = calloc(1, sizeof(*m));
    if (!m) return NULL;
    if (lockInit(&m->lock) != 0) {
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

uint32_t silkTakeFailure(DeviceMailbox *m, Completion *out) {
    lockEnter(&m->lock);
    uint32_t status = m->lost ? 2 : m->failure.error ? 1 : 0;
    if (status) {
        *out = m->failure;
        m->failure.error = 0;
    }
    lockLeave(&m->lock);
    return status;
}

// The device, its last queue reference and any command buffers must already
// be released. A failed request may deliver loss without a nonzero future.
void silkCloseMailbox(DeviceMailbox *m, WGPUInstance instance, uint64_t future) {
    for (;;) {
        lockEnter(&m->lock);
        int delivered = m->delivered != 0;
        lockLeave(&m->lock);
        if (delivered) break;
        if (future) {
            WGPUFutureWaitInfo wait = WGPU_FUTURE_WAIT_INFO_INIT;
            wait.future.id = future;
            wgpuInstanceWaitAny(instance, 1, &wait, 1000000000);
        } else {
            wgpuInstanceProcessEvents(instance);
        }
    }
    lockDestroy(&m->lock);
    free(m);
}
