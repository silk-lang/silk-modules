"""The scenarios: each takes a run and the registry, and plays a project's life.

A scenario only does what a user can: it publishes packages, writes files and
runs commands. Paths are relative to the working directory of the run, where
`project` is the project, `home` the home directory and `outside` a place for
directories beside the project.
"""
from registry import tarball

ALL = []


def scenario(function):
    ALL.append((function.__name__, function))
    return function


def app(deps=None, **more):
    manifest = {"name": "app", "version": "1.0.0", "private": True}
    if deps is not None:
        manifest["dependencies"] = deps
    manifest.update(more)
    return manifest


def basics(r):
    r.publish("leaf", "1.0.0")
    r.publish("leaf", "1.1.0")
    r.publish("leaf", "2.0.0")
    r.publish("mid", "1.0.0", {"dependencies": {"leaf": "^1.0.0"}})
    r.publish("@scope/tool", "0.3.0", {"dependencies": {"mid": "*", "leaf": "2"}, "bin": {"tool": "cli.js"}},
              {"cli.js": ("#!/bin/sh\necho tool \"$@\"\n", 0o755)})
    r.publish("multi", "1.0.0", {"bin": {"one": "./bin/one.js", "two": "bin/two.js"}},
              {"bin/one.js": "#!/bin/sh\necho one\n", "bin/two.js": "#!/bin/sh\necho two\n"})
    r.publish("single", "1.2.3", {"bin": "run.js"}, {"run.js": "#!/bin/sh\necho single\n"})


@scenario
def install_basic(run, r):
    basics(r)
    run.write("project/package.json", app({"mid": "^1.0.0", "@scope/tool": "^0.3.0", "multi": "1", "single": "*"}))
    run.cmd("install")
    run.cmd("install", label="install again")
    run.cmd("ci")
    run.remove("project/node_modules")
    run.cmd("ci", label="ci without node_modules")
    run.remove("project/node_modules/mid")
    run.cmd("install", label="install after a link was removed")
    run.remove("project/node_modules/.sjs/leaf@1.1.0/node_modules/leaf/index.js")
    run.cmd("install", label="install after a file was removed")
    run.remove("project/sjs.lock")
    run.cmd("install", label="install without the lockfile")
    run.sh("node -e 'console.log(require(\"mid\"), require(\"@scope/tool\"))'; ./node_modules/.bin/tool a b; ./node_modules/.bin/single")


@scenario
def install_empty(run, r):
    run.write("project/package.json", {"name": "app"})
    run.cmd("install")
    run.cmd("ci")
    run.write("project/package.json", {})
    run.cmd("install", label="install nameless")


@scenario
def frozen(run, r):
    basics(r)
    run.write("project/package.json", app({"leaf": "^1.0.0"}))
    run.cmd("ci", label="ci without lockfile")
    run.cmd("install", "--frozen-lockfile", label="frozen without lockfile")
    run.cmd("install")
    run.write("project/package.json", app({"leaf": "^1.1.0"}))
    run.cmd("ci", label="ci after range change")
    run.write("project/package.json", app({"leaf": "^1.0.0", "mid": "1"}))
    run.cmd("install", "--frozen-lockfile", label="frozen after add")
    run.write("project/package.json", app({"leaf": "^1.0.0"}, description="changed"))
    run.cmd("ci", label="ci after unrelated change")
    run.write("project/sjs.lock", "{ not a lockfile")
    run.cmd("install", label="install with broken lockfile")
    run.cmd("ci", label="ci with broken lockfile")


@scenario
def add_remove(run, r):
    basics(r)
    run.write("project/package.json", '{\n  "name": "app",\n  "version": "1.0.0"\n}\n')
    run.cmd("add", "leaf")
    run.cmd("add", "mid@^1.0.0", "-D")
    run.cmd("add", "-E", "single")
    run.cmd("add", "-O", "multi@1.0.0")
    run.cmd("add", "leaf@1.0.0", label="add over existing")
    run.cmd("add", "@scope/tool@latest")
    run.cmd("add", "leaf@^2", "--save-dev", label="add moves group")
    run.cmd("remove", "mid")
    run.cmd("rm", "single", "multi")
    run.cmd("remove", "nothere")
    run.cmd("uninstall", "leaf", "@scope/tool")
    run.cmd("add")
    run.cmd("remove")
    run.cmd("add", "missing-package")
    run.cmd("add", "leaf@^9")
    run.cmd("add", "leaf@nosuchtag")
    run.cmd("add", "Bad Name")


@scenario
def add_formats(run, r):
    basics(r)
    run.write("project/package.json", '{"name":"app","dependencies":{"mid":"^1.0.0"},\n\t"scripts": { "x": "y" }}')
    run.cmd("add", "leaf")
    run.cmd("add", "-D", "single")
    run.cmd("remove", "mid")
    run.cmd("remove", "leaf")
    run.write("project/package.json", '{\n    "name": "app",\n    "devDependencies": {\n        "zeta": "1"\n    }\n}')
    r.publish("zeta", "1.0.0")
    r.publish("alpha", "1.0.0")
    run.cmd("add", "-D", "alpha")
    run.cmd("add", "leaf", "alpha")


