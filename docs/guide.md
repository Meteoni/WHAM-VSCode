# WHAM user guide

Edit directory-based C++ sources, generate one standalone `.wh.cpp` per mod, and recover the entry and its local includes from that file alone. The extension includes a project sidebar, Git setup, configurable indentation, and Windhawk compiler integration.

## Install and start

1. In VS Code, run **Extensions: Install from VSIX…** and choose the WHAM `.vsix` file.
2. Open the **WHAM** activity-bar view. **Setup** offers a new project, an existing project, or recovery from one or more generated `.wh.cpp` files.
3. Apply the editor setup summary, customize it, or skip it. WHAM reuses your preferences and selects a single detected Windhawk installation automatically. Change these later under **Settings → Editor**.
4. **Open project after setup** is enabled by default and opens the folder in the current window, activating its editor configuration. You can clear this checkbox or disable `wham.openProjectAfterSetup` in VS Code settings. Install the extension for your chosen C++ language service if it is missing.

New projects get `src/`, `output/`, `windhawk-amalgamation.json`, and a Git repository when there is no enclosing repository. Ignore rules cover output, `.vscode/settings.json`, `.vscode/c_cpp_properties.json`, and `.clangd`. Moving the output directory in **Settings → Generation** adds a rule for the new folder. Source, portable rebuild configuration, `.clang-format`, extension recommendations, and `.gitignore` remain shareable. Existing ignore rules are preserved. **Create initial Git commit** is opt-in (default off, also configurable with `wham.createInitialCommit`). It applies to new or recovered projects only when WHAM creates the repository, after editor setup. The commit includes setup files and recovered sources; it excludes generated output and machine-specific settings. Existing repositories and staged changes are left alone. WHAM uses your configured Git identity and never pushes. If committing fails, the project still opens; check the WHAM log and commit from Source Control after fixing Git configuration. **Settings → Git** explains the policy, updates ignore rules for older projects, refreshes Git status, and opens Source Control.

**Open project** lists up to 15 recent project folders across VS Code sessions, with their paths, plus **Browse for a project folder…**. With no history, it goes directly to the folder picker. Missing folders/configurations are removed from the list. Existing WHAM projects open directly without editor setup, configuration review, or Git changes. The Active project dropdown uses the same recent-project list and Browse option as the picker in Setup. Select a project to open its folder, or Browse to choose another source folder.

Existing projects use their configuration if present. Opening a source folder without WHAM configuration creates the project layout and Git setup without an editor review step. Configure the compiler and indentation later under **Settings → Editor**. If there is no configuration, the default source directory is `src`; point **Settings → Generation** at existing source/include subdirectories as needed. Existing flat projects must place their mod sources in a source subdirectory; overlapping source and output roots are unsupported. Setup never moves existing sources automatically.

The **Project** screen shows the selected project, generation controls, and independent mods. Selecting a mod name opens its Details and Settings in the sidebar; see Windhawk integration below. Without a supported Windhawk UI bundle, WHAM shows parsed metadata, README text, and settings YAML instead. Warnings identify missing/duplicate metadata and malformed YAML in Problems. **Generate**, **Source**, and **Output** are visible; the **...** menu holds **Compare**, **Recover…**, and **Verify**. Hover over an action for a short explanation. Unsaved source edits update the preview. The folder icon beside **Active project** opens the selected project's folder in VS Code.

In the C++ editor, Windhawk metadata fields, README Markdown, and settings YAML receive syntax highlighting through an adaptation of Windhawk's own grammar. This works in source and generated `.wh.cpp` files without changing their C++ language mode or compiler integration. Colors follow your active theme; ordinary comments and strings keep normal C++ highlighting. Reload VS Code after upgrading to register the grammar.


## Windhawk integration

Select your installation in **Settings → Editor** or **Extension settings**.

**Extension settings** apply to every project on this computer. They're VS Code user settings, and edits made in the Settings editor take effect immediately:

| Setting | Sidebar field | Synced by Settings Sync |
|---|---|---|
| `wham.windhawkPath` | Windhawk installation | No |
| `wham.elevation` | Elevation method | No |
| `wham.gsudoPath` | Custom gsudo path | No |
| `wham.languageService` | Default C++ language service | Yes |

The elevation method is one choice for whichever installation is selected. Earlier versions kept these preferences in extension storage, with elevation saved per installation. On first start, WHAM copies them into the settings, using the selected installation's elevation method, and doesn't overwrite settings you've already set. WHAM uses the local core for metadata, Markdown/settings parsing, and baseline compiler flags. It retains its source locations for diagnostics and source navigation.

