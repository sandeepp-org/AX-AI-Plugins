# AX-AI-Plugins

The coding-CLI plugins (skills) the AX AI platform installs for its agents. One folder per plugin; the platform reads
each one through `aatmix/config/plugins.yaml` (`url` + `ref` + `paths`).

| Folder | What it is | Source |
|---|---|---|
| `ts-full-stack/` | TypeScript/JS full-stack house plugin: architecture, style, review and the develop-and-test skill set | Ours (history kept from `chandra-pangea/plugin-ax-ai-ts-full-stack`) |
| `figma-design/` | Figma design-system skills, from the branding guideline to production screens | Ours (history kept from `chandra-pangea/plugin-ax-ai-figma-design`) |
| `python-skills/` | Python best-practices skills | Copy of `fcakyon/claude-codex-settings` `v2.8.0` (`plugins/python-skills`), Apache-2.0 |
| `react-skills/` | React and React Native best-practices skills | Copy of `fcakyon/claude-codex-settings` `v2.8.0` (`plugins/react-skills`), Apache-2.0 |
| `flutter-skills/` | Dart and Flutter skills (25): tests, layout, routing, localization, architecture, static analysis | Skills of `flutter/agent-plugins` `1.0.7`, BSD-3-Clause |
| `cloud-infrastructure/` | Creating cloud infrastructure with provider-native templates: the `create-infrastructure` skill the platform's infrastructure step loads | Ours (the `ax-skills-cloud-deployment` skill, renamed) |

## Layout

- `ts-full-stack/` and `figma-design/` hold one folder per CLI: `claude/` (with `.claude-plugin/`) and `codex/` (with `.codex-plugin/`).
- `python-skills/`, `react-skills/`, `flutter-skills/` and `cloud-infrastructure/` are one folder for both CLIs.

## Rules the platform enforces

A plugin may not declare hooks or MCP servers and may not contain symbolic links.

## Third-party plugins

`python-skills/` and `react-skills/` are unmodified copies taken at commit `60b1a92e585f15236331e10c763bc6d3913a005b`
(tag `v2.8.0`) of https://github.com/fcakyon/claude-codex-settings, licensed under Apache-2.0. The licence text is in
each folder's `LICENSE`. To take a newer upstream version, replace the folder with the upstream one and update this note.

`flutter-skills/` holds the `skills/` folder, unmodified, of https://github.com/flutter/agent-plugins at commit
`ff6d472ee66dbed566c4500edee460c94fde0a02` (plugin version `1.0.7`), licensed under BSD-3-Clause (`flutter-skills/LICENSE`).
The upstream manifest declares the Dart MCP server (`dart mcp-server`), which a platform plugin may not do, so the
manifests here are our own and carry no MCP server; the upstream `rules/` folder is not copied. To take a newer upstream
version, replace `flutter-skills/skills/` with the upstream one and update this note.

## cloud-infrastructure

`cloud-infrastructure/skills/create-infrastructure/` is our `ax-skills-cloud-deployment` skill, made to run on the
platform. The source skill writes its documents as files under `deploy/`, which nobody sees on the platform (the run's
workspace is discarded). What differs from the source:

- the skill's name (`create-infrastructure`, the name the platform's infrastructure step looks up);
- the script paths (`<skill>/scripts/…` instead of a `.claude/skills/…` path);
- `references/aatmix-platform.md`, which gives every document its home on the platform (the setup report, the
  deployment plan, the gate questions, the saved plan's view, the recorded result), the plan file's shape, and which
  phases run in the infrastructure step;
- `templates/aatmix-plan-view.txt` and `templates/aatmix-result-message.txt`, the two texts the step writes, shaped to
  what the platform shows of them (the first 3,000 characters of a view, 2,000 of a result).
