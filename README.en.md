<p align="center"><img src="docs/media/banner.png" alt="DSH QoL Pack banner"></p>

<h1 align="center">DSH QoL Pack</h1>

<p align="center"><a href="README.md">中文</a> · <strong>English</strong></p>
<p align="center"><b>A plugin that fills in the everyday details of the official DeepSeek Harness desktop app.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT"></a>
  <img src="https://img.shields.io/badge/DeepSeek%20Harness-0.3%20%2F%200.4-4d6bfe?style=flat-square" alt="DeepSeek Harness 0.3 / 0.4">
  <img src="https://img.shields.io/badge/Platform-Windows-0078d4?style=flat-square" alt="Windows">
  <img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6?style=flat-square" alt="DSH plugin">
  <a href="https://doi.org/10.5281/zenodo.23600993"><img src="https://img.shields.io/badge/DOI-10.5281%2Fzenodo.23600993-4a6fa5?style=flat-square" alt="DOI 10.5281/zenodo.23600993"></a>
</p>

A plugin for the official DeepSeek Harness (DSH) desktop app. The name comes from the "Quality of Life" updates in games: no big new gameplay, just the small things done right.

This is an unofficial community project and is not affiliated with DeepSeek or Hangzhou DeepSeek.

## Where it comes from

The plugin grew out of [DeepSeekGUI](https://github.com/See-Sol-Lab/DeepSeekGUI), a community desktop workbench built on DSH. It added a local Git workbench, memory, a skill library, usage statistics, system notifications and a deep-sea glass skin on top of DSH, and merged every official update in full.

Since the official desktop app arrived, its direction has diverged from DeepSeekGUI's, and merging every official update by hand became more than one maintainer could keep up with. So DeepSeekGUI changed course:

- **No more full merges of official updates.** DeepSeekGUI only receives basic maintenance.
- **The features the official app doesn't have yet live on in this plugin**, installed into the official desktop app. DeepSeekGUI users who switch to the official app and add the QoL Pack get an experience close to DeepSeekGUI. Existing DeepSeekGUI users can run the [migration helper](https://github.com/See-Sol-Lab/DeepSeekGUI/releases/latest) to move over in one go.
- The plugin only touches what the official app opens to plugins and never patches official code, so it keeps working across official updates.

## Features

| Feature | Where | Default |
|---|---|---|
| Remove the sandbox Low integrity label automatically | Settings → QoL Pack → Sandbox | On |
| Repair workspace sandbox permissions automatically | Settings → QoL Pack → Sandbox | On |
| DeepSeekGUI skin | Everywhere; Settings → QoL Pack → Skin | On |
| Privacy and reporting switches | Settings → QoL Pack → Privacy | All four reports off |
| Workbench: Changes, Git, Project, Memory | Tabs beside the conversation | On |
| Project and global memory | Memory tab; Settings → Global memory | On |
| Archived sessions | Settings → Archived sessions; session menu | On |
| Local skill library | Settings → Skill; Project tab | On |
| Usage statistics | Settings → Usage | On |
| Smooth streaming text | Conversation | On |
| Git and PR tools | Tools for the assistant, shown as result cards | On; write actions need approval |
| In-app updates | Settings → QoL Pack → Version and updates | Checks on; you click to update |
| System notifications | Windows notifications | On |
| Vision hint | Context for the assistant | On |

[![The plugin page after installation: all 7 components running](docs/media/plugin-page.webp)](docs/media/plugin-page.webp)
*After installation: the QoL Pack on the official Plugins page, with all 7 components running.*

The two sandbox switches fix long-standing Windows issues in the official sandbox: workspaces permanently left with a Low integrity label (which breaks Electron, build tools and virtual environments for other tools too), and `SetNamedSecurityInfoW failed (Win32 5)` on every command when the workspace is on a drive other than C:.

If you turn on the official experimental plugin "Change requests and worktrees" on the Plugins page, its own changes view and code review take over: the Changes tab hides itself and the Git tab stops repeating recent commits, while the worktree list, upstream ahead/behind, remotes and this session's Git history stay. Turn the official plugin off and the Changes tab comes back.

The full description of every feature, with screenshots, is in the [Chinese README](README.md). The plugin's interface follows the language of the official app.

## Install and update

Fully quit the official desktop app (tray → Quit), then run the command below. `dsh` is at `resources\runtime\cli\bin\dsh.cmd` in the official app's install folder.

```bash
dsh plugin --profile desktop add https://github.com/See-Sol-Lab/DSH-QoL/releases/download/v1.3.2/see-sol-lab-dsh-qol-1.3.2.tgz
```

1.0.x has no in-app updates, so update with this command once. After that, one click under Settings → QoL Pack → Version and updates is enough.

1.1.0 removes Markdown export and the balance display, because the official app now has its own. The "Archived sessions" settings page was removed in 1.1.0 too; the official sidebar filter is awkward to use, so 1.2.0 brings it back.

## License

[MIT](LICENSE). Parts of the code come from DeepSeek Harness (MIT). Please credit the source when you cite or reuse it.
