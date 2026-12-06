from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / "packages/design-tokens/tokens.json"
data = json.loads(source.read_text())

ts = (
    "// Generated from packages/design-tokens/tokens.json. Do not edit manually.\n"
    "export const designTokens = " +
    json.dumps(data, indent=2) +
    " as const;\n"
)
mobile = ROOT / "apps/mobile/src/theme/tokens.ts"
mobile.parent.mkdir(parents=True, exist_ok=True)
mobile.write_text(ts)

def kebab(value):
    import re
    return re.sub(r"([A-Z])", r"-\1", value).lower()

lines = [
    "/* Generated from packages/design-tokens/tokens.json. Do not edit manually. */",
    ":root {"
]
for group in ("colors", "spacing", "radii"):
    for key, value in data[group].items():
        css_group = {"colors":"color", "spacing":"space", "radii":"radius"}[group]
        suffix = "px" if group in ("spacing", "radii") else ""
        lines.append(f"  --krushik-{css_group}-{kebab(key)}: {value}{suffix};")

for key, value in data["typography"]["scale"].items():
    lines.append(f"  --krushik-font-{kebab(key)}: {value}px;")

for key, value in data["shadows"].items():
    lines.append(f"  --krushik-shadow-{kebab(key)}: {value};")

for key, value in data["breakpoints"].items():
    lines.append(f"  --krushik-breakpoint-{kebab(key)}: {value}px;")

lines.extend(["}", ""])
web = ROOT / "apps/web/src/app/design-tokens.css"
web.write_text("\n".join(lines))

print("Generated mobile and web tokens from canonical JSON.")