@scenario
def update(run, r):
    basics(r)
    r.publish("pinned", "1.0.0")
    run.write("project/package.json", app({"leaf": "^1.0.0", "mid": "^1.0.0", "pinned": "1.0.0"}))
    run.cmd("install")
    r.publish("leaf", "1.2.0")
    r.publish("mid", "1.1.0", {"dependencies": {"leaf": "^1.0.0"}})
    r.publish("pinned", "1.0.1")
    run.cmd("install", label="install within freshness")
    run.age()
    run.cmd("install", label="install after freshness, lock holds")
    run.cmd("update", "leaf")
    run.cmd("update")
    run.cmd("up", "nothere")
    r.publish("leaf", "1.3.0")
    run.cmd("upgrade", "mid", "leaf")
    run.age()
    run.cmd("update", label="update with nothing new")


@scenario
def tags_and_ranges(run, r):
    r.publish("pkg", "1.0.0")
    r.publish("pkg", "1.5.0")
    r.publish("pkg", "2.0.0-beta.1", tag="next")
    r.publish("pkg", "2.0.0-beta.2", tag="next")
    r.publish("pkg", "1.9.0", tag=None)
    r.publish("old", "0.1.0")
    r.publish("old", "0.1.5")
    r.publish("old", "0.2.0")
    r.publish("other", "3.1.4")
    run.write("project/package.json", app({"pkg": "*", "old": "~0.1.0"}))
    run.cmd("install")
    run.write("project/package.json", app({"pkg": "next", "old": "^0.1.0"}))
    run.cmd("install", label="tag next")
    run.write("project/package.json", app({"pkg": ">=1.0.0 <1.9.0 || 2.0.0-beta.1", "old": "0.x", "alias": "npm:other@^3"}))
    run.cmd("install", label="complex range and alias")
    run.write("project/package.json", app({"pkg": "1.9", "old": "latest", "a2": "npm:pkg@1.0.0", "a3": "npm:pkg"}))
    run.cmd("install", label="x range, latest, two aliases")
    run.write("project/package.json", app({"pkg": "^3"}))
    run.cmd("install", label="no version")
    run.write("project/package.json", app({"pkg": "nosuch"}))
    run.cmd("install", label="no tag")
    run.write("project/package.json", app({"ghost": "1"}))
    run.cmd("install", label="no package")
    run.write("project/package.json", app({"pkg": ""}))
    run.cmd("install", label="empty range")
    run.write("project/package.json", app({"pkg": "=1.5.0", "old": "v0.2.0"}))
    run.cmd("install", label="equals and v")


@scenario
def dedupe(run, r):
    r.publish("shared", "1.0.0")
    r.publish("shared", "1.4.0")
    r.publish("shared", "2.0.0")
    r.publish("a", "1.0.0", {"dependencies": {"shared": "^1.0.0"}})
    r.publish("b", "1.0.0", {"dependencies": {"shared": "~1.0.0"}})
    r.publish("c", "1.0.0", {"dependencies": {"shared": ">=1"}})
    r.publish("d", "1.0.0", {"dependencies": {"shared": "1.4.0", "c": "*"}})
    run.write("project/package.json", app({"a": "*", "b": "*", "c": "*", "d": "*"}))
    run.cmd("install")
    run.write("project/package.json", app({"a": "*", "b": "*", "c": "*", "d": "*", "shared": "^2"}))
    run.cmd("install", label="direct newer")
    run.write("project/package.json", app({"c": "*", "shared": "1.0.0"}))
    run.cmd("install", label="direct exact older")
    r.publish("cyc1", "1.0.0", {"dependencies": {"cyc2": "*"}})
    r.publish("cyc2", "1.0.0", {"dependencies": {"cyc1": "*"}})
    run.write("project/package.json", app({"cyc1": "*"}))
    run.cmd("install", label="cycle")


@scenario
def peers(run, r):
    r.publish("host", "1.0.0")
    r.publish("host", "2.0.0")
    r.publish("host", "2.1.0")
    r.publish("plugin", "1.0.0", {"peerDependencies": {"host": ">=1"}})
    r.publish("wrapper", "1.0.0", {"dependencies": {"plugin": "*"}, "peerDependencies": {"host": "*"}})
    r.publish("needs2", "1.0.0", {"dependencies": {"host": "^2.0.0", "plugin": "*"}})
    r.publish("lonely", "1.0.0", {"peerDependencies": {"host": "^1"}})
    r.publish("opt", "1.0.0", {"peerDependencies": {"host": "*", "extra": "*"},
                               "peerDependenciesMeta": {"extra": {"optional": True}}})
    r.publish("extra", "1.0.0")
    run.write("project/package.json", app({"host": "1.0.0", "plugin": "*"}))
    run.cmd("install")
    run.write("project/package.json", app({"host": "1.0.0", "plugin": "*", "needs2": "*"}))
    run.cmd("install", label="same plugin, two hosts")
    run.write("project/package.json", app({"host": "1.0.0", "wrapper": "*", "needs2": "*"}))
    run.cmd("install", label="peer through wrapper")
    run.write("project/package.json", app({"lonely": "*"}))
    run.cmd("install", label="peer nothing provides")
    run.write("project/package.json", app({"opt": "*", "host": "2"}))
    run.cmd("install", label="optional peer left out")
    run.write("project/package.json", app({"opt": "*", "host": "2", "extra": "*"}))
    run.cmd("install", label="optional peer provided")
    run.write("project/package.json", app({"plugin": "*", "host": "^2"}, devDependencies={"lonely": "*"}))
    run.cmd("install", label="peer range the provider does not satisfy")


