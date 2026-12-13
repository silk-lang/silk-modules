# Stylesheet fixtures

These files come from [Silk css-style at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/style/fixtures/stylesheets). See the [original fixture notes](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/style/fixtures/stylesheets/README.md) for reproduction instructions.

Tailwind CSS 4.3.5 generated both bundles. The large input used julia-script/t3code at 0080084c7109b0c0e9dff2904674b2ce75f76f2a. The smaller input used SilkUI’s sample page. Both retain their upstream license notices.

[Tests](../fixture_tests.vel) compile and decode the two bundles and plain CSS, then apply representative rules. The two HTML files supply the cascade and registration stylesheets. The 13 numeric color-mix expectations in the tests come from the recorded Chromium 151 JSON. This suite checks specific computed values and rule counts. It does not compare rendered pages.
