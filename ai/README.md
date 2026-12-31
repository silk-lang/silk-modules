# AI for Silk

Run the same application with a scripted model, OpenAI Responses, Anthropic Messages, a Chat Completions endpoint or your own implementation of `Ai.LanguageModel`. This experimental package lives entirely in `silk-modules`. It uses Silk effects, `std.schema`, `std.http` and `std.rpc`.

## Try it offline

Use a recent compiler with its matching standard library. The package was tested on Linux x86-64 with a Silk development build and the standard library from [b15d44023](https://github.com/silk-lang/silk/tree/b15d44023). The older compiler pins for the graphics and porting tasks predate APIs used here. Run the following from the repository root.

```sh
(cd ai/example && silk run)
./ai/check direct
./ai/check llvm
```

The [ticket app](example/src/main.silk) prints `Cache hangs` and checks the priority. It is a separate package with a path dependency. For your own app, point the dependency at this directory relative to your manifest.

```toml
[dependencies]
ai = { path = "../silk-modules/ai" }
```

The check script runs unit tests, the ticket app, a [two-round lookup](src/lookup.silk), an [encoding benchmark](src/bench.silk), all three [provider fixtures](src/fixtures.silk), a [custom protocol](src/custom.silk) and a [browser streaming route](src/serve.silk). It needs Bash, curl and free local ports 3118 and 3119. Set `SILK` and `SILK_STDLIB` to absolute paths for a development checkout. Set `OPT=2` for optimized builds. The script uses loopback and requires no provider key.

## Write the application once

```silk
import ai as Ai
import std.io
import std.schema as S

effect fn answer(prompt: str) -> bool ! Ai.Error ? Ai.LanguageModel {
  const reply = run Ai.generateText(prompt)
  io.println(reply.text())
  return reply.finish == Ai.Finish.Stop
}

struct Ticket<'a> { pub title: str<'a>, pub priority: u8 }
const TicketSchema = S.Struct<Ticket>({
  .title = S.String |> S.required(),
  .priority = S.Int |> S.between(1, 3),
})

effect fn triage(prompt: str) -> u8 ! Ai.Error ? Ai.LanguageModel {
  const reply = run Ai.generateObject(prompt, TicketSchema)
  const ticket = try Ai.read(TicketSchema, &reply)
  io.println(ticket.title)
  return ticket.priority
}
```

Provide the service where the application runs. With `import std.effects { with }` and an allocator `a`, the following call uses one predetermined reply.

```silk
const rows: &[Ai.testing.Round] = { { "{\"title\":\"Cache hangs\",\"priority\":2}", {} } }
var model = Ai.testing.scripted(a, rows)
const priority = run (triage("Classify a frozen cache") |> with(&mut model))
```

The reply owns its bytes and the JSON backing borrowed fields. Keep it alive while using the record. `generateObject` requests a schema and parses one JSON value. `read` performs typed decoding, including aliases, ranges, duplicate keys and custom validation. Strict output profiles make optional fields required and nullable. The Messages profile omits unsupported numeric bounds while local validation keeps them. Set `request.jsonFallback = true` explicitly for Chat Completions endpoints that accept JSON mode. Include instructions describing the expected JSON in that case.

### Switch providers or stream

The [hosted example](src/hosted.silk) creates a verifying HTTPS pool and calls `Ai.secure.responses`. The other constructors are `Ai.secure.messages` and `Ai.secure.completions` (pass the full endpoint URL). Supply the API key and model name through the host. For local uncredentialed HTTP use `Ai.providers.endpoint` with a plain pool, as in [live.silk](src/live.silk).

```sh
mkdir -p build
silk --root ai/src -lcrypto ai/src/hosted.silk -o build/ai-hosted
# Running this binary with OPENAI_API_KEY and OPENAI_MODEL set makes a billable call.
build/ai-hosted
```

```silk
effect fn stream(prompt: str) -> bool ! Ai.Error ? Ai.LanguageModel {
  const request = Ai.request(prompt)
    |> Ai.system("Answer in one sentence.")
    |> Ai.maxOutputTokens(128)
  var source = run Ai.streamTextWith(request)
  while (try source.advance()) {
    const part = source.frame.view()
    if (part.kind == Ai.Kind.TextDelta) io.print(part.text)
    if (part.kind == Ai.Kind.Finish) return part.finish == Ai.Finish.Stop
  }
  return false
}
```

- `source.next()` also returns a borrowed part. Consume the view before advancing. Cancelling, dropping or finishing releases the stream. Premature EOF fails with `.Truncated`.
- Single requests support one PNG, JPEG or WebP image up to 2 MiB through `Ai.withImage`. Chat history currently stores text, calls and results.
- Set `request.deadline` to an absolute monotonic timestamp in nanoseconds. Use HTTP timeouts for blocked reads. Cancellation is cooperative between reads and handler calls. No request, output or tool is replayed automatically.
- Inspect the client's `statusCode`, `requestId` and `retryAfter` for HTTP diagnostics. A secure adapter exposes the underlying client as `.client`. Use one `Ai.identity.Cache` per issuer and audience for a host-provided token exchange with a lifetime in milliseconds.
- A source allows 65,536 parts, 1 MiB per part and 16 MiB total. Tool arguments are limited to 256 KiB each and 32 calls per round. History is capped at 1,024 messages and 16 MiB of text.

### Customize the encoding

The [custom example](src/custom.silk) replaces the HTTP body format and the SSE decoder independently. Set these fields on `client.hooks`.

| Field | Contract |
| --- | --- |
| `encode` | Write into the borrowed destination and return the exact count. Return `.NoSpace` to retry encoding with a larger buffer, up to 4 MiB. |
| `decode` | Borrow the complete response body and return an owned `Reply`. |
| `event` | Borrow each SSE name and data slice before JSON parsing. Emit normalized parts and call `parser.complete()` on the protocol terminator. |
| `requestType`, `replyType` | Set the request and buffered response media types. Streaming uses SSE. |
| `credential` | Append the token to the authorization buffer. The adapter handles the scheme. |

For a specialized structured decoder, call `Ai.generateWithDecoder(request, schema)` and then `Ai.readWith(schema, &reply, decode)`. The callback must check the full representation. The library checks the finish reason and validates the decoded value. Implement `LanguageModel` and create an `Ai.source` around owned state with a `pull` method for a different transport.

The benchmark warms a reusable buffer and measures 10,000 encodes. Its byte counters cover output size and prompt bytes written. Allocation counts cover only that encoder loop. The raw example uses a different wire format from Responses.

## Chat and tools

A single model call exposes requested calls to the caller. Use [chat](src/chat.silk) to run bound tools. A turn exclusively borrows the chat. `Ai.chat.start` allows one model round. `streamText` accepts 1–64 rounds, including the initial call. The [lookup](src/lookup.silk) uses two rounds so the model can answer after seeing the result.

```silk
const binding = Ai.tool.bind(GetUser, lookup)
const tools: &[Ai.Entry] = { binding.entry() }
const request = Ai.request("Who is user 1?") |> Ai.withTools(tools)
var turn = try Ai.chat.streamText(chat, request, { .maxSteps = 2 })
while (run Ai.chat.advance(&mut turn)) {
  const part = turn.part()
  if (part.kind == Ai.Kind.TextDelta) io.print(part.text)
}
```

Define a tool with `make`, `description`, `parameters` and `success`. Use `bindWith` for a shared service with a public `handle` method. Only a declared `failure` schema publishes handler errors. `Dynamic.new` compiles runtime JSON Schema once. Keep bindings alive until the turn ends. Only advertise tools the principal may use. The optional chat authorization callback checks the principal, name and exact arguments before execution. `Ai.rpc.select` adapts one JSON RPC binding and checks the supplied caller context and policy.

| Mode | Application behavior |
| --- | --- |
| `.Local` | Validate the completed calls, run handlers serially and record results. |
| `.Approval` | Use `Ai.chat.session(a, conversation, principal)`. After the turn ends, pass the selected tools, conversation, authenticated principal, call ID, revision and decision to `chat.decide`. The permission expires in five minutes and is single-use. |
| `.Manual` | Supply an application result with `chat.resolve(id, json)`. |
| `.Provider` | Wait for an external result. The host correlates it by ID and calls `resolve`. The local handler never runs. |

After consuming or dropping a turn, inspect `chat.stop` and `chat.pending()`. Continue after resolution or a step budget with an empty prompt and the same tool set. Denial stops the round. `interruptedText()` exposes partial text separately from completed messages.

Use `Ai.chat.snapshot` and `restore` with trusted storage. The optional `Store` callbacks must authenticate the session and atomically compare the expected revision. Persist at application-defined checkpoints. Restored pending calls enter `.Uncertain` and need explicit reconciliation. Use an idempotency key in side-effecting handlers to handle process loss between a write and a checkpoint. Responses continuation IDs are opt-in via `chat.continuation`. Use a separate chat for each tenant, credential scope and endpoint. History imports clear the optimization.

## HTTP and related services

[serve.silk](src/serve.silk) runs a scripted AG-UI endpoint. Build it from the repository root with `silk --root ai/src ai/src/serve.silk -o build/ai-serve` and run `build/ai-serve` after creating the build directory. In another terminal run

```sh
curl -N http://127.0.0.1:3119/agent \
  -H 'Content-Type: application/json' \
  -d '{"threadId":"th","runId":"demo","messages":[{"role":"user","content":"Hello"}]}'
```

The [worker bridge](src/server.silk) queues blocking work off the HTTP loop and wakes the asynchronous SSE producer when data arrives. The example uses two workers, four queued jobs and a 30-second deadline. Each output queue holds eight events of up to 64 KiB. Check `tx.cancelled()` around blocking work and pass the deadline downstream. Configure authentication and origin policy in the host before exposing any model or tool.

| Module | Supported scope |
| --- | --- |
| [AG-UI](src/agui.silk) | Read the latest text prompt and emit run, assistant text and tool events. Select frontend tools explicitly. The host owns prior thread state and frontend results. |
| [MCP](src/mcp.silk) | HTTP POST with JSON replies for version `2025-06-18`. Includes initialization, notifications, tool selection and calls, resources, prompts and UI resource links. Server catalogs are stateless. Stdio, SSE replies and an Apps webview runtime are outside this implementation. |
| [Skills](src/skill.silk) | Parse, validate and render skill metadata, instructions and attached files as inert data. |
| [Embeddings](src/embedding.silk) | Ordered, dimension-checked vector batches up to 256 inputs with an OpenAI HTTP adapter. |
| [Transcription](src/transcription.silk) | Multipart recordings and a live segment source supplied by the host. Use `Ai.secure.Transcription` and `Ai.secure.Embeddings` to provide HTTPS clients as effects. |
| [Decisions](src/decision.silk) | Named classifications, ratings, probabilities and normalized boxes. Choose strict `decide` or per-answer `decideSettled`. |
| [Tokenizer](src/tokenizer.silk) | Supply the model's counting function and per-message overhead. Trim at user turn boundaries. |
| [Telemetry](src/telemetry.silk) | Feed parts to `Metrics.observe` and record a `std.trace` span for latency, first text, rounds, tool calls and known token counts. |

Provider fixtures exercise representative payloads. Check model-specific options against the endpoint you deploy. The offline suite never contacts hosted models.