@scenario
def peers_nested(run, r):
    # A package that is its own descendant's peer, and peers of peers.
    r.publish("core", "1.0.0", {"dependencies": {"helper": "*"}})
    r.publish("core", "2.0.0", {"dependencies": {"helper": "*"}})
    r.publish("helper", "1.0.0", {"peerDependencies": {"core": "*"}})
    r.publish("react", "17.0.0")
    r.publish("react", "18.0.0")
    r.publish("react-dom", "17.0.0", {"peerDependencies": {"react": "17.0.0"}})
    r.publish("react-dom", "18.0.0", {"peerDependencies": {"react": "18.0.0"}})
    r.publish("ui", "1.0.0", {"peerDependencies": {"react": "*", "react-dom": "*"}})
    r.publish("kit", "1.0.0", {"dependencies": {"ui": "*"}, "peerDependencies": {"react": "*", "react-dom": "*"}})
    r.publish("legacy", "1.0.0", {"dependencies": {"react": "17.0.0", "react-dom": "17.0.0", "kit": "*"}})
    r.publish("deep", "1.0.0", {"dependencies": {"legacy": "*", "kit": "*"}, "peerDependencies": {"react": "*"}})
    run.write("project/package.json", app({"core": "1"}))
    run.cmd("install", label="self peer")
    run.write("project/package.json", app({"core": "1", "helper": "*"}))
    run.cmd("install", label="self peer and direct")
    run.write("project/package.json", app({"react": "18.0.0", "react-dom": "18.0.0", "kit": "*"}))
    run.cmd("install", label="peer of peer")
    run.write("project/package.json", app({"react": "18.0.0", "react-dom": "18.0.0", "kit": "*", "legacy": "*"}))
    run.cmd("install", label="two contexts of a chain")
    run.write("project/package.json", app({"react": "18.0.0", "react-dom": "18.0.0", "deep": "*"}))
    run.cmd("install", label="contexts below a peer")
    run.write("project/package.json", app({"react": "18.0.0", "ui": "*"}))
    run.cmd("install", label="one peer missing")
    run.cmd("ci", label="ci of peers")


@scenario
def optional_and_platform(run, r):
    r.publish("native-linux-x64", "1.0.0", {"os": ["linux"], "cpu": ["x64"]})
    r.publish("native-darwin-arm64", "1.0.0", {"os": ["darwin"], "cpu": ["arm64"], "dependencies": {"only-mac": "*"}})
    r.publish("native-win", "1.0.0", {"os": ["win32"]})
    r.publish("native-musl", "1.0.0", {"os": ["linux"], "libc": ["musl"]})
    r.publish("native-glibc", "1.0.0", {"os": ["linux"], "libc": ["glibc"]})
    r.publish("not-win", "1.0.0", {"os": ["!win32"]})
    r.publish("only-mac", "1.0.0")
    r.publish("native", "1.0.0", {"optionalDependencies": {
        "native-linux-x64": "1.0.0", "native-darwin-arm64": "1.0.0", "native-win": "1.0.0",
        "native-musl": "1.0.0", "native-glibc": "1.0.0", "not-win": "*"}})
    r.publish("soft", "1.0.0", {"optionalDependencies": {"ghost": "*", "native": "^5"}, "dependencies": {"native": "*"}})
    run.write("project/package.json", app({"native": "*"}))
    run.cmd("install")
    run.write("project/package.json", app({"soft": "*"}, optionalDependencies={"ghost2": "1", "native-win": "*"}))
    run.cmd("install", label="optional that does not exist")
    run.write("project/package.json", app({"native-win": "*"}))
    run.cmd("install", label="required package of another platform")
    run.write("project/package.json", app({"both": "1"}, optionalDependencies={"both": "2"}))
    r.publish("both", "1.0.0")
    r.publish("both", "2.0.0")
    run.cmd("install", label="optional replaces production")
    run.cmd("ci")


