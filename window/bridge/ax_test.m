// Exercise the AppKit objects as an accessibility client, using the public
// NSAccessibility protocol. Linked only into the native smoke executable.
#import <Cocoa/Cocoa.h>

uint32_t silk_test_accessibility(void) {
    for (NSWindow *window in NSApp.windows) {
        if (![window.title isEqualToString:@"Silk AppKit smoke"]) continue;
        NSArray *children = window.contentView.accessibilityChildren;
        if (children.count != 3) return 0;
        id<NSAccessibility> button = children[0];
        id<NSAccessibility> field = children[1];
        id<NSAccessibility> slider = children[2];
        if (![button.accessibilityRole isEqualToString:NSAccessibilityButtonRole] ||
            ![button.accessibilityLabel isEqualToString:@"Save"] ||
            ![button accessibilityPerformPress]) return 0;
        if (![field.accessibilityRole isEqualToString:NSAccessibilityTextFieldRole] ||
            ![field.accessibilityValue isEqual:@"before"] || !field.isAccessibilityFocused) return 0;
        field.accessibilityValue = @"日本";
        if (![slider.accessibilityRole isEqualToString:NSAccessibilitySliderRole] ||
            ![slider.accessibilityMinValue isEqual:@1] ||
            ![slider.accessibilityMaxValue isEqual:@5] ||
            ![slider.accessibilityValue isEqual:@2]) return 0;
        return [slider accessibilityPerformIncrement];
    }
    return 0;
}
