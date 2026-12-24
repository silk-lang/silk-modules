"""Helpers shared by the UI suites. Not a suite itself."""
import shutil

from harness import Skip

TREES = ("silk-ui", "lib", "loom")


def original_tree(ctx):
    """One copy of the Silk UI sources for every UI suite, so their builds
    share a single checkout-shaped tree with working path dependencies."""
    target = ctx.work.parent / "_ui-silk"
    ignore = shutil.ignore_patterns("build", "node_modules", ".cache", ".git", "target")
    for name in TREES:
        src = ctx.modules / name
        if not src.is_dir():
            raise Skip(f"{src} is missing from the original Silk checkout")
        if not (target / name).exists():
            partial = target / (name + ".partial")
            shutil.rmtree(partial, ignore_errors=True)
            shutil.copytree(src, partial, ignore=ignore, symlinks=True)
            partial.rename(target / name)
    return target


def original_program(ctx, package, binary):
    """Release build of a package inside the shared tree. Returns the path,
    or raises Skip with the compiler's message."""
    return ctx.original_build(original_tree(ctx) / package, binary)


def try_build(build, name):
    """Run a build step; turn a failure into a (name, reason) skip tuple."""
    try:
        return build(), None
    except Skip as reason:
        return None, (name, str(reason).splitlines()[0][:240])