@scenario
def workspaces(run, r):
    basics(r)
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": ["packages/*", "apps/**", "!apps/legacy"],
                                       "dependencies": {"leaf": "^1.0.0"}})
    run.write("project/packages/lib/package.json", {"name": "lib", "version": "1.2.0", "dependencies": {"leaf": "^2.0.0"},
                                                     "bin": {"lib-cli": "cli.js"}})
    run.write("project/packages/lib/cli.js", "#!/bin/sh\necho lib\n", 0o755)
    run.write("project/packages/util/package.json", {"name": "@org/util", "version": "0.5.0", "dependencies": {"lib": "workspace:*"}})
    run.write("project/apps/web/package.json", {"name": "web", "version": "1.0.0", "dependencies": {
        "lib": "workspace:^", "@org/util": "workspace:~", "mid": "*", "renamed": "workspace:lib@*"},
        "devDependencies": {"single": "*"}})
    run.write("project/apps/deep/nested/package.json", {"name": "nested", "version": "0.0.1", "dependencies": {"lib": "workspace:^1.0.0"}})
    run.write("project/apps/legacy/package.json", {"name": "legacy", "dependencies": {"ghost": "*"}})
    run.write("project/packages/notapackage/readme.txt", "nothing")
    run.cmd("install")
    run.cmd("install", label="again")
    run.cmd("install", cwd="project/apps/web", label="install from a member")
    run.cmd("ci", cwd="project/packages/lib", label="ci from a member")
    run.cmd("add", "single", cwd="project/packages/lib", label="add in member")
    run.cmd("add", "multi", "--filter", "web", label="add with filter")
    run.cmd("add", "single", "-w", cwd="project/apps/web", label="add at root")
    run.cmd("remove", "mid", "-F", "web", label="remove with filter")
    run.cmd("add", "lib@workspace:*", "--filter", "nested", label="add workspace dependency")
    run.cmd("add", "leaf", "--filter", "nothere", label="filter unknown")
    run.cmd("add", "leaf", "--filter", "web", "--filter", "lib", label="two filters")
    run.write("project/apps/web/package.json", {"name": "web", "version": "1.0.0", "dependencies": {"lib": "workspace:^3"}})
    run.cmd("install", label="workspace range not satisfied")
    run.write("project/apps/web/package.json", {"name": "web", "version": "1.0.0", "dependencies": {"nope": "workspace:*"}})
    run.cmd("install", label="workspace name unknown")
    run.write("project/apps/web/package.json", {"name": "lib", "version": "1.0.0"})
    run.cmd("install", label="duplicate name")


@scenario
def workspace_filter(run, r):
    basics(r)
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": {"packages": ["svc/*", "lib/*"]},
                                       "dependencies": {"single": "*"}})
    run.write("project/svc/api/package.json", {"name": "api", "version": "1.0.0", "dependencies": {"shared": "workspace:*", "mid": "*"}})
    run.write("project/svc/web/package.json", {"name": "web", "version": "1.0.0", "dependencies": {"multi": "*"}})
    run.write("project/lib/shared/package.json", {"name": "shared", "version": "1.0.0", "dependencies": {"leaf": "2", "base": "workspace:*"}})
    run.write("project/lib/base/package.json", {"name": "base", "version": "1.0.0", "dependencies": {"@scope/tool": "*"}})
    run.cmd("install", "--filter", "api")
    run.cmd("install", "--filter", "api...", label="filter with dependencies")
    run.cmd("install", "-F", "web", "-F", "base", label="two filters")
    run.cmd("install", label="everything")
    run.remove("project/node_modules")
    run.remove("project/svc/api/node_modules")
    run.remove("project/svc/web/node_modules")
    run.remove("project/lib/shared/node_modules")
    run.remove("project/lib/base/node_modules")
    run.cmd("ci", "--filter", "web", label="ci filter")
    run.cmd("install", "--filter", "nothere", label="unknown filter")
    run.cmd("install", "--filter", "root", label="filter root")
    run.cmd("install", "--filter", label="filter without name")


@scenario
def catalogs(run, r):
    basics(r)
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": ["p/*"],
                                       "catalog": {"leaf": "^1.0.0"}, "catalogs": {"next": {"leaf": "^2.0.0", "mid": "*"}},
                                       "dependencies": {"leaf": "catalog:"}})
    run.write("project/p/a/package.json", {"name": "a", "dependencies": {"leaf": "catalog:next", "mid": "catalog:next"}})
    run.write("project/p/b/package.json", {"name": "b", "dependencies": {"leaf": "catalog:default"}})
    run.cmd("install")
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": ["p/*"],
                                       "catalog": {"leaf": "1.0.0"}, "catalogs": {"next": {"leaf": "^2.0.0", "mid": "*"}},
                                       "dependencies": {"leaf": "catalog:"}})
    run.cmd("ci", label="ci after catalog change")
    run.cmd("install", label="install after catalog change")
    run.write("project/p/b/package.json", {"name": "b", "dependencies": {"single": "catalog:"}})
    run.cmd("install", label="no catalog entry")
    run.write("project/p/b/package.json", {"name": "b", "dependencies": {"leaf": "catalog:nothere"}})
    run.cmd("install", label="no such catalog")
    run.write("project/p/b/package.json", {"name": "b"})
    run.write("project/package.json", {"name": "root", "private": True,
                                       "workspaces": {"packages": ["p/*"], "catalog": {"leaf": "2.0.0"}, "catalogs": {"x": {"mid": "1"}}},
                                       "dependencies": {"leaf": "catalog:", "mid": "catalog:x"}})
    run.write("project/p/a/package.json", {"name": "a"})
    run.cmd("install", label="catalog under workspaces")


@scenario
def workspace_globs(run, r):
    for path in ("a/one", "a/two", "a/.hidden", "b/x/y", "b/x/z/w", "c1", "c2", "c10", "d-old", "d-new", "node_modules/fake", "e/node_modules/inner"):
        run.write("project/%s/package.json" % path, {"name": path.replace("/", "-").replace(".", "")})
    for label, patterns in (
        ("star", ["a/*"]),
        ("double star", ["b/**"]),
        ("question", ["c?"]),
        ("class", ["c[12]"]),
        ("braces", ["{c1,d-new}"]),
        ("negation", ["*", "!d-old", "!c*"]),
        ("exact", ["a/one", "c10"]),
        ("trailing slash", ["a/one/", "./c1"]),
        ("double star middle", ["**/x/*"]),
        ("everything", ["**"]),
        ("extglob", ["@(c1|c2)", "d-+(old|new)"]),
        ("brace range", ["c{1..2}"]),
        ("negated class", ["c[!1]", "a/[^o]*"]),
        ("missing", ["nothere/*"]),
    ):
        run.write("project/package.json", {"name": "root", "private": True, "workspaces": patterns})
        run.remove("project/sjs.lock")
        run.cmd("install", label=label)


@scenario
def scripts_run(run, r):
    basics(r)
    run.write("project/package.json", app({"@scope/tool": "*", "single": "*"}, scripts={
        "hello": "echo hello", "prehello": "echo before", "posthello": "echo after",
        "args": "printf '%s|' start", "fail": "exit 7", "env": "echo $npm_lifecycle_event $npm_package_name $npm_package_version $INIT_CWD $npm_lifecycle_script",
        "agent": "echo $npm_config_user_agent | sed 's/[0-9][0-9.]*/N/g'",
        "json": "basename $npm_package_json", "bin": "tool from-script && single",
        "pwd": "pwd", "prefail2": "exit 3", "fail2": "echo not reached", "postok": "exit 4", "ok": "echo ok",
        "path": "echo $PATH | tr ':' '\\n' | head -3", "stdin": "cat"}))
    run.cmd("install")
    run.cmd("run")
    run.cmd("run", "hello")
    run.cmd("run-script", "hello")
    run.cmd("run", "args", "a b", "c", "--flag", "-x")
    run.cmd("run", "args", "--", "a", "--", "b")
    run.cmd("run", "fail")
    run.cmd("run", "fail2")
    run.cmd("run", "ok")
    run.cmd("run", "env")
    run.cmd("run", "agent")
    run.cmd("run", "json")
    run.cmd("run", "bin")
    run.cmd("run", "path")
    run.cmd("run", "stdin", stdin="from stdin\n")
    run.write("project/sub/file.txt", "x")
    run.cmd("run", "pwd", cwd="project/sub", label="run from a subdirectory")
    run.cmd("run", "env", cwd="project/sub", label="env from a subdirectory")
    run.cmd("run", "nothere")
    run.cmd("run", "--bogus", "hello")
    run.cmd("exec", "tool", "x", "y")
    run.cmd("exec", "single")
    run.cmd("exec", "echo", "plain", "command")
    run.cmd("exec", "sh", "-c", "exit 9")
    run.cmd("exec", "nosuchcommand")
    run.cmd("exec")
    run.cmd("exec", "--", "tool", "z")
    run.cmd("exec", "pwd", cwd="project/sub", label="exec from a subdirectory")
    run.write("project/package.json", app({}))
    run.cmd("run", label="run with no scripts")
    run.cmd("run", "hello", label="run with no scripts named")