Each mod card keeps **Generate** and **Source** on the left, with **Compile** on the right. The **Enabled** switch sits beside the source-file count, and an amber tools icon appears beside the output status when compilation is needed. A muted question mark means WHAM cannot confirm the installed build’s source. Hover over the icons or output pill for their meaning. Compile regenerates saved source first and submits that fixed snapshot through `mod install --file -`. New local mods install disabled as `local@<id>`; existing builds preserve their enabled state. Generation remains independent and never installs a mod by itself. Edited output is protected and must be resolved before compilation.

Click a mod’s name to open its read-only Draft preview in the sidebar. Back returns to the list. Source and Output stay visible; the triangle opens More, containing Generate, Compare, Recover…, Verify, and Discard output edits when needed. The external-open glyph beside Refresh opens Windhawk so you can manage installed settings. The toolbar appears first while the content loads. A dot on Refresh indicates changed source. README images load from their original HTTPS URLs. Eligible Imgur and raw GitHub images fall back to Windhawk’s mirror if the original fails.

“Uncompiled” means the draft differs from the installed source. Compiling an enabled mod replaces its active build. If compilation fails, the previous build and its enabled switch remain available. Compiler diagnostics map back to original project files. Runtime state refreshes when VS Code regains focus.

## Authoring and generation

If each file is already a finished mod, set **Source directory** to its folder (for example, `mods`) and leave **Output directory** blank. Compile and Test build use the saved file directly. Verify checks that file, and the preview follows your edits. WHAM leaves includes untouched and adds no recovery footer. Existing outputs stay on disk when you clear the field.

```text
project/
  windhawk-amalgamation.json
  src/
    first.cpp
    shared.hpp
    tools/second.cpp
  output/
    first.wh.cpp
    tools/second.wh.cpp
```

Every matching `.cpp` is an independent mod. Only its explicitly included local files are bundled; sibling implementation files are not appended. A directly included `.cpp` works, but exclude it from entry discovery if it is not an independent mod. Each output keeps its entry's original Windhawk metadata at the beginning.

Generation runs after saves by default. Shared-header saves regenerate dependent entries, including references in inactive branches. External file changes use the same debounced project queue. Set generation to **Manual** to use the per-mod **Generate** or **Generate all** buttons instead. Generation reads saved contents; manual commands offer to save relevant dirty source documents.

Missing inputs or unsupported preprocessing produce Problems diagnostics and detailed logs while preserving previous outputs. Statuses are **current**, **stale**, **generating**, **pending** for unsaved sources, or **blocked** for edited output.

Output edits are protected. **Mod Details → Compare** opens the existing output against expected saved-source output. **Recover…** recovers edits into a new or selected project after preview and conflict resolution. **Discard output edits…** requires an explicit confirmation; unsaved output buffers must first be saved or reverted. The extension writes only changed bytes and rechecks source fingerprints before committing. When an entry is deleted, WHAM can identify and remove its unchanged output from the recovery footer even in a different VS Code workspace. Edited orphan outputs remain on disk.

Include boundaries use short readable comments, such as `// WHAM@5 begin 1: src/includes/test.h` and `// WHAM@5 end 1`. Exact original directives and padding details are stored in a foldable recovery section at the end. Its lines stay within 120 characters, including long directives and configuration strings. Empty padding fields are omitted. Keep boundaries, synthetic guards, and the footer intact when editing an output. WHAM 1.7.0 reads v1 through [v5](format-v5.md); older WHAM versions cannot recover v5. Regenerating unchanged older output upgrades it to v5.

## Project configuration

Set `"outputDirectory": null` for finished mods. Omitting the field defaults to `"output"`. An empty string is invalid. The default `**/*.cpp` glob includes `.wh.cpp` files.

```json
{
  "formatVersion": 1,
  "sourceDirectory": "src",
  "outputDirectory": "output",
  "entries": ["**/*.cpp"],
  "exclude": [],
  "includeDirectories": ["src"],
  "externalIncludes": [],
  "inlineAngleIncludes": false
}
```

Entry and exclusion globs are relative to `sourceDirectory`. Other directories are relative to the project root and must use portable forward-slash paths. Quoted includes search the including file's directory first, then configured include directories in order. There is no basename search. `externalIncludes` lists exact quoted header names or complete macro expressions to preserve as external. Angle includes remain external unless local angle expansion is enabled. When WHAM generates is a VS Code setting rather than part of the project:

