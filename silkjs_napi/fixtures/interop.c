/* Node-API calls that cross between the VM and a third-party addon. */
#define NAPI_VERSION 10
#include <node_api.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(expr) do { if ((expr)!=napi_ok) { napi_throw_error(env,NULL,#expr); return NULL; } } while (0)
#define EXPECT(expr) do { if (!(expr)) { napi_throw_error(env,NULL,#expr); return NULL; } } while (0)

static napi_value run(napi_env env,napi_callback_info info) {
    napi_value text, result;
    size_t count=1;
    CHECK(napi_get_cb_info(env,info,&count,&text,NULL,NULL));
    if(napi_run_script(env,text,&result)!=napi_ok) return NULL;
    return result;
}
static napi_value view(napi_env env,napi_callback_info info) {
    napi_value args[2], owner;
    size_t count=2,length,offset;
    bool data, typed;
    void *bytes;
    CHECK(napi_get_cb_info(env,info,&count,args,NULL,NULL));
    CHECK(napi_is_dataview(env,args[0],&data));
    CHECK(napi_is_typedarray(env,args[0],&typed));
    EXPECT(data!=typed);
    if(data) {
        CHECK(napi_get_dataview_info(env,args[0],&length,&bytes,&owner,&offset));
    } else {
        napi_typedarray_type kind;
        CHECK(napi_get_typedarray_info(env,args[0],&kind,&length,&bytes,&owner,&offset));
        EXPECT(kind==napi_uint8_array || kind==napi_uint8_clamped_array);
    }
    bool same;
    CHECK(napi_strict_equals(env,args[1],owner,&same));
    EXPECT(same && offset==3 && length==4 && bytes);
    ((unsigned char*)bytes)[2]=data ? 83 : 32;
    return owner;
}
static napi_value limbs(napi_env env,napi_callback_info info) {
    napi_value input, children[5], result;
    size_t count=1,n=0;
    CHECK(napi_get_cb_info(env,info,&count,&input,NULL,NULL));
    CHECK(napi_get_value_bigint_words(env,input,NULL,&n,NULL));
    EXPECT(n<=32);
    uint64_t words[32],u;
    int64_t i;
    bool signed_ok,unsigned_ok;
    int sign;
    CHECK(napi_get_value_bigint_words(env,input,&sign,&n,words));
    CHECK(napi_create_bigint_words(env,sign,n,words,&children[0]));
    CHECK(napi_get_value_bigint_int64(env,input,&i,&signed_ok));
    CHECK(napi_get_value_bigint_uint64(env,input,&u,&unsigned_ok));
    CHECK(napi_create_bigint_int64(env,i,&children[1]));
    CHECK(napi_create_bigint_uint64(env,u,&children[2]));
    CHECK(napi_get_boolean(env,signed_ok,&children[3]));
    CHECK(napi_get_boolean(env,unsigned_ok,&children[4]));
    CHECK(napi_create_array_with_length(env,5,&result));
    for(unsigned j=0;j<5;j++)CHECK(napi_set_element(env,result,j,children[j]));
    return result;
}
struct weak_slot { napi_ref reference; };
static void destroy_slot(napi_env env,void *data,void *hint) {
    (void)env; (void)hint; free(data);
}
static napi_value weak(napi_env env,napi_callback_info info) {
    struct weak_slot *slot;
    napi_value value=NULL;
    size_t count=1;
    CHECK(napi_get_instance_data(env,(void**)&slot));
    CHECK(napi_get_cb_info(env,info,&count,&value,NULL,NULL));
    if(count) {
        if(slot->reference)CHECK(napi_delete_reference(env,slot->reference));
        slot->reference=NULL;
        CHECK(napi_create_reference(env,value,0,&slot->reference));
    }
    value=NULL;
    if(slot->reference)CHECK(napi_get_reference_value(env,slot->reference,&value));
    return value;
}
static void finish(node_api_basic_env env,void *data,void *hint) {
    (void)env;
    if(data!=hint)abort();
    free(data);
}
NAPI_MODULE_INIT() {
    const napi_node_version *version;
    CHECK(napi_get_node_version(env,&version));
    EXPECT(version && version->major>=22);
    napi_value first,second,method,owner,array,backing;
    unsigned char *base;
    CHECK(napi_create_arraybuffer(env,4000008,(void**)&base,&owner));
    CHECK(napi_create_typedarray(env,napi_int32_array,1000000,owner,8,&array));
    size_t length,offset;
    void *bytes;
    napi_typedarray_type kind;
    CHECK(napi_get_typedarray_info(env,array,&kind,&length,&bytes,&backing,&offset));
    EXPECT(kind==napi_int32_array && length==1000000 && offset==8 && bytes==base+8);
    int32_t last=-123456;
    memcpy(base+4000004,&last,sizeof(last));
    CHECK(napi_set_named_property(env,exports,"array",array));
    char *latin=malloc(3);
    char16_t *wide=malloc(6);
    EXPECT(latin&&wide);
    memcpy(latin,"a\0\xff",3);
    wide[0]=0x20ac; wide[1]=0xd83d; wide[2]=0xde00;
    bool copied;
    CHECK(node_api_create_external_string_latin1(env,latin,3,finish,latin,&first,&copied));
    CHECK(node_api_create_external_string_utf16(env,wide,3,finish,wide,&second,&copied));
    CHECK(napi_set_named_property(env,exports,"latin",first));
    CHECK(napi_set_named_property(env,exports,"wide",second));
    CHECK(napi_create_function(env,"run",3,run,NULL,&method));
    CHECK(napi_set_named_property(env,exports,"run",method));
    CHECK(napi_create_function(env,"view",4,view,NULL,&method));
    CHECK(napi_set_named_property(env,exports,"view",method));
    CHECK(napi_create_function(env,"limbs",5,limbs,NULL,&method));
    CHECK(napi_set_named_property(env,exports,"limbs",method));
    struct weak_slot *slot=calloc(1,sizeof(*slot));
    EXPECT(slot);
    CHECK(napi_set_instance_data(env,slot,destroy_slot,NULL));
    CHECK(napi_create_function(env,"weak",4,weak,NULL,&method));
    CHECK(napi_set_named_property(env,exports,"weak",method));
    return exports;
}