@scenario
def scripts_workspace(run, r):
    basics(r)
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": ["p/*"],
                                       "scripts": {"build": "echo root build", "only-root": "echo root"}, "dependencies": {"single": "*"}})
    run.write("project/p/a/package.json", {"name": "a", "version": "1.0.0", "dependencies": {"b": "workspace:*", "@scope/tool": "*"},
                                           "scripts": {"build": "echo a build $PWD | sed 's|.*/p/|p/|'", "test": "tool a-test"}})
    run.write("project/p/b/package.json", {"name": "b", "version": "1.0.0", "dependencies": {"c": "workspace:*"},
                                           "scripts": {"build": "echo b build", "test": "exit 5"}})
    run.write("project/p/c/package.json", {"name": "c", "version": "1.0.0", "scripts": {"build": "echo c build", "lint": "single"}})
    run.write("project/p/d/package.json", {"name": "d", "version": "1.0.0"})
    run.cmd("install")
    run.cmd("run", "-r", "build")
    run.cmd("run", "--recursive", "test")
    run.cmd("run", "-r", "lint")
    run.cmd("run", "-r", "nothere")
    run.cmd("run", "-r")
    run.cmd("run", "build", cwd="project/p/a", label="run in member")
    run.cmd("run", "--filter", "c", "build")
    run.cmd("run", "-F", "a", "test")
    run.cmd("run", "-w", "only-root", cwd="project/p/a", label="run at root from member")
    run.cmd("run", "only-root", cwd="project/p/a", label="root script from member")
    run.cmd("run", "--filter", "nothere", "build")
    run.cmd("exec", "--filter", "a", "tool", "via-exec")
    run.cmd("exec", "single", cwd="project/p/d", label="exec root command from member")
    run.cmd("run", "-r", "build", cwd="project/p/b", label="recursive from member")
    run.cmd("run", "lint", "-r", label="recursive after name")
    run.cmd("run", "-r", "build", "--", "extra", label="recursive with arguments")