- `wham.generate` controls After save (`onSave`) or Manual. **Settings → Generation** and **WHAM: Toggle Generate on Save** write to folder settings for projects opened as workspace folders. For other projects, they update the setting that currently applies or use user settings if there is no override.
- `wham.debounceMs` controls the wait after a save. **Settings → Generation** updates a workspace value if one applies, or writes to user settings otherwise.

Both can also be changed in the VS Code Settings editor. Older projects may still list `generate` and `debounceMs` in `windhawk-amalgamation.json`. WHAM uses those values until the settings are set, and drops them when it saves changes to the project layout. Generated outputs omit both values. Switching to After save also regenerates stale outputs from saved sources.

All branches are preserved. Missing quoted includes inside `#if 0` still require a file or explicit external rule. Ordinary guards and repeatable headers retain compiler-controlled behavior. Conventional leading, unconditional `#pragma once` becomes a reversible per-file guard. After a full expansion reached without enclosing conditionals, later includes of that same file become compact references to its body. References preserve the exact original directives for recovery. Conditional ancestry is tracked through nested includes; an uncertain earlier include does not justify deduplication. Ordinary macro guards and all existing defines remain untouched. Retained copies that differ still require recovery conflict resolution.

## Editor integration and indentation

**Apply editor settings** applies directly. **Review changes…** optionally opens a diff without writing files. Apply creates or updates configuration for Microsoft C/C++, clangd, or both. It uses your selected installation's `Compiler/bin/clang++.exe`, `Compiler/include/windhawk_api.h`, C++23, the x64 MinGW target, Windows version defines, `WH_MOD`, and `WH_EDITING`. This resolves Windhawk-only API declarations while authoring. The shared `.vscode/extensions.json` recommends both Microsoft C/C++ and clangd regardless of your local choice. Install the extension for the service you want to use.

The project editor form shows the C++ language service configured in the project's editor files. If those files configure no service, including after indentation-only setup on a new project, the form shows the **Default C++ language service** from **Extension settings** (`wham.languageService`). Changing that default only affects the displayed service for projects without a configured service. To switch a configured project, choose a service in the project form and apply it.

Detection checks `WINDHAWK_HOME`, both Windows registry views, Program Files, `<home>/Portable Programs/Windhawk`, and `<home>/scoop/apps/windhawk/current`. The portable paths are fixed layout guesses using the current user's home directory; WHAM does not scan the disk or hard-code a username. Every candidate must contain the compiler and API header. Saved preferences and existing project compiler settings can also supply the path. You can always browse to a custom installation.

The named Microsoft C/C++ configuration is **Windhawk (WHAM)**. Select it through **C/C++: Select a Configuration** if your editor remains on another configuration. clangd configuration uses Windhawk's own `clangd.exe` and a managed fragment in `.clangd`. Choosing clangd disables the Microsoft C/C++ IntelliSense engine for the project to avoid competing diagnostics. Configuring both prepares both services; choose one as your primary provider.

Spaces/tabs and a width from 1–16 are configurable per project in the sidebar. Settings update C++ editor indentation and `.clang-format`; existing formatting options and JSONC comments are preserved. New formatting starts with Windhawk's Chromium base. Metadata and `WHAM` comments are protected from comment reflow. Formatting source is supported; formatting an amalgamated output can change generated guard sections and break automatic recovery, so keep generated sections intact.

Editor changes to existing files are shown in a review picker with diffs. Dirty settings buffers block application. Opening a project reads its editor and formatting configuration to populate the sidebar. Saved changes to those files refresh the displayed settings without replacing unapplied form edits. The language service travels with the editor files when you copy the project. WHAM adds Git ignore rules for machine-specific editor files. If Git already tracks any of those files, Apply warns you and offers **Stop tracking**, which stages their removal for the next commit and keeps the files on disk. Teammates get the `[cpp]` indentation settings, the `search.exclude` rule for the output directory, and `files.associations` in `.vscode/settings.json` when WHAM applies editor settings on their computer. The project shares indentation through `.clang-format`.

The installation path is a `machine`-scoped user setting, `wham.windhawkPath`, so Settings Sync doesn't copy it to other computers. Recovery manifests never contain it. Apply editor settings again to update toolchain paths on the new computer or after changing source/include directories. Clangd background indexing skips generated copies.

