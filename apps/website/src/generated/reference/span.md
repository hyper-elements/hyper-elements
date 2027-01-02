---
"title": "Span"
"group": "Inline"
"order": 23
"summary": "Styled text inside text; raised or lowered (superscript, subscript) with verticalAlign."
---

Styled text inside text; raised or lowered (superscript, subscript) with verticalAlign.

Holds: text; PageNumber, Span, Link, LineBreak, MergeTag.

Props:
- `attrs`: *attributes*. More attributes for it: a class, a `data-` attribute.

`style`:
- `color`: *color* (inherited, Typography)
- `fontFamily`: *fontFamily* (inherited, Typography)
- `fontSize`: a font size: a number of px, or in em or % of the text around it ("1.5em", "150%") (inherited, Typography). In px, or in em or % of the text around it ("1.5em"), which it follows. An Email writes it in px, worked out from that text's size, on phones too.
- `fontWeight`: *fontWeight* (inherited, Typography)
- `fontStyle`: one of "normal", "italic" (inherited, Typography)
- `letterSpacing`: a length (a number of px) (inherited, Typography)
- `textTransform`: one of "none", "uppercase", "lowercase", "capitalize" (inherited, Typography)
- `textDecoration`: one of "none", "underline", "line-through" (Typography)
- `backgroundColor`: *color* (Background)
- `lineHeight`: *lineHeight* (inherited, Typography). Raised or lowered, it has none of its own (it doesn't push its line apart) unless it sets one.
- `textShadow`: *textShadow* (Effects)
- `whiteSpace`: one of "normal", "pre-wrap" (Typography). "pre-wrap": its spaces, tabs and line breaks shown as written. An Email writes its spaces as non-breaking ones and its line breaks as <br>, which every client shows.
- `verticalAlign`: one of "baseline", "super", "sub" (Layout). "super": superscript (®, a footnote mark); "sub": subscript; as CSS vertical-align.

`style.mobile` (on phones): `fontSize`, `letterSpacing`, `lineHeight`.