@scenario
def lifecycle(run, r):
    r.publish("builder", "1.0.0", {"scripts": {"preinstall": "echo pre >> log", "install": "echo $npm_lifecycle_event $npm_package_name $npm_package_version >> log",
                                               "postinstall": "echo post >> log; basename $INIT_CWD >> log"}})
    r.publish("builder", "2.0.0", {"scripts": {"postinstall": "echo two > log"}})
    r.publish("quiet", "1.0.0", {"scripts": {"postinstall": "echo quiet > log"}})
    r.publish("denied", "1.0.0", {"scripts": {"install": "echo denied > log"}})
    r.publish("breaks", "1.0.0", {"scripts": {"install": "echo out; echo err >&2; exit 3"}})
    r.publish("usesdep", "1.0.0", {"dependencies": {"builder": "1"}, "scripts": {"install": "cat ../builder/log > seen; helper-cmd >> seen"},
                                   "devDependencies": {"ignored": "*"}})
    r.publish("gyp", "1.0.0", {}, {"binding.gyp": "{}"})
    r.publish("prepare-only", "1.0.0", {"scripts": {"prepare": "echo prepared > log", "test": "x"}})
    r.publish("helper", "1.0.0", {"bin": {"helper-cmd": "h.js"}}, {"h.js": "#!/bin/sh\necho helper ran\n"})
    run.write("project/package.json", app({"builder": "1", "quiet": "*", "denied": "*", "prepare-only": "*"}))
    run.cmd("install", label="nothing allowed")
    run.write("project/package.json", app({"builder": "1", "quiet": "*", "denied": "*", "prepare-only": "*"},
                                          allowBuilds={"builder": True, "denied": False}))
    run.cmd("install", label="one allowed, one denied")
    run.sh("cat node_modules/builder/log; ls node_modules/quiet node_modules/denied")
    run.cmd("install", label="again, built once")
    run.write("project/package.json", app({"builder": "2", "quiet": "*"}, allowBuilds={"builder@1.0.0": True, "quiet@1.0.0": True}))
    run.cmd("install", label="version rule")
    run.sh("cat node_modules/quiet/log; ls node_modules/builder")
    run.write("project/package.json", app({"usesdep": "*", "helper": "*"}, allowBuilds={"usesdep": True, "builder": True}))
    run.cmd("install", label="order and commands")
    run.sh("cat node_modules/usesdep/seen")
    run.write("project/package.json", app({"breaks": "*", "quiet": "*"}, allowBuilds={"breaks": True}))
    run.cmd("install", label="failing script")
    run.cmd("install", label="failing script again")
    run.write("project/package.json", app({"gyp": "*"}, allowBuilds={"gyp": True}))
    run.cmd("install", label="binding.gyp without node-gyp")
    run.write("tools/node-gyp", "#!/bin/sh\necho gyp \"$@\" > built.txt\n", 0o755)
    run.cmd("install", label="binding.gyp with node-gyp")
    run.sh("cat node_modules/gyp/built.txt")
    run.write("project/package.json", app({"gyp": "*"}))
    run.cmd("install", label="binding.gyp not allowed")


@scenario
def lifecycle_project(run, r):
    basics(r)
    run.write("project/package.json", {"name": "root", "private": True, "workspaces": ["p/*"], "dependencies": {"single": "*"},
                                       "scripts": {"preinstall": "echo root preinstall", "install": "echo root install",
                                                   "postinstall": "echo root postinstall; single", "prepare": "echo root prepare $npm_lifecycle_event",
                                                   "prepublish": "echo never"}})
    run.write("project/p/a/package.json", {"name": "a", "dependencies": {"b": "workspace:*"}, "scripts": {"postinstall": "echo a postinstall", "prepare": "echo a prepare"}})
    run.write("project/p/b/package.json", {"name": "b", "scripts": {"install": "echo b install"}})
    run.cmd("install")
    run.cmd("install", label="again")
    run.cmd("ci")
    run.cmd("add", "leaf", label="add runs hooks")
    run.cmd("install", "--filter", "a", label="filtered")
    run.write("project/p/b/package.json", {"name": "b", "scripts": {"install": "echo b fails; exit 2"}})
    run.cmd("install", label="project hook fails")
    run.cmd("install", "--ignore-scripts", label="ignore scripts")
    run.write("home/.npmrc", "registry=<registry>/\nignore-scripts=true\n")
    run.cmd("install", label="ignore scripts in npmrc")


