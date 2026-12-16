---
"title": "MergeTag"
"group": "Inline"
"order": 26
"summary": "A value the sending service fills in (a name, a link), written in the service's own syntax. It takes a name or a tag."
---

A value the sending service fills in (a name, a link), written in the service's own syntax. It takes a name or a tag.

Holds: nothing.

Props:
- `name`: text. The value's name, written in the render's mergeTag syntax ({{name}} where it isn't set).
- `tag`: text, no markup. The tag in the sending service's own syntax, with its fallback or filters ({{ name | default: "friend" }}, *|FNAME|*, %%name%%): an Email writes it as it is, so it can't hold markup; other outputs write it as text.
- `label`: text. What an editor shows in its place ("First name"). Never written: the tag is.
- `sample`: text. An example of its value ("Ana"), for an editor or a preview to show. Never written: the tag is.
