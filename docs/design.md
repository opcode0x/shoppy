# Design direction

Shoppy uses a light, list-first interface across web and native clients. The product reference points are the clear list hierarchy in [Things](https://culturedcode.com/things/features/) and the quieter navigation and action placement described in [Linear's interface refresh](https://linear.app/now/behind-the-latest-design-refresh). These inform layout choices; Shoppy uses its own icon, colors, and components.

## Shared language

`packages/shared/src/design.ts` defines the common palette, type scale, geometry, and motion timing. The web maps these to CSS variables; the native app adapts them through its design-system tokens.

Use the existing Shoppy app icon in both clients. Reserve green for primary actions, completion, selected state, and small contextual accents. Prefer white/light-neutral surfaces, thin dividers, and compact rows over decorative panels.

Use the platform system font. The normal scale is 14px secondary text, 16px body, 20px section title, and 28px page title, adapted for platform scaling. Default to regular and medium weights, with semibold titles. Avoid uppercase eyebrows, wide letter spacing, oversized promotional headings, and decorative copy inside task flows.

## Interaction

Web primitives come from shadcn/ui, with Radix behavior for dialogs, menus, and the navigation sheet. Native uses platform-appropriate React Native controls. Shared visuals do not require forcing DOM components into the native app.

Keep primary touch controls at least 44px. Keep long content inside the viewport, validation visible above action bars, and keyboard focus predictable. Dirty forms, slow saves, expired sessions, and failed optimistic changes are part of the design, not afterthoughts.

Use short 120–240ms transitions for entering content, opening/closing overlays, button feedback, and progress changes. Avoid constant decorative movement or long entrances. Honor reduced motion on the web and the native accessibility setting.

## Shopping flow

Quick add is the primary entry point. Detailed entry stays available for quantities, categories, notes, and links. Keep item progress visible, use counted All / To buy / Completed filters, and let people collapse completed items or archive them explicitly. A filtered empty state must explain its scope and provide a way back to all items. Search includes names, quantities, categories, and notes.

The lists overview supports ownership filters and alphabetical sorting. Keep list rows fully clickable, and preserve the original order by default. These choices follow [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) and the direct completion interaction in [Todoist](https://www.todoist.com/help/todoist/get-started/get-started-with-todoist-OgNNJR), adapted to shopping.