**Test build** compiles and links saved source into temporary DLLs with the selected Windhawk compiler and engine import libraries. It follows `@architecture` and `@compilerOptions`, then removes the DLLs. It does not install or load the result, change Enabled, or establish a compiled-source baseline. It uses baseline Windhawk build flags; installation-only compatibility exceptions and precompiled-header caches remain Windhawk’s responsibility.

The Compile dropdown offers **Stop compilation** during compilation, Test build, or verification. Stop first asks the process to cancel and then closes its owned process tree if necessary. A completed installation can win a late Stop request; WHAM reports the actual result. CLI reads have a 15-second deadline, builds have a ten-minute deadline, and output is bounded.

**Verify** syntax-checks the existing generated output for every architecture declared in that file. With a Windhawk installation selected, it shares Test build’s compiler setup, `@compilerOptions`, and mod/version defines, without linking, installing, or activating a DLL. Without a selected installation, it prompts for a compiler and explicit arguments. Verification never runs during ordinary generation.

## Recovery

**Recover mods** accepts one or several WHAM-generated `.wh.cpp` files. It validates all containers before any file writes, deduplicates identical shared-file candidates, and requires selection of divergent candidates. The picker can compare any two copies. Select a new directory or an existing destination. One final action lists the files and any replacements. Review files is optional; after opening a preview, the final recovery action remains in a notification so the diff stays visible. Dirty editors and files changed during review are protected.

Recovery recreates portable configuration selecting exactly the recovered entries, an empty output directory, and Git setup. Files are staged before commit with rollback on file-write errors. Destination symlinks and unsafe/case-colliding paths are rejected. Only files seen by the recovered entries are reconstructed; unused headers, other mods, Git history, and machine-specific editor settings are not embedded.

Multiple containers must share their source/output/include layout and external-include rules. Recover incompatible layouts separately. Recovered source edits are retained; unchanged generate → restore → regenerate is byte-identical. Edited repeated copies can be unified during recovery, so regeneration after edits may intentionally produce different hashes or source copies.

Recovery works with WHAM format-v1 through format-v5 outputs. An ordinary third-party `.wh.cpp` has no source-boundary records and cannot reconstruct its former source tree.

## CLI and development

Node.js 20+ is required for the standalone CLI. VS Code provides its own extension runtime.

```sh
npm ci
npm test
npm run build:bridge -- "C:/path/to/Windhawk/Compiler/bin/clang++.exe"
npm run package
node dist/cli.js init ./my-project
node dist/cli.js generate ./my-project
node dist/cli.js check ./my-project
node dist/cli.js restore first.wh.cpp second.wh.cpp ./recovered
node dist/cli.js verify first.wh.cpp /path/to/clang++ -std=c++23 -fsyntax-only
```

`init` and `restore` initialize Git by default; use `--no-git` to skip it. `generate --force` explicitly discards saved output edits. `restore --overwrite` explicitly permits differing existing destination files. CLI recovery fails before writes on divergent shared-file copies; resolve those using the extension UI. Use VS Code F5 with the included launch configuration to start an Extension Development Host.

See [current format specification](format-v5.md), [legacy format](format-v1.md), [validation report](validation.md), and [reference decisions](references.md). `examples/demo` contains two independent Windhawk mods sharing nested headers.

Use **WHAM: Compile and Install Mod** in the Command Palette to compile without opening the sidebar. It uses the selected WHAM project and asks for confirmation when focused C/C++ source belongs to another project or mod, or cannot be associated with the target. This includes untitled C/C++ buffers. Included headers and the selected mod's output count as related files. Non-source documents do not trigger an extra warning.

## Supported subset and limitations

Source is strict UTF-8, optionally with BOM. Unchanged recovery preserves original bytes and mixed line endings, including absent final newlines. Include cycles, conditional/late `#pragma once`, `#include_next`, module imports, `__has_include`, macro-generated local includes without explicit external rules, and multiline comments splitting directive tokens are diagnosed. Trailing multiline include comments are supported. Local source-root escapes and symlink aliases are rejected. Expansion is capped at 64 levels, 16 MiB per input file, 10000 participating files, and a 64 MiB expansion budget.

Header-guard compaction uses only locally proven macro definedness. A conventional `#ifndef NAME` / `#define NAME` block can be omitted after an earlier full copy is retained and NAME is definitely defined. Text outside the block stays in place. Unknown expressions, ordinary code that could expand macros, pragmas, and unexpanded includes discard facts; declaration-heavy headers often remain expanded. Compiler architecture macros start unknown, and no branch is selected using the machine running WHAM. Changing include order or guard behaviour in generated output requires recovering and regenerating from source.