@scenario
def sources_tarball(run, r):
    basics(r)
    pad = tarball({"package.json": '{"name":"pad","version":"1.0.0","dependencies":{"leaf":"^1.0.0"},"bin":{"pad":"pad.js"}}', "pad.js": "#!/bin/sh\necho pad\n"})
    r.files["/files/pad-1.0.0.tgz"] = pad
    odd = tarball({"package.json": '{"name":"@odd/name","version":"0.0.1"}'}, prefix="whatever-dir")
    run.write("project/vendor/odd.tgz", odd)
    run.write("project/vendor/pad.tgz", pad)
    run.write("project/package.json", app({"pad": "<registry>/files/pad-1.0.0.tgz"}))
    run.cmd("install", label="remote tarball")
    run.cmd("install", label="again")
    run.remove("project/node_modules")
    run.cmd("ci")
    run.write("project/package.json", app({"pad": "file:vendor/pad.tgz", "other": "file:./vendor/odd.tgz"}))
    run.cmd("install", label="file tarballs")
    run.sh("ls node_modules node_modules/.sjs; ./node_modules/.bin/pad")
    run.write("project/package.json", app({}))
    run.cmd("add", "<registry>/files/pad-1.0.0.tgz".replace("<registry>/", r.url), label="add remote tarball")
    run.cmd("add", "file:vendor/odd.tgz", label="add file tarball")
    run.cmd("add", "named@file:vendor/pad.tgz", label="add named file tarball")
    run.cmd("remove", "pad")
    run.write("project/package.json", app({"gone": "file:vendor/nothere.tgz"}))
    run.cmd("install", label="missing file")
    run.write("project/package.json", app({"gone": r.url + "files/nothere.tgz"}))
    run.cmd("install", label="missing remote")
    run.write("project/vendor/bad.tgz", "not a tarball")
    run.write("project/package.json", app({"bad": "file:vendor/bad.tgz"}))
    run.cmd("install", label="broken tarball")
    r.publish("usesfile", "1.0.0", {"dependencies": {"x": "file:../x"}})
    run.write("project/package.json", app({"usesfile": "*"}))
    run.cmd("install", label="file from a registry package")


@scenario
def sources_directory(run, r):
    basics(r)
    run.write("outside/pad/package.json", {"name": "pad", "version": "1.0.0", "dependencies": {"leaf": "^1.0.0"}, "bin": {"pad": "pad.sh"},
                                           "devDependencies": {"ghost": "*"}})
    run.write("outside/pad/pad.sh", "#!/bin/sh\necho pad\n", 0o755)
    run.write("outside/pad/lib/a.js", "a")
    run.write("outside/pad/node_modules/junk/index.js", "junk")
    run.write("outside/pad/.git/HEAD", "ref")
    run.write("outside/linked/package.json", {"name": "linked", "version": "3.0.0", "dependencies": {"ghost": "*"}, "bin": "l.sh"})
    run.write("outside/linked/l.sh", "#!/bin/sh\necho linked\n", 0o755)
    run.write("project/package.json", app({"pad": "file:../outside/pad", "linked": "link:../outside/linked"}))
    run.cmd("install")
    run.cmd("install", label="again")
    run.cmd("ci")
    run.write("outside/pad/lib/a.js", "changed")
    run.cmd("ci", label="ci after the directory changed")
    run.cmd("install", label="install after the directory changed")
    run.sh("cat node_modules/pad/lib/a.js; ls -a node_modules/pad; ./node_modules/.bin/pad; ./node_modules/.bin/linked")
    run.write("project/package.json", app({}))
    run.cmd("add", "file:../outside/pad", label="add directory")
    run.cmd("add", "link:../outside/linked", label="add link")
    run.cmd("add", "alias@link:../outside/linked", label="add named link")
    run.write("project/package.json", app({"gone": "file:../outside/nothere"}))
    run.cmd("install", label="missing directory")
    run.write("project/package.json", app({"gone": "link:../outside/nothere"}))
    run.cmd("install", label="missing link")
    run.write("project/package.json", {"name": "root", "workspaces": ["w/*"]})
    run.write("project/w/m/package.json", {"name": "m", "dependencies": {"pad": "file:../../../outside/pad", "l": "link:../../../outside/linked"}})
    run.remove("project/sjs.lock")
    run.cmd("install", label="paths from a member")


@scenario
def dlx(run, r):
    basics(r)
    r.publish("create-thing", "1.0.0", {"bin": {"create-thing": "c.js"}}, {"c.js": "#!/bin/sh\necho created \"$@\" in $(basename $PWD)\n"})
    r.publish("nobin", "1.0.0")
    r.publish("scripted", "1.0.0", {"bin": "s.js", "scripts": {"postinstall": "echo ran > log"}}, {"s.js": "#!/bin/sh\nls $(dirname $0)\n"})
    run.cmd("dlx", "create-thing", "a", "--b", cwd="outside")
    run.cmd("dlx", "create-thing@1.0.0", cwd="outside", label="exact")
    run.cmd("dlx", "create-thing@1.0.0", "again", cwd="outside", label="exact again")
    r.publish("create-thing", "1.1.0", {"bin": {"create-thing": "c.js"}}, {"c.js": "#!/bin/sh\necho created new \"$@\"\n"})
    run.age()
    run.cmd("dlx", "create-thing", cwd="outside", label="latest moved")
    run.cmd("dlx", "single", cwd="outside")
    run.cmd("dlx", "@scope/tool", "x", cwd="outside")
    run.cmd("dlx", "multi", cwd="outside", label="two commands, none named like it")
    run.cmd("dlx", "nobin", cwd="outside")
    run.cmd("dlx", "ghost", cwd="outside")
    run.cmd("dlx", "scripted", cwd="outside")
    run.cmd("dlx", cwd="outside", label="dlx alone")
    run.cmd("dlx", "create-thing@^9", cwd="outside", label="no version")


