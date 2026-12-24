"""node:sqlite on both runtimes, plus the CRDT SQLite store."""
from suites._silkjs_runtime import workload_cases

TITLE = "SQLite"
ABOUT = ("node:sqlite workloads from [runtime_js/workloads.cjs](suites/runtime_js/workloads.cjs) on "
         "Silk's `silkjs` and Silk's `silkjs-native`, on in-memory databases: 20,000 inserts in one "
         "transaction, reading 5,000 rows back, and executing 4,000 statements in one call.")


def cases(ctx):
    yield from workload_cases(ctx, ("sqlite-insert", "sqlite-select", "sqlite-exec-many"))
    yield ("CRDT SQLite store replay (sqlite_store/bench.silk)",
           "Silk's crdt-store-sqlite has no benchmark program to compare with")