`__FILE__` and `__LINE__` observe the generated source. `#line` mapping and guard-aware cycle cutting are deferred. This is a textual include bundler, not an arbitrary compiler preprocessor or a multi-translation-unit linker. Generation does not deploy mods or run hooks. Compile delegates installation to Windhawk; WHAM does not publish to the Marketplace.

WHAM's own code is MIT licensed. The Windhawk renderer, icon, and adapted syntax grammar are bundled under GPLv3, with editable source, licenses, and attribution in [third-party notices](../THIRD-PARTY-NOTICES.md). Unaffiliated with Ramen Software or Windhawk.

## Windhawk compatibility

The Draft renderer is bundled and based on Windhawk 2.0.0-alpha.8. It does not load the installed UI files. WHAM uses a compatible native parser when available; otherwise its local parser previews metadata, Markdown, groups, arrays, options, and newer format, float, range, dynamic-select, and conditional annotations, including `#!` declarations. The fallback is for display; Windhawk still validates installed source. The renderer and parser use the same selected language, with English as a fallback. WHAM’s own controls remain in English.

Compile, Enabled, and installed-state queries use the installed CLI. CLI command probes accept alpha, beta, RC, and release version names; the CLI requires JSON schema 1. The optional parser bridge requires ABI 2 and exposes only stateless parsing/compiler flags. WHAM probes again when the selected CLI/core files change. An incompatible installation shows an upgrade notice when its controls are used. The Enabled switch reflects Windhawk’s configuration, not proof that injection succeeded.

Native integration requires local Windows x64 or ARM64. The x64 portable installation is tested; ARM64, standard/per-user installs, and permission-sensitive setups need additional testing. Remote, browser, virtual, and untrusted workspaces are unsupported. Source generation and recovery do not require Windhawk. Project setup currently requires Git; missing Git reports an error. Editor configuration currently targets x64. Verify and Test build follow the mod’s declared architectures.

## Integration boundaries

Generation and recovery use WHAM’s own engine. Source and include-path changes refresh only dependent mods. Ordinary source saves reuse the known entry list and configuration, and generation absorbs the pending Draft refresh. Added/deleted entry files and configuration changes still refresh project discovery; explicit Generate commands also refresh it. Content checks before writing and protection for edited outputs remain in place. Opening a project reconstructs its dependencies and checks existing output against current inputs. Content hashes determine freshness; changing only a file's timestamp does not make its output stale. Draft Refresh reuses installed state while the mod ID stays the same.

Runtime actions and configuration reads use Windhawk’s CLI. After a successful WHAM compile, WHAM stores the submitted source hash and the compiler-owned library name in VS Code's local extension data. It compares future source with that snapshot only while Windhawk reports the same library. Saving source in Windhawk without compiling does not change this baseline. An existing build without a WHAM record, or a replacement built externally, shows a muted question-mark icon. Compile once through WHAM to establish a known baseline. Enabled state is independent of source freshness.

WHAM checks Windhawk when it discovers a mod or resolves a changed `@id`. The Enabled control shows **Checking…** during that lookup. WHAM also refreshes installed state on focus, installation changes, and after compilation. Enable/disable uses its single CLI response without generating or polling source. WHAM does not inspect private Windhawk storage or use editable saved source as evidence of a compiled DLL.

The optional core DLL connection has no session or installed-state access. It supplies source parsing and baseline compiler flags, probed separately. The packaged native helper also owns CLI/compiler process trees for cancellation and deadlines; runtime operations do not require the core DLL parser. The pinned renderer remains read-only and independent of the installed UI.

Fixed setup choices use button dialogs. Folder names and custom widths use text inputs; project, installation, and file lists remain searchable. Packaging rewrites relative README links and images for the GitHub main branch without changing the source README.

Single-mod commands skip the mod picker. With no detected Windhawk installation, Browse opens the folder dialog directly. Editor setup shows Windhawk, language service, and indentation in one Apply / Customize… / Skip summary. Apply uses those values directly; only a missing installation needs a folder choice. Customize offers language service (including indentation only), installation, and indentation choices. Cancelling leaves editor files unchanged; the indentation dialog labels its dismiss action Skip editor setup. The unsaved-source Save Relevant Files prompt remains separate.

For native deduplication regression checks, run `node test/check-once-preprocessing.cjs <path-to-clang++.exe>`. This compares original and generated preprocessing and checks generated syntax for x64 and ARM64, with each conditional fixture enabled and disabled.