@scenario
def errors(run, r):
    basics(r)
    run.cmd("install", label="no package.json")
    run.cmd("install", cwd="outside", label="no package.json outside")
    run.write("project/package.json", "{ broken")
    run.cmd("install", label="broken package.json")
    run.write("project/package.json", "[]")
    run.cmd("install", label="array package.json")
    run.write("project/package.json", app({"leaf": "1"}))
    run.cmd("install", "--bogus")
    run.cmd("install", "leaf", label="install with a name")
    run.cmd("ci", "leaf", label="ci with a name")
    run.cmd("bogus")
    run.cmd("update", "--frozen-lockfile")
    run.cmd("add", "leaf", "--frozen-lockfile")
    run.write("project/package.json", app({"leaf": 5}))
    run.cmd("install", label="number range")
    run.write("project/package.json", app({"leaf": "1"}, name=5))
    run.cmd("install", label="number name")
    run.write("project/package.json", app({"leaf": "git+ssh://example.com/x.git"}))
    run.cmd("install", label="unsupported host")
    run.write("project/package.json", app({"leaf": "1"}))
    r.broken.add("/leaf")
    run.cmd("install", label="registry error")
    r.broken.clear()
    r.publish("corrupt", "1.0.0", corrupt=True)
    run.write("project/package.json", app({"corrupt": "1"}))
    run.cmd("install", label="integrity mismatch")
    r.publish("nosum", "1.0.0", dist={"integrity": None})
    r.publish("nodigest", "1.0.0", dist={"integrity": None, "shasum": None})
    run.write("project/package.json", app({"nosum": "1"}))
    run.cmd("install", label="shasum only")
    run.write("project/package.json", app({"nodigest": "1"}))
    run.cmd("install", label="no digest")
    r.publish("lost", "1.0.0")
    del r.files["/lost/-/lost-1.0.0.tgz"]
    run.write("project/package.json", app({"lost": "1"}))
    run.cmd("install", label="tarball 404")
    run.write("project/node_modules/stray.txt", "mine")
    run.write("project/package.json", app({"leaf": "1"}))
    run.cmd("install", label="foreign file in node_modules")
    run.sh("ls -a node_modules")


@scenario
def unmanaged_modules(run, r):
    basics(r)
    run.write("project/node_modules/other/package.json", {"name": "other", "version": "9.9.9"})
    run.write("project/package.json", app({"leaf": "1"}))
    run.cmd("install")
    run.sh("ls -a node_modules")


@scenario
def npmrc(run, r):
    basics(r)
    r.publish("@private/pkg", "1.0.0", {"dependencies": {"leaf": "1"}})
    r.tokens["/@private"] = "secret"
    run.write("project/package.json", app({"@private/pkg": "*"}))
    run.cmd("install", label="no token")
    run.write("project/.npmrc", "//127.0.0.1:%d/:_authToken=secret\n" % r.port)
    run.cmd("install", label="token in project")
    run.remove("project/.npmrc")
    run.remove("project/node_modules")
    run.remove("project/sjs.lock")
    run.remove("store")
    run.write("home/.npmrc", "registry=http://127.0.0.1:1/\n@private:registry=<registry>/\n//127.0.0.1:%d/:_authToken=${TOKEN}\n" % r.port)
    run.write("project/package.json", app({"@private/pkg": "*"}))
    run.cmd("install", env={"TOKEN": "secret"}, label="scoped registry, default unreachable")
    run.write("home/.npmrc", "registry=<registry>\nsave-exact=true\n//127.0.0.1:%d/:_authToken=secret\n" % r.port)
    run.cmd("add", "single", label="save-exact from npmrc")
    run.write("project/sub/.npmrc", "registry=http://127.0.0.1:1/\n")
    run.write("project/sub/x", "")
    run.remove("store")
    run.cmd("update", cwd="project/sub", label="npmrc of the working directory")


@scenario
def offline_reuse(run, r):
    basics(r)
    run.write("project/package.json", app({"mid": "*", "@scope/tool": "*"}))
    run.cmd("install")
    run.remove("project/node_modules")
    run.remove("project/sjs.lock")
    run.cmd("install", label="store has everything")
    run.remove("project/node_modules")
    run.age()
    run.cmd("install", label="lock holds, nothing asked")
    run.remove("project/sjs.lock")
    run.remove("project/node_modules")
    run.cmd("install", label="documents revalidated")
    run.write("project2/package.json", app({"mid": "*"}))
    run.cmd("install", cwd="project2", label="second project shares the store")
    run.sh("ls ../project2/node_modules; test $(stat -c %i ../project2/node_modules/mid/index.js) = $(stat -c %i node_modules/mid/index.js) && echo hardlinked")
