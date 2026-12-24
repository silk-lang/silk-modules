"""CSS layout and cascade outside the UI tree."""
TITLE = "CSS layout and cascade"
ABOUT = ("Standalone layout and cascade programs. Style and layout inside the UI tree are measured "
         "by the Silk UI tree and UI chat scene suites, which run the same CSS and layout code.")


def cases(ctx):
    yield ("first layout of grids and nested flex (layout/bench.silk)",
           "the Silk program replaces text with fixed measurements; the original Silk's css-layout first-layout "
           "bench lays out real text with fonts and prints a fragment digest, so the two do not "
           "do the same work. An original Silk driver with fixed measurements is still to be written")
    yield ("css-layout workload suite (lib/css task bench)",
           "Silk drives css-layout through JSON documents and its task runner; Silk has no JSON "
           "document front end for layout to replay them")
    yield ("responsive cascade of 2,048 links (css/bench.silk) and adopted sheets (css/adopted_bench.silk)",
           "no original Silk program runs this cascade outside the UI tree")
